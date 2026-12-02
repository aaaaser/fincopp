import {
  CashFlowDirection,
  CashReferenceType,
  LedgerClassification,
  Prisma,
  PrismaClient,
  RecurringPaymentStatus,
  RecurringPeriod,
} from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { centsToDecimalString, decimalToCents } from '../utils/decimal';
import {
  formatInsufficientAvailableMessage,
  getWalletAvailabilityTx,
} from '../utils/walletBalance';
import { recordLedgerEntryTx, reverseLedgerEntryTx } from './ledger.service';

const DEFAULT_RECURRING_CATEGORIES = [
  { name: 'WiFi', slug: 'wifi' },
  { name: 'Listrik', slug: 'listrik' },
  { name: 'BPJS', slug: 'bpjs' },
  { name: 'Langganan aplikasi', slug: 'langganan-aplikasi' },
  { name: 'Hosting', slug: 'hosting' },
  { name: 'VPS', slug: 'vps' },
  { name: 'Domain', slug: 'domain' },
  { name: 'Lainnya', slug: 'rutin-lainnya' },
];

const DEFAULT_NON_RECURRING_CATEGORIES = [
  { name: 'Makan', slug: 'makan' },
  { name: 'Transportasi', slug: 'transportasi' },
  { name: 'Belanja', slug: 'belanja' },
  { name: 'Hiburan', slug: 'hiburan' },
  { name: 'Kebutuhan pribadi', slug: 'kebutuhan-pribadi' },
  { name: 'Lainnya', slug: 'pengeluaran-lainnya' },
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

function advanceRecurringDateUtc(date: Date, period: RecurringPeriod): Date {
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  if (period === RecurringPeriod.WEEKLY) {
    next.setUTCDate(next.getUTCDate() + 7);
  } else if (period === RecurringPeriod.YEARLY) {
    next.setUTCFullYear(next.getUTCFullYear() + 1);
  } else {
    const origDay = next.getUTCDate();
    next.setUTCMonth(next.getUTCMonth() + 1);
    if (next.getUTCDate() !== origDay) {
      next.setUTCDate(0);
    }
  }
  return next;
}

function computeRecurringStatus(dueDate: Date): RecurringPaymentStatus {
  const todayStr = new Date().toISOString().slice(0, 10);
  return toDateOnlyStr(dueDate) < todayStr
    ? RecurringPaymentStatus.OVERDUE
    : RecurringPaymentStatus.PENDING;
}

export async function ensureDefaultExpenseCategories(
  prisma: PrismaClient | Prisma.TransactionClient
) {
  const existing = await prisma.expenseCategory.findMany({ orderBy: { id: 'asc' } });
  const hasNonRecurring = existing.some((c) => !c.isRecurringType);
  const hasRecurring = existing.some((c) => c.isRecurringType);

  if (!hasNonRecurring) {
    await prisma.expenseCategory.createMany({
      data: DEFAULT_NON_RECURRING_CATEGORIES.map((c) => ({
        ...c,
        isRecurringType: false,
        isSystem: true,
      })),
      skipDuplicates: true,
    });
  }
  if (!hasRecurring) {
    await prisma.expenseCategory.createMany({
      data: DEFAULT_RECURRING_CATEGORIES.map((c) => ({
        ...c,
        isRecurringType: true,
        isSystem: true,
      })),
      skipDuplicates: true,
    });
  }

  return prisma.expenseCategory.findMany({ orderBy: { id: 'asc' } });
}

async function resolveExpenseCategoryTx(
  tx: Prisma.TransactionClient | PrismaClient,
  input: { categoryId?: number; categoryName?: string; isRecurringType: boolean }
) {
  if (input.categoryId) {
    const byId = await tx.expenseCategory.findUnique({ where: { id: input.categoryId } });
    if (!byId) {
      throw new AppError(
        `Kategori pengeluaran dengan ID ${input.categoryId} tidak ditemukan.`,
        404,
        'EXPENSE_CATEGORY_NOT_FOUND'
      );
    }
    return byId;
  }

  const rawName = (input.categoryName ?? '').trim();
  if (!rawName) {
    throw new AppError('Kategori pengeluaran wajib dipilih.', 422, 'INVALID_CATEGORY');
  }

  const allCats = await tx.expenseCategory.findMany({ orderBy: { id: 'asc' } });
  const normalized = rawName.toLowerCase();

  const matchInPool = (pool: typeof allCats) =>
    pool.find(
      (c) =>
        c.name.toLowerCase() === normalized ||
        c.slug.toLowerCase() === normalized ||
        (normalized === 'makanan' && c.slug === 'makan') ||
        (normalized === 'makan' && c.name.toLowerCase() === 'makanan')
    );

  const matched =
    matchInPool(allCats.filter((c) => c.isRecurringType === input.isRecurringType)) ??
    matchInPool(allCats);

  if (!matched) {
    throw new AppError(
      `Kategori pengeluaran "${rawName}" tidak ditemukan di database.`,
      404,
      'EXPENSE_CATEGORY_NOT_FOUND'
    );
  }

  return matched;
}

export interface ListExpensesFilter {
  kind?: 'ALL' | 'TIDAK_RUTIN' | 'RUTIN';
  search?: string;
  categoryId?: number;
  walletId?: number;
  status?: 'ALL' | 'LUNAS' | 'BELUM_DIBAYAR' | 'TERLAMBAT';
  startDate?: string;
  endDate?: string;
  includeCancelled?: boolean;
}

export async function listExpensesData(
  prisma: PrismaClient | Prisma.TransactionClient,
  filters: ListExpensesFilter = {}
) {
  const expenseCategories = await ensureDefaultExpenseCategories(prisma);

  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (filters.startDate) dateFilter.gte = parseDateOnlyUtc(filters.startDate);
  if (filters.endDate) dateFilter.lte = parseDateOnlyUtc(filters.endDate);

  const shouldFetchExpenses = filters.kind !== 'RUTIN';
  const shouldFetchRecurring = filters.kind !== 'TIDAK_RUTIN';

  const [rawExpenses, rawRecurring] = await Promise.all([
    shouldFetchExpenses
      ? prisma.expense.findMany({
          where: {
            ...(filters.includeCancelled ? {} : { isCancelled: false }),
            ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
            ...(filters.walletId ? { walletId: filters.walletId } : {}),
            ...(filters.startDate || filters.endDate ? { transactionDate: dateFilter } : {}),
          },
          include: {
            category: { select: { id: true, name: true, slug: true, isRecurringType: true } },
            wallet: { select: { id: true, name: true, type: true, isActive: true } },
            purchasedGoals: { select: { id: true, name: true } },
          },
          orderBy: [{ transactionDate: 'desc' }, { id: 'desc' }],
        })
      : Promise.resolve([]),
    shouldFetchRecurring
      ? prisma.recurringExpense.findMany({
          where: {
            isActive: true,
            ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
            ...(filters.walletId ? { defaultWalletId: filters.walletId } : {}),
          },
          include: {
            category: { select: { id: true, name: true, slug: true, isRecurringType: true } },
            defaultWallet: { select: { id: true, name: true, type: true, isActive: true } },
            payments: {
              include: {
                wallet: { select: { id: true, name: true, type: true } },
              },
              orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
            },
          },
          orderBy: [{ nextDueDate: 'asc' }, { id: 'desc' }],
        })
      : Promise.resolve([]),
  ]);

  const searchLower = filters.search?.trim().toLowerCase();

  const expenses = rawExpenses.filter((e) => {
    if (filters.status && filters.status !== 'ALL' && filters.status !== 'LUNAS') {
      return false;
    }
    if (searchLower) {
      return (
        e.title.toLowerCase().includes(searchLower) ||
        e.category.name.toLowerCase().includes(searchLower) ||
        (e.notes ?? '').toLowerCase().includes(searchLower)
      );
    }
    return true;
  });

  const recurringExpenses = rawRecurring.filter((r) => {
    if (searchLower) {
      return (
        r.title.toLowerCase().includes(searchLower) ||
        r.category.name.toLowerCase().includes(searchLower) ||
        (r.notes ?? '').toLowerCase().includes(searchLower)
      );
    }
    return true;
  });

  const expenseIds = expenses.map((e) => e.id);
  const paymentIds = recurringExpenses.flatMap((r) => r.payments.map((p) => p.id));

  const cashTransactions =
    expenseIds.length > 0 || paymentIds.length > 0
      ? await prisma.cashTransaction.findMany({
          where: {
            OR: [
              ...(expenseIds.length > 0
                ? [
                    {
                      referenceType: CashReferenceType.EXPENSE,
                      referenceId: { in: expenseIds },
                    },
                  ]
                : []),
              ...(paymentIds.length > 0
                ? [
                    {
                      referenceType: CashReferenceType.RECURRING_EXPENSE_PAYMENT,
                      referenceId: { in: paymentIds },
                    },
                  ]
                : []),
            ],
          },
          orderBy: [{ id: 'desc' }],
        })
      : [];

  return {
    expenses,
    recurringExpenses,
    expenseCategories,
    cashTransactions,
  };
}

// ============================================================================
// NON-RECURRING EXPENSE CRUD
// ============================================================================

export interface CreateExpenseInput {
  transactionDate: string | Date;
  title: string;
  categoryId?: number;
  categoryName?: string;
  walletId: number;
  amount: string | number;
  notes?: string | null;
}

export async function createExpenseTx(tx: Prisma.TransactionClient, input: CreateExpenseInput) {
  const amountCents = decimalToCents(input.amount);
  if (amountCents <= 0n) {
    throw new AppError('Nominal pengeluaran harus lebih besar dari Rp0.', 422, 'INVALID_AMOUNT');
  }

  const [category, walletInfo] = await Promise.all([
    resolveExpenseCategoryTx(tx, {
      categoryId: input.categoryId,
      categoryName: input.categoryName,
      isRecurringType: false,
    }),
    getWalletAvailabilityTx(tx, input.walletId, { requireActive: true }),
  ]);

  if (walletInfo.availableCents < amountCents) {
    throw new AppError(
      formatInsufficientAvailableMessage(walletInfo, amountCents),
      400,
      'INSUFFICIENT_AVAILABLE_BALANCE'
    );
  }

  const txDate = parseDateOnlyUtc(input.transactionDate);
  const amountStr = centsToDecimalString(amountCents);
  const cleanTitle = input.title.trim();

  const expense = await tx.expense.create({
    data: {
      transactionDate: txDate,
      title: cleanTitle,
      categoryId: category.id,
      walletId: walletInfo.id,
      amount: amountStr,
      notes: input.notes?.trim() || null,
      isRecurring: false,
      isCancelled: false,
    },
    include: {
      category: { select: { id: true, name: true, slug: true, isRecurringType: true } },
      wallet: { select: { id: true, name: true, type: true, isActive: true } },
      purchasedGoals: { select: { id: true, name: true } },
    },
  });

  await recordLedgerEntryTx(tx, {
    walletId: walletInfo.id,
    transactionDate: txDate,
    direction: CashFlowDirection.OUTFLOW,
    classification: LedgerClassification.EXPENSE,
    amount: amountStr,
    referenceType: CashReferenceType.EXPENSE,
    referenceId: expense.id,
    description: `Pengeluaran: ${cleanTitle}`,
  });

  return expense;
}

export interface UpdateExpenseInput {
  transactionDate?: string | Date;
  title?: string;
  categoryId?: number;
  categoryName?: string;
  walletId?: number;
  amount?: string | number;
  notes?: string | null;
}

export async function updateExpenseTx(
  tx: Prisma.TransactionClient,
  expenseId: number,
  input: UpdateExpenseInput
) {
  const existing = await tx.expense.findUnique({
    where: { id: expenseId },
    include: {
      category: { select: { id: true, name: true, slug: true, isRecurringType: true } },
      wallet: { select: { id: true, name: true, type: true, isActive: true } },
      purchasedGoals: { select: { id: true, name: true } },
    },
  });

  if (!existing) {
    throw new AppError(
      `Pengeluaran dengan ID ${expenseId} tidak ditemukan.`,
      404,
      'EXPENSE_NOT_FOUND'
    );
  }
  if (existing.isCancelled) {
    throw new AppError(
      'Pengeluaran yang sudah dibatalkan/dihapus tidak dapat diubah.',
      400,
      'EXPENSE_CANCELLED'
    );
  }

  const nextCategory =
    input.categoryId !== undefined || input.categoryName !== undefined
      ? await resolveExpenseCategoryTx(tx, {
          categoryId: input.categoryId,
          categoryName: input.categoryName,
          isRecurringType: existing.isRecurring,
        })
      : existing.category;

  const nextWalletId = input.walletId ?? existing.walletId;
  const nextWalletInfo = await getWalletAvailabilityTx(tx, nextWalletId, { requireActive: true });

  const oldAmountCents = decimalToCents(existing.amount);
  const nextAmountCents =
    input.amount !== undefined ? decimalToCents(input.amount) : oldAmountCents;
  if (nextAmountCents <= 0n) {
    throw new AppError('Nominal pengeluaran harus lebih besar dari Rp0.', 422, 'INVALID_AMOUNT');
  }

  const nextDate =
    input.transactionDate !== undefined
      ? parseDateOnlyUtc(input.transactionDate)
      : parseDateOnlyUtc(existing.transactionDate);
  const oldDateStr = toDateOnlyStr(existing.transactionDate);
  const nextDateStr = toDateOnlyStr(nextDate);

  const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
  const nextNotes =
    input.notes !== undefined ? input.notes?.trim() || null : existing.notes;
  const nextAmountStr = centsToDecimalString(nextAmountCents);

  if (
    existing.purchasedGoals.length > 0 &&
    (nextWalletId !== existing.walletId || nextAmountCents !== oldAmountCents)
  ) {
    throw new AppError(
      'Nominal dan dompet pengeluaran hasil pembelian Target Tabungan tidak dapat diubah langsung agar akuntansi target tetap sinkron.',
      400,
      'LINKED_TO_SAVINGS_GOAL'
    );
  }

  const financialChanged =
    nextWalletId !== existing.walletId ||
    nextAmountCents !== oldAmountCents ||
    nextDateStr !== oldDateStr;

  if (financialChanged) {
    const ledgerRows = await tx.cashTransaction.findMany({
      where: {
        referenceType: CashReferenceType.EXPENSE,
        referenceId: existing.id,
        isVoided: false,
      },
      include: { reversedBy: true },
      orderBy: [{ id: 'desc' }],
    });

    const activeLedger = ledgerRows.find(
      (row) => !row.isVoided && row.reversalOfId === null && !row.reversedBy
    );

    const activeAmountCents = activeLedger ? decimalToCents(activeLedger.amount) : 0n;

    if (activeLedger && activeLedger.walletId === nextWalletId) {
      const effectiveAvailable = nextWalletInfo.availableCents + activeAmountCents;
      if (effectiveAvailable < nextAmountCents) {
        throw new AppError(
          `Saldo tersedia dompet "${nextWalletInfo.name}" setelah pengembalian nominal lama (Rp${centsToDecimalString(effectiveAvailable)}) tidak mencukupi untuk nominal baru Rp${nextAmountStr}.`,
          400,
          'INSUFFICIENT_AVAILABLE_BALANCE'
        );
      }
    } else if (nextWalletInfo.availableCents < nextAmountCents) {
      throw new AppError(
        formatInsufficientAvailableMessage(nextWalletInfo, nextAmountCents),
        400,
        'INSUFFICIENT_AVAILABLE_BALANCE'
      );
    }

    if (activeLedger) {
      await reverseLedgerEntryTx(tx, {
        originalLedgerId: activeLedger.id,
        transactionDate: new Date(),
        reversalClassification: LedgerClassification.BALANCE_ADJUSTMENT,
        reason: `Koreksi edit pengeluaran #${existing.id}: ${nextTitle}`,
      });
    }

    await recordLedgerEntryTx(tx, {
      walletId: nextWalletId,
      transactionDate: nextDate,
      direction: CashFlowDirection.OUTFLOW,
      classification: LedgerClassification.EXPENSE,
      amount: nextAmountStr,
      referenceType: CashReferenceType.EXPENSE,
      referenceId: existing.id,
      description: `Pengeluaran (edit): ${nextTitle}`,
    });
  }

  return tx.expense.update({
    where: { id: existing.id },
    data: {
      transactionDate: nextDate,
      title: nextTitle,
      categoryId: nextCategory.id,
      walletId: nextWalletId,
      amount: nextAmountStr,
      notes: nextNotes,
    },
    include: {
      category: { select: { id: true, name: true, slug: true, isRecurringType: true } },
      wallet: { select: { id: true, name: true, type: true, isActive: true } },
      purchasedGoals: { select: { id: true, name: true } },
    },
  });
}

export async function deleteOrCancelExpenseTx(
  tx: Prisma.TransactionClient,
  expenseId: number,
  reason?: string | null
) {
  const existing = await tx.expense.findUnique({
    where: { id: expenseId },
    include: {
      wallet: { select: { id: true, name: true } },
      purchasedGoals: { select: { id: true, name: true } },
    },
  });

  if (!existing) {
    throw new AppError(
      `Pengeluaran dengan ID ${expenseId} tidak ditemukan.`,
      404,
      'EXPENSE_NOT_FOUND'
    );
  }
  if (existing.isCancelled) {
    throw new AppError(
      'Pengeluaran ini sudah dibatalkan/dihapus sebelumnya.',
      400,
      'EXPENSE_ALREADY_CANCELLED'
    );
  }
  if (existing.purchasedGoals.length > 0) {
    throw new AppError(
      `Pengeluaran "${existing.title}" terhubung dengan transaksi pembelian Target Tabungan "${existing.purchasedGoals[0].name}" dan tidak dapat dihapus langsung.`,
      400,
      'LINKED_TO_SAVINGS_GOAL'
    );
  }

  const ledgerRows = await tx.cashTransaction.findMany({
    where: {
      referenceType: CashReferenceType.EXPENSE,
      referenceId: existing.id,
    },
    include: { reversedBy: true },
    orderBy: [{ id: 'desc' }],
  });

  if (ledgerRows.length === 0) {
    await tx.expense.delete({ where: { id: existing.id } });
    return {
      mode: 'PERMANENT_DELETE' as const,
      deletedId: existing.id,
      message: `Pengeluaran "${existing.title}" dihapus permanen dari MySQL.`,
    };
  }

  const activeLedger = ledgerRows.find(
    (row) => !row.isVoided && row.reversalOfId === null && !row.reversedBy
  );

  if (activeLedger) {
    await reverseLedgerEntryTx(tx, {
      originalLedgerId: activeLedger.id,
      transactionDate: new Date(),
      reversalClassification: LedgerClassification.BALANCE_ADJUSTMENT,
      reason: reason?.trim() || `Pembatalan pengeluaran #${existing.id}: ${existing.title}`,
    });
  }

  await tx.expense.update({
    where: { id: existing.id },
    data: {
      isCancelled: true,
      cancelledAt: new Date(),
    },
  });

  return {
    mode: 'CANCELLED_WITH_REVERSAL' as const,
    deletedId: existing.id,
    message: `Pengeluaran "${existing.title}" dibatalkan melalui reversal dan saldo dompet ${existing.wallet.name} dikembalikan di MySQL.`,
  };
}

// ============================================================================
// RECURRING EXPENSE CRUD & PAYMENT
// ============================================================================

export async function createRecurringExpenseTx(
  tx: Prisma.TransactionClient,
  input: {
    title: string;
    categoryId?: number;
    categoryName?: string;
    defaultWalletId: number;
    amount: string | number;
    startDate: string | Date;
    nextDueDate: string | Date;
    period: RecurringPeriod;
    notes?: string | null;
  }
) {
  const amountCents = decimalToCents(input.amount);
  if (amountCents <= 0n) {
    throw new AppError('Nominal tagihan rutin harus lebih besar dari Rp0.', 422, 'INVALID_AMOUNT');
  }

  const [category, walletInfo] = await Promise.all([
    resolveExpenseCategoryTx(tx, {
      categoryId: input.categoryId,
      categoryName: input.categoryName,
      isRecurringType: true,
    }),
    getWalletAvailabilityTx(tx, input.defaultWalletId, { requireActive: true }),
  ]);

  const startDate = parseDateOnlyUtc(input.startDate);
  const nextDueDate = parseDateOnlyUtc(input.nextDueDate);

  return tx.recurringExpense.create({
    data: {
      title: input.title.trim(),
      categoryId: category.id,
      defaultWalletId: walletInfo.id,
      amount: centsToDecimalString(amountCents),
      startDate,
      nextDueDate,
      period: input.period,
      status: computeRecurringStatus(nextDueDate),
      isActive: true,
      notes: input.notes?.trim() || null,
    },
    include: {
      category: { select: { id: true, name: true, slug: true, isRecurringType: true } },
      defaultWallet: { select: { id: true, name: true, type: true, isActive: true } },
      payments: true,
    },
  });
}

export async function updateRecurringExpenseTx(
  tx: Prisma.TransactionClient,
  recurringId: number,
  input: {
    title?: string;
    categoryId?: number;
    categoryName?: string;
    defaultWalletId?: number;
    amount?: string | number;
    startDate?: string | Date;
    nextDueDate?: string | Date;
    period?: RecurringPeriod;
    notes?: string | null;
  }
) {
  const existing = await tx.recurringExpense.findUnique({
    where: { id: recurringId },
    include: { category: true },
  });

  if (!existing || !existing.isActive) {
    throw new AppError(
      `Jadwal tagihan rutin #${recurringId} tidak ditemukan.`,
      404,
      'RECURRING_EXPENSE_NOT_FOUND'
    );
  }

  const nextCategory =
    input.categoryId !== undefined || input.categoryName !== undefined
      ? await resolveExpenseCategoryTx(tx, {
          categoryId: input.categoryId,
          categoryName: input.categoryName,
          isRecurringType: true,
        })
      : existing.category;

  const nextWalletId = input.defaultWalletId ?? existing.defaultWalletId;
  await getWalletAvailabilityTx(tx, nextWalletId, { requireActive: true });

  const nextAmountCents =
    input.amount !== undefined ? decimalToCents(input.amount) : decimalToCents(existing.amount);
  if (nextAmountCents <= 0n) {
    throw new AppError('Nominal tagihan rutin harus lebih besar dari Rp0.', 422, 'INVALID_AMOUNT');
  }

  const nextDueDate =
    input.nextDueDate !== undefined
      ? parseDateOnlyUtc(input.nextDueDate)
      : parseDateOnlyUtc(existing.nextDueDate);

  return tx.recurringExpense.update({
    where: { id: existing.id },
    data: {
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      categoryId: nextCategory.id,
      defaultWalletId: nextWalletId,
      amount: centsToDecimalString(nextAmountCents),
      ...(input.startDate !== undefined ? { startDate: parseDateOnlyUtc(input.startDate) } : {}),
      nextDueDate,
      ...(input.period !== undefined ? { period: input.period } : {}),
      status: computeRecurringStatus(nextDueDate),
      ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
    },
    include: {
      category: { select: { id: true, name: true, slug: true, isRecurringType: true } },
      defaultWallet: { select: { id: true, name: true, type: true, isActive: true } },
      payments: true,
    },
  });
}

export async function deleteRecurringExpenseTx(tx: Prisma.TransactionClient, recurringId: number) {
  const existing = await tx.recurringExpense.findUnique({
    where: { id: recurringId },
    include: { payments: true },
  });

  if (!existing || !existing.isActive) {
    throw new AppError(
      `Jadwal tagihan rutin #${recurringId} tidak ditemukan.`,
      404,
      'RECURRING_EXPENSE_NOT_FOUND'
    );
  }

  if (existing.payments.length > 0) {
    await tx.recurringExpense.update({
      where: { id: existing.id },
      data: { isActive: false },
    });
    return {
      mode: 'ARCHIVED' as const,
      deletedId: existing.id,
      message: `Jadwal tagihan "${existing.title}" dinonaktifkan agar riwayat pembayaran sebelumnya tetap utuh.`,
    };
  }

  await tx.recurringExpense.delete({ where: { id: existing.id } });
  return {
    mode: 'PERMANENT_DELETE' as const,
    deletedId: existing.id,
    message: `Jadwal tagihan "${existing.title}" dihapus permanen dari MySQL.`,
  };
}

export async function payRecurringExpenseTx(
  tx: Prisma.TransactionClient,
  recurringId: number,
  input: {
    walletId: number;
    paidAt?: string | Date;
    amount?: string | number;
    notes?: string | null;
  }
) {
  const recurring = await tx.recurringExpense.findUnique({
    where: { id: recurringId },
  });

  if (!recurring || !recurring.isActive) {
    throw new AppError(
      `Tagihan rutin #${recurringId} tidak ditemukan atau sudah dinonaktifkan.`,
      404,
      'RECURRING_EXPENSE_NOT_FOUND'
    );
  }

  const dueDate = parseDateOnlyUtc(recurring.nextDueDate);
  const periodKey = toDateOnlyStr(dueDate);

  const duplicatePayment = await tx.recurringExpensePayment.findUnique({
    where: {
      recurringExpenseId_periodKey: {
        recurringExpenseId: recurring.id,
        periodKey,
      },
    },
  });

  if (duplicatePayment) {
    throw new AppError(
      `Tagihan "${recurring.title}" untuk periode ${periodKey} sudah pernah dibayar sebelumnya.`,
      409,
      'DUPLICATE_RECURRING_PAYMENT'
    );
  }

  const amountCents =
    input.amount !== undefined ? decimalToCents(input.amount) : decimalToCents(recurring.amount);
  if (amountCents <= 0n) {
    throw new AppError('Nominal pembayaran tagihan harus lebih besar dari Rp0.', 422, 'INVALID_AMOUNT');
  }

  const walletInfo = await getWalletAvailabilityTx(tx, input.walletId, { requireActive: true });
  if (walletInfo.availableCents < amountCents) {
    throw new AppError(
      formatInsufficientAvailableMessage(walletInfo, amountCents),
      400,
      'INSUFFICIENT_AVAILABLE_BALANCE'
    );
  }

  const paidDate = input.paidAt ? parseDateOnlyUtc(input.paidAt) : new Date();
  const amountStr = centsToDecimalString(amountCents);

  const payment = await tx.recurringExpensePayment.create({
    data: {
      recurringExpenseId: recurring.id,
      walletId: walletInfo.id,
      periodKey,
      dueDate,
      paidAt: paidDate,
      amount: amountStr,
      notes: input.notes?.trim() || recurring.notes || null,
    },
  });

  await recordLedgerEntryTx(tx, {
    walletId: walletInfo.id,
    transactionDate: paidDate,
    direction: CashFlowDirection.OUTFLOW,
    classification: LedgerClassification.RECURRING_PAYMENT,
    amount: amountStr,
    referenceType: CashReferenceType.RECURRING_EXPENSE_PAYMENT,
    referenceId: payment.id,
    description: `Pembayaran tagihan rutin: ${recurring.title} (${periodKey})`,
  });

  const nextDueDate = advanceRecurringDateUtc(dueDate, recurring.period);
  const updatedRecurring = await tx.recurringExpense.update({
    where: { id: recurring.id },
    data: {
      nextDueDate,
      status: computeRecurringStatus(nextDueDate),
    },
  });

  return {
    payment,
    recurringExpense: updatedRecurring,
  };
}

export async function reverseRecurringPaymentTx(
  tx: Prisma.TransactionClient,
  paymentId: number,
  reason?: string | null
) {
  const payment = await tx.recurringExpensePayment.findUnique({
    where: { id: paymentId },
    include: {
      recurringExpense: true,
      wallet: { select: { id: true, name: true } },
    },
  });

  if (!payment) {
    throw new AppError(
      `Riwayat pembayaran tagihan #${paymentId} tidak ditemukan.`,
      404,
      'RECURRING_PAYMENT_NOT_FOUND'
    );
  }

  const ledgerRows = await tx.cashTransaction.findMany({
    where: {
      referenceType: CashReferenceType.RECURRING_EXPENSE_PAYMENT,
      referenceId: payment.id,
    },
    include: { reversedBy: true },
    orderBy: [{ id: 'desc' }],
  });

  const activeLedger = ledgerRows.find(
    (row) => !row.isVoided && row.reversalOfId === null && !row.reversedBy
  );

  if (activeLedger) {
    await reverseLedgerEntryTx(tx, {
      originalLedgerId: activeLedger.id,
      transactionDate: new Date(),
      reversalClassification: LedgerClassification.BALANCE_ADJUSTMENT,
      reason:
        reason?.trim() ||
        `Pembatalan pembayaran tagihan rutin #${payment.id}: ${payment.recurringExpense.title}`,
    });
  }

  await tx.recurringExpensePayment.delete({ where: { id: payment.id } });

  return {
    mode: 'CANCELLED_WITH_REVERSAL' as const,
    deletedId: payment.id,
    message: `Pembayaran tagihan "${payment.recurringExpense.title}" dibatalkan melalui reversal dan saldo dompet ${payment.wallet.name} dikembalikan di MySQL.`,
  };
}
