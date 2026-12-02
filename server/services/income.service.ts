import {
  CashFlowDirection,
  CashReferenceType,
  LedgerClassification,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { centsToDecimalString, decimalToCents } from '../utils/decimal';
import { getWalletAvailabilityTx } from '../utils/walletBalance';
import { recordLedgerEntryTx, reverseLedgerEntryTx } from './ledger.service';

const DEFAULT_INCOME_CATEGORIES = [
  { name: 'Gaji', slug: 'gaji' },
  { name: 'Pekerjaan sampingan', slug: 'pekerjaan-sampingan' },
  { name: 'Freelance', slug: 'freelance' },
  { name: 'Pendapatan live streaming', slug: 'pendapatan-live-streaming' },
  { name: 'Bonus', slug: 'bonus' },
  { name: 'Hadiah', slug: 'hadiah' },
  { name: 'Lainnya', slug: 'pemasukan-lainnya' },
];

function parseDateOnlyUtc(value: string | Date): Date {
  if (value instanceof Date) {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  }
  const trimmed = value.trim().slice(0, 10);
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError('Format tanggal transaksi tidak valid.', 422, 'INVALID_DATE');
  }
  return parsed;
}

function toDateOnlyStr(value: Date | string): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return value.slice(0, 10);
}

async function resolveIncomeCategoryTx(
  tx: Prisma.TransactionClient | PrismaClient,
  input: { categoryId?: number; categoryName?: string }
) {
  if (input.categoryId) {
    const byId = await tx.incomeCategory.findUnique({ where: { id: input.categoryId } });
    if (!byId) {
      throw new AppError(
        `Kategori pemasukan dengan ID ${input.categoryId} tidak ditemukan.`,
        404,
        'INCOME_CATEGORY_NOT_FOUND'
      );
    }
    return byId;
  }

  const rawName = (input.categoryName ?? '').trim();
  if (!rawName) {
    throw new AppError('Kategori pemasukan wajib dipilih.', 422, 'INVALID_CATEGORY');
  }

  const allCats = await tx.incomeCategory.findMany({ orderBy: { id: 'asc' } });
  const normalized = rawName.toLowerCase();
  const matched = allCats.find(
    (c) =>
      c.name.toLowerCase() === normalized ||
      c.slug.toLowerCase() === normalized ||
      (normalized === 'live streaming' && c.slug === 'pendapatan-live-streaming')
  );

  if (!matched) {
    throw new AppError(
      `Kategori pemasukan "${rawName}" tidak ditemukan di database.`,
      404,
      'INCOME_CATEGORY_NOT_FOUND'
    );
  }

  return matched;
}

export async function ensureDefaultIncomeCategories(prisma: PrismaClient | Prisma.TransactionClient) {
  const existing = await prisma.incomeCategory.findMany({ orderBy: { id: 'asc' } });
  if (existing.length > 0) {
    return existing;
  }
  await prisma.incomeCategory.createMany({
    data: DEFAULT_INCOME_CATEGORIES.map((c) => ({ ...c, isSystem: true })),
    skipDuplicates: true,
  });
  return prisma.incomeCategory.findMany({ orderBy: { id: 'asc' } });
}

export interface ListIncomesFilter {
  search?: string;
  categoryId?: number;
  walletId?: number;
  startDate?: string;
  endDate?: string;
  includeCancelled?: boolean;
}

export async function listIncomesData(
  prisma: PrismaClient | Prisma.TransactionClient,
  filters: ListIncomesFilter = {}
) {
  const categories = await ensureDefaultIncomeCategories(prisma);

  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (filters.startDate) {
    dateFilter.gte = parseDateOnlyUtc(filters.startDate);
  }
  if (filters.endDate) {
    dateFilter.lte = parseDateOnlyUtc(filters.endDate);
  }

  const incomes = await prisma.income.findMany({
    where: {
      ...(filters.includeCancelled ? {} : { isCancelled: false }),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.walletId ? { walletId: filters.walletId } : {}),
      ...(filters.startDate || filters.endDate ? { transactionDate: dateFilter } : {}),
    },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      wallet: { select: { id: true, name: true, type: true, isActive: true } },
    },
    orderBy: [{ transactionDate: 'desc' }, { id: 'desc' }],
  });

  const searchLower = filters.search?.trim().toLowerCase();
  const filteredIncomes = searchLower
    ? incomes.filter(
        (item) =>
          item.title.toLowerCase().includes(searchLower) ||
          item.source.toLowerCase().includes(searchLower) ||
          (item.notes ?? '').toLowerCase().includes(searchLower) ||
          item.category.name.toLowerCase().includes(searchLower)
      )
    : incomes;

  const incomeIds = filteredIncomes.map((i) => i.id);
  const cashTransactions =
    incomeIds.length > 0
      ? await prisma.cashTransaction.findMany({
          where: {
            referenceType: CashReferenceType.INCOME,
            referenceId: { in: incomeIds },
          },
          orderBy: [{ id: 'desc' }],
        })
      : [];

  return {
    incomes: filteredIncomes,
    incomeCategories: categories,
    cashTransactions,
  };
}

export interface CreateIncomeInput {
  transactionDate: string | Date;
  title: string;
  categoryId?: number;
  categoryName?: string;
  walletId: number;
  amount: string | number;
  source: string;
  notes?: string | null;
}

export async function createIncomeTx(tx: Prisma.TransactionClient, input: CreateIncomeInput) {
  const amountCents = decimalToCents(input.amount);
  if (amountCents <= 0n) {
    throw new AppError('Nominal pemasukan harus lebih besar dari Rp0.', 422, 'INVALID_AMOUNT');
  }

  const [category, walletInfo] = await Promise.all([
    resolveIncomeCategoryTx(tx, { categoryId: input.categoryId, categoryName: input.categoryName }),
    getWalletAvailabilityTx(tx, input.walletId, { requireActive: true }),
  ]);

  const txDate = parseDateOnlyUtc(input.transactionDate);
  const amountStr = centsToDecimalString(amountCents);
  const cleanTitle = input.title.trim();
  const cleanSource = input.source.trim();

  const income = await tx.income.create({
    data: {
      transactionDate: txDate,
      title: cleanTitle,
      categoryId: category.id,
      walletId: walletInfo.id,
      amount: amountStr,
      source: cleanSource,
      notes: input.notes?.trim() || null,
      isCancelled: false,
    },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      wallet: { select: { id: true, name: true, type: true, isActive: true } },
    },
  });

  await recordLedgerEntryTx(tx, {
    walletId: walletInfo.id,
    transactionDate: txDate,
    direction: CashFlowDirection.INFLOW,
    classification: LedgerClassification.INCOME,
    amount: amountStr,
    referenceType: CashReferenceType.INCOME,
    referenceId: income.id,
    description: `Pemasukan: ${cleanTitle} (${cleanSource})`,
  });

  return income;
}

export interface UpdateIncomeInput {
  transactionDate?: string | Date;
  title?: string;
  categoryId?: number;
  categoryName?: string;
  walletId?: number;
  amount?: string | number;
  source?: string;
  notes?: string | null;
}

export async function updateIncomeTx(
  tx: Prisma.TransactionClient,
  incomeId: number,
  input: UpdateIncomeInput
) {
  const existing = await tx.income.findUnique({
    where: { id: incomeId },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      wallet: { select: { id: true, name: true, type: true, isActive: true } },
    },
  });

  if (!existing) {
    throw new AppError(`Pemasukan dengan ID ${incomeId} tidak ditemukan.`, 404, 'INCOME_NOT_FOUND');
  }
  if (existing.isCancelled) {
    throw new AppError(
      'Pemasukan yang sudah dibatalkan/dihapus tidak dapat diubah.',
      400,
      'INCOME_CANCELLED'
    );
  }

  const nextCategory =
    input.categoryId !== undefined || input.categoryName !== undefined
      ? await resolveIncomeCategoryTx(tx, {
          categoryId: input.categoryId,
          categoryName: input.categoryName,
        })
      : existing.category;

  const nextWalletId = input.walletId ?? existing.walletId;
  const nextWalletInfo = await getWalletAvailabilityTx(tx, nextWalletId, { requireActive: true });

  const oldAmountCents = decimalToCents(existing.amount);
  const nextAmountCents =
    input.amount !== undefined ? decimalToCents(input.amount) : oldAmountCents;
  if (nextAmountCents <= 0n) {
    throw new AppError('Nominal pemasukan harus lebih besar dari Rp0.', 422, 'INVALID_AMOUNT');
  }

  const nextDate =
    input.transactionDate !== undefined
      ? parseDateOnlyUtc(input.transactionDate)
      : parseDateOnlyUtc(existing.transactionDate);
  const oldDateStr = toDateOnlyStr(existing.transactionDate);
  const nextDateStr = toDateOnlyStr(nextDate);

  const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
  const nextSource = input.source !== undefined ? input.source.trim() : existing.source;
  const nextNotes =
    input.notes !== undefined ? input.notes?.trim() || null : existing.notes;
  const nextAmountStr = centsToDecimalString(nextAmountCents);

  const financialChanged =
    nextWalletId !== existing.walletId ||
    nextAmountCents !== oldAmountCents ||
    nextDateStr !== oldDateStr;

  if (financialChanged) {
    const ledgerRows = await tx.cashTransaction.findMany({
      where: {
        referenceType: CashReferenceType.INCOME,
        referenceId: existing.id,
        isVoided: false,
      },
      include: { reversedBy: true },
      orderBy: [{ id: 'desc' }],
    });

    const activeLedger = ledgerRows.find(
      (row) => !row.isVoided && row.reversalOfId === null && !row.reversedBy
    );

    if (activeLedger) {
      const oldWalletInfo =
        activeLedger.walletId === nextWalletId
          ? nextWalletInfo
          : await getWalletAvailabilityTx(tx, activeLedger.walletId);

      const oldLedgerCents = decimalToCents(activeLedger.amount);

      if (activeLedger.walletId === nextWalletId) {
        if (nextAmountCents < oldLedgerCents) {
          const reductionCents = oldLedgerCents - nextAmountCents;
          if (oldWalletInfo.availableCents < reductionCents) {
            throw new AppError(
              `Pengurangan nominal pemasukan sebesar Rp${centsToDecimalString(reductionCents)} ditolak karena saldo tersedia dompet "${oldWalletInfo.name}" (Rp${centsToDecimalString(oldWalletInfo.availableCents)}) tidak mencukupi (terikat alokasi Target Tabungan).`,
              400,
              'INSUFFICIENT_AVAILABLE_BALANCE'
            );
          }
        }
      } else if (oldWalletInfo.availableCents < oldLedgerCents) {
        throw new AppError(
          `Pemindahan dompet pemasukan sebesar Rp${centsToDecimalString(oldLedgerCents)} ditolak karena saldo tersedia dompet asal "${oldWalletInfo.name}" (Rp${centsToDecimalString(oldWalletInfo.availableCents)}) tidak mencukupi.`,
          400,
          'INSUFFICIENT_AVAILABLE_BALANCE'
        );
      }

      await reverseLedgerEntryTx(tx, {
        originalLedgerId: activeLedger.id,
        transactionDate: new Date(),
        reversalClassification: LedgerClassification.BALANCE_ADJUSTMENT,
        reason: `Koreksi edit pemasukan #${existing.id}: ${nextTitle}`,
      });
    }

    await recordLedgerEntryTx(tx, {
      walletId: nextWalletId,
      transactionDate: nextDate,
      direction: CashFlowDirection.INFLOW,
      classification: LedgerClassification.INCOME,
      amount: nextAmountStr,
      referenceType: CashReferenceType.INCOME,
      referenceId: existing.id,
      description: `Pemasukan (edit): ${nextTitle} (${nextSource})`,
    });
  }

  return tx.income.update({
    where: { id: existing.id },
    data: {
      transactionDate: nextDate,
      title: nextTitle,
      categoryId: nextCategory.id,
      walletId: nextWalletId,
      amount: nextAmountStr,
      source: nextSource,
      notes: nextNotes,
    },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      wallet: { select: { id: true, name: true, type: true, isActive: true } },
    },
  });
}

export async function deleteOrCancelIncomeTx(
  tx: Prisma.TransactionClient,
  incomeId: number,
  reason?: string | null
) {
  const existing = await tx.income.findUnique({
    where: { id: incomeId },
    include: {
      wallet: { select: { id: true, name: true } },
    },
  });

  if (!existing) {
    throw new AppError(`Pemasukan dengan ID ${incomeId} tidak ditemukan.`, 404, 'INCOME_NOT_FOUND');
  }
  if (existing.isCancelled) {
    throw new AppError(
      'Pemasukan ini sudah dibatalkan/dihapus sebelumnya.',
      400,
      'INCOME_ALREADY_CANCELLED'
    );
  }

  const ledgerRows = await tx.cashTransaction.findMany({
    where: {
      referenceType: CashReferenceType.INCOME,
      referenceId: existing.id,
    },
    include: { reversedBy: true },
    orderBy: [{ id: 'desc' }],
  });

  if (ledgerRows.length === 0) {
    await tx.income.delete({ where: { id: existing.id } });
    return {
      mode: 'PERMANENT_DELETE' as const,
      deletedId: existing.id,
      message: `Pemasukan "${existing.title}" dihapus permanen dari MySQL.`,
    };
  }

  const activeLedger = ledgerRows.find(
    (row) => !row.isVoided && row.reversalOfId === null && !row.reversedBy
  );

  if (activeLedger) {
    const walletInfo = await getWalletAvailabilityTx(tx, activeLedger.walletId);
    const activeAmountCents = decimalToCents(activeLedger.amount);

    if (walletInfo.availableCents < activeAmountCents) {
      throw new AppError(
        `Penghapusan pemasukan "${existing.title}" (Rp${centsToDecimalString(activeAmountCents)}) ditolak karena saldo tersedia dompet "${walletInfo.name}" hanya Rp${centsToDecimalString(walletInfo.availableCents)} (sebagian saldo sudah digunakan atau dialokasikan ke Target Tabungan).`,
        400,
        'INSUFFICIENT_AVAILABLE_BALANCE'
      );
    }

    await reverseLedgerEntryTx(tx, {
      originalLedgerId: activeLedger.id,
      transactionDate: new Date(),
      reversalClassification: LedgerClassification.BALANCE_ADJUSTMENT,
      reason: reason?.trim() || `Pembatalan pemasukan #${existing.id}: ${existing.title}`,
    });
  }

  await tx.income.update({
    where: { id: existing.id },
    data: {
      isCancelled: true,
      cancelledAt: new Date(),
    },
  });

  return {
    mode: 'CANCELLED_WITH_REVERSAL' as const,
    deletedId: existing.id,
    message: `Pemasukan "${existing.title}" dibatalkan melalui transaksi pembalik (reversal) dan saldo dompet ${existing.wallet.name} dikoreksi di MySQL.`,
  };
}
