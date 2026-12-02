import {
  CashReferenceType,
  LedgerClassification,
  Prisma,
  RunningDebtAuditAction,
  RunningDebtEntryStatus,
  RunningDebtEntryType,
  RunningDebtStatus,
} from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { centsToDecimalString, decimalToCents } from '../utils/decimal';
import { recordLedgerEntryTx, reverseLedgerEntryTx } from './ledger.service';
import { getWalletAvailableBalanceTx } from './savings.service';

export interface RunningDebtEntryCalcInput {
  id: number;
  entryType: RunningDebtEntryType;
  status: RunningDebtEntryStatus;
  transactionDate: Date;
  createdAt: Date;
  amount: string | number | Prisma.Decimal;
}

export interface ComputedRunningDebtEntryBalance {
  id: number;
  balanceAfterCents: bigint;
  balanceAfter: string;
}

export interface RunningDebtSummaryResult {
  initialBalanceCents: bigint;
  totalChargedCents: bigint;
  totalPaidCents: bigint;
  currentBalanceCents: bigint;
  status: RunningDebtStatus;
  lastTransactionAt: Date | null;
  entryBalances: ComputedRunningDebtEntryBalance[];
}

function toDateOnlyString(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Mengurutkan entri transaksi secara kronologis konsisten:
 * transactionDate ASC -> createdAt ASC -> id ASC.
 */
export function sortRunningDebtEntriesChronologically<
  T extends { id: number; transactionDate: Date; createdAt: Date },
>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    const dateDiff =
      new Date(toDateOnlyString(a.transactionDate)).getTime() -
      new Date(toDateOnlyString(b.transactionDate)).getTime();
    if (dateDiff !== 0) return dateDiff;
    const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
    if (createdDiff !== 0) return createdDiff;
    return a.id - b.id;
  });
}

/**
 * Menghitung saldo berjalan dari saldo awal + seluruh CHARGE valid - seluruh PAYMENT valid.
 * Sekaligus menghasilkan balanceAfter untuk setiap entri secara kronologis.
 */
export function computeRunningDebtSummary(params: {
  initialBalance: string | number | Prisma.Decimal;
  entries: RunningDebtEntryCalcInput[];
  dueDate?: Date | null;
  isDeleted?: boolean;
  referenceDate?: Date;
}): RunningDebtSummaryResult {
  const initialBalanceCents = decimalToCents(params.initialBalance);
  const sorted = sortRunningDebtEntriesChronologically(params.entries);

  let totalChargedCents = 0n;
  let totalPaidCents = 0n;
  let runningCents = initialBalanceCents;
  let lastTransactionAt: Date | null = null;
  const entryBalances: ComputedRunningDebtEntryBalance[] = [];

  for (const entry of sorted) {
    const amountCents = decimalToCents(entry.amount);
    if (entry.status === RunningDebtEntryStatus.VALID) {
      if (entry.entryType === RunningDebtEntryType.CHARGE) {
        totalChargedCents += amountCents;
        runningCents += amountCents;
      } else {
        totalPaidCents += amountCents;
        runningCents -= amountCents;
      }
      lastTransactionAt = entry.transactionDate;
    }

    entryBalances.push({
      id: entry.id,
      balanceAfterCents: runningCents,
      balanceAfter: centsToDecimalString(runningCents),
    });
  }

  const currentBalanceCents = initialBalanceCents + totalChargedCents - totalPaidCents;
  const refDateStr = toDateOnlyString(params.referenceDate ?? new Date());

  let status: RunningDebtStatus;
  if (params.isDeleted) {
    status = RunningDebtStatus.ARCHIVED;
  } else if (currentBalanceCents <= 0n) {
    status = RunningDebtStatus.SETTLED;
  } else if (params.dueDate && toDateOnlyString(params.dueDate) < refDateStr) {
    status = RunningDebtStatus.OVERDUE;
  } else {
    status = RunningDebtStatus.ACTIVE;
  }

  return {
    initialBalanceCents,
    totalChargedCents,
    totalPaidCents,
    currentBalanceCents,
    status,
    lastTransactionAt,
    entryBalances,
  };
}

export interface RunningDebtAccountForSummary {
  id: number;
  storeName: string;
  initialBalance: string | number | Prisma.Decimal;
  currentBalance: string | number | Prisma.Decimal;
  status: RunningDebtStatus;
  isDeleted: boolean;
  entries: Array<{
    entryType: RunningDebtEntryType;
    status: RunningDebtEntryStatus;
    transactionDate: Date;
    amount: string | number | Prisma.Decimal;
  }>;
}

/**
 * Menghitung ringkasan KPI dashboard untuk Utang Berjalan.
 */
export function computeRunningDebtDashboardSummary(
  accounts: RunningDebtAccountForSummary[],
  monthPrefix?: string
) {
  const effectiveMonth = monthPrefix ?? new Date().toISOString().slice(0, 7);
  const activeAccounts = accounts.filter(
    (a) => !a.isDeleted && a.status !== RunningDebtStatus.ARCHIVED
  );

  let totalRunningDebtCents = 0n;
  let monthlyChargedCents = 0n;
  let monthlyPaidCents = 0n;
  let largestAccount: {
    id: number;
    storeName: string;
    currentBalance: string;
  } | null = null;
  let largestBalanceCents = 0n;

  for (const acc of activeAccounts) {
    const balCents = decimalToCents(acc.currentBalance);
    if (balCents > 0n) {
      totalRunningDebtCents += balCents;
      if (!largestAccount || balCents > largestBalanceCents) {
        largestBalanceCents = balCents;
        largestAccount = {
          id: acc.id,
          storeName: acc.storeName,
          currentBalance: centsToDecimalString(balCents),
        };
      }
    }

    for (const entry of acc.entries) {
      if (entry.status !== RunningDebtEntryStatus.VALID) continue;
      if (!toDateOnlyString(entry.transactionDate).startsWith(effectiveMonth)) continue;
      const amtCents = decimalToCents(entry.amount);
      if (entry.entryType === RunningDebtEntryType.CHARGE) {
        monthlyChargedCents += amtCents;
      } else {
        monthlyPaidCents += amtCents;
      }
    }
  }

  return {
    monthPrefix: effectiveMonth,
    totalRunningDebt: centsToDecimalString(totalRunningDebtCents),
    activeAccountCount: activeAccounts.length,
    monthlyCharged: centsToDecimalString(monthlyChargedCents),
    monthlyPaid: centsToDecimalString(monthlyPaidCents),
    largestAccount,
  };
}

/**
 * Menyinkronkan total penambahan, total pembayaran, saldo berjalan,
 * tanggal transaksi terakhir, status akun, serta balanceAfter setiap entri dari ledger database.
 */
export async function syncRunningDebtAccountBalanceTx(
  tx: Prisma.TransactionClient,
  accountId: number,
  referenceDate?: Date
) {
  const account = await tx.runningDebtAccount.findUnique({
    where: { id: accountId },
    include: {
      entries: {
        orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      },
    },
  });

  if (!account) {
    throw new AppError('Akun utang berjalan tidak ditemukan.', 404, 'RUNNING_DEBT_NOT_FOUND');
  }

  const summary = computeRunningDebtSummary({
    initialBalance: account.initialBalance,
    entries: account.entries,
    dueDate: account.dueDate,
    isDeleted: account.isDeleted,
    referenceDate,
  });

  if (summary.currentBalanceCents < 0n) {
    throw new AppError(
      'Perubahan tidak valid karena menyebabkan saldo utang berjalan menjadi negatif.',
      400,
      'NEGATIVE_RUNNING_DEBT_BALANCE'
    );
  }

  const calculatedMap = new Map(summary.entryBalances.map((e) => [e.id, e.balanceAfter]));
  for (const entry of account.entries) {
    const nextBalanceAfter = calculatedMap.get(entry.id);
    if (
      nextBalanceAfter !== undefined &&
      decimalToCents(entry.balanceAfter) !== decimalToCents(nextBalanceAfter)
    ) {
      await tx.runningDebtEntry.update({
        where: { id: entry.id },
        data: { balanceAfter: nextBalanceAfter },
      });
    }
  }

  return tx.runningDebtAccount.update({
    where: { id: account.id },
    data: {
      totalCharged: centsToDecimalString(summary.totalChargedCents),
      totalPaid: centsToDecimalString(summary.totalPaidCents),
      currentBalance: centsToDecimalString(summary.currentBalanceCents),
      lastTransactionAt: summary.lastTransactionAt,
      status: summary.status,
    },
    include: {
      entries: {
        orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      },
      auditLogs: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });
}

export async function listRunningDebtsData(
  prisma: Prisma.TransactionClient | import('@prisma/client').PrismaClient,
  options: { includeArchived?: boolean; month?: string } = {}
) {
  const accounts = await prisma.runningDebtAccount.findMany({
    where: options.includeArchived ? {} : { isDeleted: false },
    include: {
      entries: {
        orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      },
      auditLogs: {
        orderBy: { createdAt: 'desc' },
      },
    },
    orderBy: [{ isDeleted: 'asc' }, { updatedAt: 'desc' }, { id: 'desc' }],
  });

  const entryIds = accounts.flatMap((a) => a.entries.map((e) => e.id));
  const cashTransactions =
    entryIds.length > 0
      ? await prisma.cashTransaction.findMany({
          where: {
            referenceType: CashReferenceType.RUNNING_DEBT_ENTRY,
            referenceId: { in: entryIds },
          },
          orderBy: [{ transactionDate: 'desc' }, { id: 'desc' }],
        })
      : [];

  const summary = computeRunningDebtDashboardSummary(accounts, options.month);

  return {
    accounts,
    cashTransactions,
    summary,
  };
}

export async function getRunningDebtDetailData(
  prisma: Prisma.TransactionClient | import('@prisma/client').PrismaClient,
  accountId: number,
  filter?: { startDate?: Date; endDate?: Date }
) {
  const account = await prisma.runningDebtAccount.findUnique({
    where: { id: accountId },
    include: {
      entries: {
        orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      },
      auditLogs: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!account) {
    throw new AppError('Akun utang berjalan tidak ditemukan.', 404, 'RUNNING_DEBT_NOT_FOUND');
  }

  const startStr = filter?.startDate ? toDateOnlyString(filter.startDate) : null;
  const endStr = filter?.endDate ? toDateOnlyString(filter.endDate) : null;

  const filteredEntries = account.entries.filter((e) => {
    const dStr = toDateOnlyString(e.transactionDate);
    if (startStr && dStr < startStr) return false;
    if (endStr && dStr > endStr) return false;
    return true;
  });

  const entryIds = account.entries.map((e) => e.id);
  const cashTransactions =
    entryIds.length > 0
      ? await prisma.cashTransaction.findMany({
          where: {
            referenceType: CashReferenceType.RUNNING_DEBT_ENTRY,
            referenceId: { in: entryIds },
          },
          orderBy: [{ transactionDate: 'desc' }, { id: 'desc' }],
        })
      : [];

  return {
    account: {
      ...account,
      entries: filteredEntries,
    },
    cashTransactions,
  };
}

export async function createRunningDebtAccountTx(
  tx: Prisma.TransactionClient,
  input: {
    storeName: string;
    ownerName?: string | null;
    phoneNumber?: string | null;
    address?: string | null;
    initialBalance?: string | number;
    startDate: Date;
    dueDate?: Date | null;
    notes?: string | null;
  }
) {
  const initialCents = decimalToCents(input.initialBalance ?? '0.00');
  if (initialCents < 0n) {
    throw new AppError('Saldo awal warung tidak boleh negatif.', 400, 'INVALID_INITIAL_BALANCE');
  }

  const initialStr = centsToDecimalString(initialCents);
  const summary = computeRunningDebtSummary({
    initialBalance: initialStr,
    entries: [],
    dueDate: input.dueDate ?? null,
    isDeleted: false,
  });

  const account = await tx.runningDebtAccount.create({
    data: {
      storeName: input.storeName.trim(),
      ownerName: input.ownerName?.trim() || null,
      phoneNumber: input.phoneNumber?.trim() || null,
      address: input.address?.trim() || null,
      initialBalance: initialStr,
      totalCharged: '0.00',
      totalPaid: '0.00',
      currentBalance: initialStr,
      startDate: input.startDate,
      dueDate: input.dueDate ?? null,
      lastTransactionAt: null,
      status: summary.status,
      notes: input.notes?.trim() || null,
      isDeleted: false,
    },
  });

  await tx.runningDebtAuditLog.create({
    data: {
      accountId: account.id,
      action: RunningDebtAuditAction.ACCOUNT_CREATED,
      previousAmount: '0.00',
      newAmount: initialStr,
      description: `Akun utang berjalan "${account.storeName}" dibuat dengan saldo awal Rp${initialStr}.`,
    },
  });

  return tx.runningDebtAccount.findUniqueOrThrow({
    where: { id: account.id },
    include: {
      entries: true,
      auditLogs: { orderBy: { createdAt: 'desc' } },
    },
  });
}

export async function updateRunningDebtAccountTx(
  tx: Prisma.TransactionClient,
  input: {
    accountId: number;
    storeName?: string;
    ownerName?: string | null;
    phoneNumber?: string | null;
    address?: string | null;
    initialBalance?: string | number;
    startDate?: Date;
    dueDate?: Date | null;
    notes?: string | null;
  }
) {
  const existing = await tx.runningDebtAccount.findUnique({
    where: { id: input.accountId },
  });

  if (!existing || existing.isDeleted) {
    throw new AppError(
      'Akun utang berjalan tidak ditemukan atau sedang diarsipkan.',
      404,
      'RUNNING_DEBT_NOT_FOUND'
    );
  }

  const nextInitialStr =
    input.initialBalance !== undefined
      ? centsToDecimalString(decimalToCents(input.initialBalance))
      : undefined;

  if (nextInitialStr !== undefined && decimalToCents(nextInitialStr) < 0n) {
    throw new AppError('Saldo awal tidak boleh negatif.', 400, 'INVALID_INITIAL_BALANCE');
  }

  await tx.runningDebtAccount.update({
    where: { id: existing.id },
    data: {
      ...(input.storeName !== undefined ? { storeName: input.storeName.trim() } : {}),
      ...(input.ownerName !== undefined
        ? { ownerName: input.ownerName?.trim() || null }
        : {}),
      ...(input.phoneNumber !== undefined
        ? { phoneNumber: input.phoneNumber?.trim() || null }
        : {}),
      ...(input.address !== undefined ? { address: input.address?.trim() || null } : {}),
      ...(nextInitialStr !== undefined ? { initialBalance: nextInitialStr } : {}),
      ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
      ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
    },
  });

  const synced = await syncRunningDebtAccountBalanceTx(tx, existing.id);

  await tx.runningDebtAuditLog.create({
    data: {
      accountId: existing.id,
      action: RunningDebtAuditAction.ACCOUNT_UPDATED,
      previousAmount: existing.currentBalance,
      newAmount: synced.currentBalance,
      description: `Profil akun warung "${synced.storeName}" diperbarui.`,
    },
  });

  return synced;
}

/**
 * Menambah transaksi belanja / utang baru (CHARGE) ke akun warung.
 * Tidak mengurangi saldo dompet dan tidak mencatat pemasukan baru.
 */
export async function addRunningDebtChargeTx(
  tx: Prisma.TransactionClient,
  input: {
    accountId: number;
    transactionDate: Date;
    description: string;
    amount: string | number;
    notes?: string | null;
    idempotencyKey?: string | null;
  }
) {
  const trimmedKey = input.idempotencyKey?.trim() || null;
  if (trimmedKey) {
    const duplicate = await tx.runningDebtEntry.findUnique({
      where: { idempotencyKey: trimmedKey },
    });
    if (duplicate) {
      throw new AppError(
        'Permintaan duplikat terdeteksi. Transaksi penambahan utang ini sudah tercatat.',
        409,
        'DUPLICATE_REQUEST'
      );
    }
  }

  const account = await tx.runningDebtAccount.findUnique({
    where: { id: input.accountId },
    include: {
      entries: {
        orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      },
    },
  });

  if (!account || account.isDeleted) {
    throw new AppError(
      'Akun warung tidak ditemukan atau sedang diarsipkan.',
      404,
      'RUNNING_DEBT_NOT_FOUND'
    );
  }

  const amountCents = decimalToCents(input.amount);
  if (amountCents <= 0n) {
    throw new AppError('Nominal penambahan utang harus lebih besar dari Rp0.', 400, 'INVALID_AMOUNT');
  }

  const beforeSummary = computeRunningDebtSummary({
    initialBalance: account.initialBalance,
    entries: account.entries,
    dueDate: account.dueDate,
    isDeleted: account.isDeleted,
  });

  const amountStr = centsToDecimalString(amountCents);
  const tentativeBalanceAfter = centsToDecimalString(beforeSummary.currentBalanceCents + amountCents);

  const entry = await tx.runningDebtEntry.create({
    data: {
      accountId: account.id,
      entryType: RunningDebtEntryType.CHARGE,
      status: RunningDebtEntryStatus.VALID,
      transactionDate: input.transactionDate,
      description: input.description.trim(),
      amount: amountStr,
      balanceAfter: tentativeBalanceAfter,
      walletId: null,
      cashTransactionId: null,
      idempotencyKey: trimmedKey,
      notes: input.notes?.trim() || null,
    },
  });

  const syncedAccount = await syncRunningDebtAccountBalanceTx(tx, account.id);

  await tx.runningDebtAuditLog.create({
    data: {
      accountId: account.id,
      entryId: entry.id,
      action: RunningDebtAuditAction.CHARGE_ADDED,
      previousAmount: centsToDecimalString(beforeSummary.currentBalanceCents),
      newAmount: syncedAccount.currentBalance,
      description: `Tambah utang "${entry.description}" sebesar Rp${amountStr} di ${account.storeName}. Saldo berjalan: Rp${centsToDecimalString(decimalToCents(syncedAccount.currentBalance))}.`,
    },
  });

  const updatedEntry =
    syncedAccount.entries.find((e) => e.id === entry.id) ?? entry;

  return {
    account: syncedAccount,
    entry: updatedEntry,
  };
}

/**
 * Mencatat pembayaran sebagian atau pelunasan utang warung (PAYMENT).
 * Mengurangi saldo dompet pembayar tepat satu kali di buku kas (cash_transactions).
 */
export async function addRunningDebtPaymentTx(
  tx: Prisma.TransactionClient,
  input: {
    accountId: number;
    transactionDate: Date;
    amount: string | number;
    walletId: number;
    notes?: string | null;
    idempotencyKey?: string | null;
  }
) {
  const trimmedKey = input.idempotencyKey?.trim() || null;
  if (trimmedKey) {
    const duplicate = await tx.runningDebtEntry.findUnique({
      where: { idempotencyKey: trimmedKey },
    });
    if (duplicate) {
      throw new AppError(
        'Permintaan duplikat terdeteksi. Pembayaran utang warung ini sudah tercatat.',
        409,
        'DUPLICATE_REQUEST'
      );
    }
  }

  const account = await tx.runningDebtAccount.findUnique({
    where: { id: input.accountId },
    include: {
      entries: {
        orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      },
    },
  });

  if (!account || account.isDeleted) {
    throw new AppError(
      'Akun warung tidak ditemukan atau sedang diarsipkan.',
      404,
      'RUNNING_DEBT_NOT_FOUND'
    );
  }

  const beforeSummary = computeRunningDebtSummary({
    initialBalance: account.initialBalance,
    entries: account.entries,
    dueDate: account.dueDate,
    isDeleted: account.isDeleted,
  });

  if (beforeSummary.currentBalanceCents <= 0n) {
    throw new AppError(
      `Utang pada "${account.storeName}" sudah lunas (saldo Rp0).`,
      400,
      'RUNNING_DEBT_ALREADY_SETTLED'
    );
  }

  const amountCents = decimalToCents(input.amount);
  if (amountCents <= 0n) {
    throw new AppError('Nominal pembayaran harus lebih besar dari Rp0.', 400, 'INVALID_AMOUNT');
  }

  if (amountCents > beforeSummary.currentBalanceCents) {
    throw new AppError(
      `Nominal pembayaran (Rp${centsToDecimalString(amountCents)}) tidak boleh melebihi sisa utang berjalan (Rp${centsToDecimalString(beforeSummary.currentBalanceCents)}).`,
      400,
      'OVERPAYMENT_NOT_ALLOWED'
    );
  }

  const wallet = await tx.wallet.findUnique({ where: { id: input.walletId } });
  if (!wallet || !wallet.isActive) {
    throw new AppError(
      'Dompet pembayaran tidak ditemukan atau berstatus nonaktif.',
      400,
      'WALLET_INACTIVE'
    );
  }

  const { availableCents } = await getWalletAvailableBalanceTx(tx, input.walletId);
  if (amountCents > availableCents) {
    throw new AppError(
      `Saldo tersedia ${wallet.name} (Rp${centsToDecimalString(availableCents)}) tidak mencukupi untuk pembayaran utang warung.`,
      400,
      'INSUFFICIENT_AVAILABLE_BALANCE'
    );
  }

  const amountStr = centsToDecimalString(amountCents);
  const tentativeBalanceAfter = centsToDecimalString(
    beforeSummary.currentBalanceCents - amountCents
  );
  const isFullPayoff = amountCents === beforeSummary.currentBalanceCents;
  const entryDescription = isFullPayoff
    ? `Pelunasan utang warung (${wallet.name})`
    : `Pembayaran utang warung (${wallet.name})`;

  const createdEntry = await tx.runningDebtEntry.create({
    data: {
      accountId: account.id,
      entryType: RunningDebtEntryType.PAYMENT,
      status: RunningDebtEntryStatus.VALID,
      transactionDate: input.transactionDate,
      description: entryDescription,
      amount: amountStr,
      balanceAfter: tentativeBalanceAfter,
      walletId: input.walletId,
      idempotencyKey: trimmedKey,
      notes: input.notes?.trim() || null,
    },
  });

  const ledger = await recordLedgerEntryTx(tx, {
    walletId: input.walletId,
    transactionDate: input.transactionDate,
    direction: 'OUTFLOW',
    classification: LedgerClassification.RUNNING_DEBT_PAYMENT,
    amount: amountStr,
    referenceType: CashReferenceType.RUNNING_DEBT_ENTRY,
    referenceId: createdEntry.id,
    description: `${isFullPayoff ? 'Pelunasan' : 'Pembayaran'} utang warung ${account.storeName}`,
  });

  await tx.runningDebtEntry.update({
    where: { id: createdEntry.id },
    data: { cashTransactionId: ledger.id },
  });

  const syncedAccount = await syncRunningDebtAccountBalanceTx(tx, account.id);

  await tx.runningDebtAuditLog.create({
    data: {
      accountId: account.id,
      entryId: createdEntry.id,
      walletId: input.walletId,
      action: RunningDebtAuditAction.PAYMENT_ADDED,
      previousAmount: centsToDecimalString(beforeSummary.currentBalanceCents),
      newAmount: syncedAccount.currentBalance,
      description: `Pembayaran Rp${amountStr} untuk ${account.storeName} melalui ${wallet.name}. Sisa utang: Rp${centsToDecimalString(decimalToCents(syncedAccount.currentBalance))}.`,
    },
  });

  const updatedEntry =
    syncedAccount.entries.find((e) => e.id === createdEntry.id) ?? createdEntry;

  return {
    account: syncedAccount,
    entry: updatedEntry,
    ledger,
  };
}

/**
 * Membatalkan transaksi utang berjalan (CHARGE atau PAYMENT) melalui reversal aman
 * tanpa menghapus baris transaksi ataupun entri cash_transactions.
 */
export async function reverseRunningDebtEntryTx(
  tx: Prisma.TransactionClient,
  input: { entryId: number; reason: string; transactionDate?: Date }
) {
  const trimmedReason = input.reason.trim();
  if (trimmedReason.length < 3) {
    throw new AppError('Alasan pembatalan wajib diisi minimal 3 karakter.', 400, 'INVALID_REASON');
  }

  const entry = await tx.runningDebtEntry.findUnique({
    where: { id: input.entryId },
    include: { account: true },
  });

  if (!entry || entry.status === RunningDebtEntryStatus.CANCELLED) {
    throw new AppError(
      'Transaksi utang berjalan tidak ditemukan atau sudah dibatalkan.',
      400,
      'INVALID_RUNNING_DEBT_ENTRY'
    );
  }
  if (entry.account.isDeleted) {
    throw new AppError(
      'Pulihkan akun warung terlebih dahulu sebelum membatalkan transaksi.',
      400,
      'RUNNING_DEBT_ARCHIVED'
    );
  }

  let reversalLedger = null;
  if (entry.entryType === RunningDebtEntryType.PAYMENT) {
    const originalLedgerId = entry.cashTransactionId;
    const originalLedger = originalLedgerId
      ? await tx.cashTransaction.findUnique({ where: { id: originalLedgerId } })
      : await tx.cashTransaction.findFirst({
          where: {
            referenceType: CashReferenceType.RUNNING_DEBT_ENTRY,
            referenceId: entry.id,
            reversalOfId: null,
            isVoided: false,
          },
          orderBy: { id: 'asc' },
        });

    if (!originalLedger) {
      throw new AppError(
        'Entri buku kas asli untuk pembayaran warung ini tidak ditemukan.',
        404,
        'LEDGER_ENTRY_NOT_FOUND'
      );
    }

    reversalLedger = await reverseLedgerEntryTx(tx, {
      originalLedgerId: originalLedger.id,
      transactionDate: input.transactionDate ?? new Date(),
      reversalClassification: LedgerClassification.RUNNING_DEBT_PAYMENT_REVERSAL,
      reason: trimmedReason,
    });
  } else {
    // Jika membatalkan CHARGE, pastikan total pembayaran yang sudah masuk tidak melebihi total tagihan tersisa
    const currentBalCents = decimalToCents(entry.account.currentBalance);
    const chargeCents = decimalToCents(entry.amount);
    if (currentBalCents - chargeCents < 0n) {
      throw new AppError(
        'Penambahan utang ini tidak dapat dibatalkan karena sebagian dananya sudah dibayar. Batalkan pembayaran terkait terlebih dahulu.',
        400,
        'CHARGE_ALREADY_PAID'
      );
    }
  }

  const cancelledEntry = await tx.runningDebtEntry.update({
    where: { id: entry.id },
    data: {
      status: RunningDebtEntryStatus.CANCELLED,
      cancelledAt: new Date(),
      cancelReason: trimmedReason,
    },
  });

  const syncedAccount = await syncRunningDebtAccountBalanceTx(tx, entry.accountId);

  await tx.runningDebtAuditLog.create({
    data: {
      accountId: entry.accountId,
      entryId: entry.id,
      walletId: entry.walletId,
      action: RunningDebtAuditAction.ENTRY_REVERSED,
      previousAmount: entry.account.currentBalance,
      newAmount: syncedAccount.currentBalance,
      description: `Transaksi ${entry.entryType} "${entry.description}" (Rp${centsToDecimalString(decimalToCents(entry.amount))}) dibatalkan. Alasan: ${trimmedReason}`,
    },
  });

  return {
    account: syncedAccount,
    entry: cancelledEntry,
    reversalLedger,
  };
}

export async function archiveOrDeleteRunningDebtAccountTx(
  tx: Prisma.TransactionClient,
  input: { accountId: number; reason: string }
) {
  const trimmedReason = input.reason.trim();
  if (trimmedReason.length < 3) {
    throw new AppError('Alasan pengarsipan/penghapusan wajib diisi minimal 3 karakter.', 400, 'INVALID_REASON');
  }

  const account = await tx.runningDebtAccount.findUnique({
    where: { id: input.accountId },
    include: {
      entries: { select: { id: true } },
    },
  });

  if (!account || account.isDeleted) {
    throw new AppError(
      'Akun warung tidak ditemukan atau sudah diarsipkan.',
      404,
      'RUNNING_DEBT_NOT_FOUND'
    );
  }

  if (account.entries.length === 0) {
    await tx.runningDebtAccount.delete({ where: { id: account.id } });
    await tx.runningDebtAuditLog.create({
      data: {
        accountId: null,
        action: RunningDebtAuditAction.ACCOUNT_DELETED_PERMANENT,
        previousAmount: account.currentBalance,
        newAmount: '0.00',
        description: `Akun warung "${account.storeName}" (#${account.id}) dihapus permanen karena belum memiliki riwayat transaksi. Alasan: ${trimmedReason}`,
      },
    });
    return { mode: 'PERMANENT_DELETE' as const };
  }

  const archived = await tx.runningDebtAccount.update({
    where: { id: account.id },
    data: {
      isDeleted: true,
      deletedAt: new Date(),
      deleteReason: trimmedReason,
      status: RunningDebtStatus.ARCHIVED,
    },
  });

  await tx.runningDebtAuditLog.create({
    data: {
      accountId: account.id,
      action: RunningDebtAuditAction.ACCOUNT_ARCHIVED,
      previousAmount: account.currentBalance,
      newAmount: account.currentBalance,
      description: `Akun warung "${account.storeName}" diarsipkan (${account.entries.length} riwayat transaksi dipertahankan). Alasan: ${trimmedReason}`,
    },
  });

  return { mode: 'ARCHIVE' as const, account: archived };
}

export async function restoreRunningDebtAccountTx(
  tx: Prisma.TransactionClient,
  input: { accountId: number }
) {
  const account = await tx.runningDebtAccount.findUnique({
    where: { id: input.accountId },
  });

  if (!account || !account.isDeleted) {
    throw new AppError(
      'Arsip akun warung tidak ditemukan.',
      404,
      'ARCHIVED_RUNNING_DEBT_NOT_FOUND'
    );
  }

  await tx.runningDebtAccount.update({
    where: { id: account.id },
    data: {
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
    },
  });

  const synced = await syncRunningDebtAccountBalanceTx(tx, account.id);

  await tx.runningDebtAuditLog.create({
    data: {
      accountId: account.id,
      action: RunningDebtAuditAction.ACCOUNT_RESTORED,
      newAmount: synced.currentBalance,
      description: `Akun warung "${synced.storeName}" dipulihkan dari arsip dengan saldo berjalan Rp${centsToDecimalString(decimalToCents(synced.currentBalance))}.`,
    },
  });

  return synced;
}
