import {
  CashReferenceType,
  DebtAuditAction,
  DebtPaymentStatus,
  DebtStatus,
  DebtType,
  LedgerClassification,
  Prisma,
} from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { centsToDecimalString, decimalToCents } from '../utils/decimal';
import { reverseLedgerEntryTx } from './ledger.service';

export interface DebtDeletionDecision {
  mode: 'PERMANENT_DELETE' | 'ARCHIVE';
  canPermanentDelete: boolean;
}

/**
 * Menentukan apakah catatan utang/piutang boleh dihapus permanen atau wajib soft delete (arsip).
 * Data LUNAS atau yang memiliki pembayaran / transaksi kas terkait TIDAK PERNAH dihapus permanen.
 */
export function evaluateDebtDeletion(params: {
  paymentCount: number;
  affectsCashNow: boolean;
  ledgerTxCount: number;
}): DebtDeletionDecision {
  const hasHistory =
    params.paymentCount > 0 || params.affectsCashNow || params.ledgerTxCount > 0;
  return {
    mode: hasHistory ? 'ARCHIVE' : 'PERMANENT_DELETE',
    canPermanentDelete: !hasHistory,
  };
}

/**
 * Menghitung ulang total terbayar, sisa tagihan, dan status utang/piutang dari cicilan berstatus VALID.
 */
export function computeRestoredDebtState(params: {
  initialAmountCents: bigint;
  validPaymentAmountsCents: bigint[];
  dueDate: Date;
  referenceDate: Date;
}): {
  paidCents: bigint;
  remainingCents: bigint;
  status: DebtStatus;
} {
  const paidCents = params.validPaymentAmountsCents.reduce(
    (sum, amt) => sum + (amt > 0n ? amt : 0n),
    0n
  );
  const remainingCents =
    params.initialAmountCents > paidCents ? params.initialAmountCents - paidCents : 0n;

  let status: DebtStatus = DebtStatus.UNPAID;
  if (remainingCents === 0n) {
    status = DebtStatus.PAID;
  } else if (paidCents > 0n) {
    status = DebtStatus.PARTIAL;
  } else if (params.dueDate.getTime() < params.referenceDate.getTime()) {
    status = DebtStatus.OVERDUE;
  }

  return { paidCents, remainingCents, status };
}

/**
 * Menghapus permanen (bila 0 pembayaran & tanpa transaksi kas terkait) atau mengarsipkan (soft delete)
 * catatan utang/piutang secara atomik tanpa menyentuh cash_transactions maupun debt_payments.
 */
export async function archiveOrDeleteDebtTx(
  tx: Prisma.TransactionClient,
  input: { debtId: number; reason: string; expectedType?: DebtType }
) {
  const trimmedReason = input.reason.trim();
  if (trimmedReason.length < 3) {
    throw new AppError('Alasan penghapusan wajib diisi minimal 3 karakter.', 400, 'INVALID_REASON');
  }

  const debt = await tx.debt.findUnique({
    where: { id: input.debtId },
    include: { payments: { select: { id: true } } },
  });

  if (!debt || debt.isDeleted || (input.expectedType && debt.type !== input.expectedType)) {
    throw new AppError('Catatan utang/piutang tidak ditemukan atau sudah diarsipkan.', 404, 'DEBT_NOT_FOUND');
  }

  const paymentIds = debt.payments.map((p) => p.id);
  const debtLedgerCount = await tx.cashTransaction.count({
    where: { referenceType: CashReferenceType.DEBT, referenceId: debt.id },
  });
  const paymentLedgerCount =
    paymentIds.length > 0
      ? await tx.cashTransaction.count({
          where: {
            referenceType: CashReferenceType.DEBT_PAYMENT,
            referenceId: { in: paymentIds },
          },
        })
      : 0;

  const decision = evaluateDebtDeletion({
    paymentCount: paymentIds.length,
    affectsCashNow: debt.affectsCashNow,
    ledgerTxCount: debtLedgerCount + paymentLedgerCount,
  });

  if (decision.mode === 'PERMANENT_DELETE') {
    await tx.debt.delete({ where: { id: debt.id } });
    await tx.debtAuditLog.create({
      data: {
        debtId: null,
        action: DebtAuditAction.DEBT_DELETED_PERMANENT,
        previousAmount: debt.initialAmount,
        newAmount: '0.00',
        description: `${debt.type} "${debt.partyName}" (#${debt.id}) dihapus permanen tanpa riwayat pembayaran. Alasan: ${trimmedReason}`,
      },
    });
    return { mode: 'PERMANENT_DELETE' as const };
  }

  const archived = await tx.debt.update({
    where: { id: debt.id },
    data: {
      isDeleted: true,
      deletedAt: new Date(),
      deleteReason: trimmedReason,
    },
  });

  await tx.debtAuditLog.create({
    data: {
      debtId: debt.id,
      action: DebtAuditAction.DEBT_ARCHIVED,
      previousAmount: debt.remainingAmount,
      newAmount: debt.remainingAmount,
      description: `${debt.type} "${debt.partyName}" diarsipkan (soft delete, ${paymentIds.length} cicilan dipertahankan). Alasan: ${trimmedReason}`,
    },
  });

  return { mode: 'ARCHIVE' as const, debt: archived };
}

/**
 * Memulihkan catatan utang/piutang dari arsip dan menghitung ulang status dari cicilan VALID.
 */
export async function restoreDebtTx(
  tx: Prisma.TransactionClient,
  input: { debtId: number; referenceDate?: Date; expectedType?: DebtType }
) {
  const debt = await tx.debt.findUnique({
    where: { id: input.debtId },
    include: {
      payments: {
        where: { status: DebtPaymentStatus.VALID },
        select: { amount: true },
      },
    },
  });

  if (!debt || !debt.isDeleted || (input.expectedType && debt.type !== input.expectedType)) {
    throw new AppError('Catatan arsip utang/piutang tidak ditemukan.', 404, 'ARCHIVED_DEBT_NOT_FOUND');
  }

  const recomputed = computeRestoredDebtState({
    initialAmountCents: decimalToCents(debt.initialAmount),
    validPaymentAmountsCents: debt.payments.map((p) => decimalToCents(p.amount)),
    dueDate: debt.dueDate,
    referenceDate: input.referenceDate ?? new Date(),
  });

  const restored = await tx.debt.update({
    where: { id: debt.id },
    data: {
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      paidAmount: centsToDecimalString(recomputed.paidCents),
      remainingAmount: centsToDecimalString(recomputed.remainingCents),
      status: recomputed.status,
    },
  });

  await tx.debtAuditLog.create({
    data: {
      debtId: debt.id,
      action: DebtAuditAction.DEBT_RESTORED,
      newAmount: centsToDecimalString(recomputed.remainingCents),
      description: `${debt.type} "${debt.partyName}" dipulihkan dari arsip dengan status ${recomputed.status}.`,
    },
  });

  return restored;
}

/**
 * Membatalkan pembayaran cicilan utang/piutang dengan membuat transaksi pembalik (reversal)
 * pada cash_transactions tanpa menghapus baris ledger atau riwayat cicilan asli.
 */
export async function reverseDebtPaymentTx(
  tx: Prisma.TransactionClient,
  input: { paymentId: number; reason: string; transactionDate?: Date; expectedType?: DebtType }
) {
  const trimmedReason = input.reason.trim();
  if (trimmedReason.length < 3) {
    throw new AppError('Alasan pembatalan wajib diisi minimal 3 karakter.', 400, 'INVALID_REASON');
  }

  const payment = await tx.debtPayment.findUnique({
    where: { id: input.paymentId },
    include: { debt: true },
  });

  if (
    !payment ||
    payment.status === DebtPaymentStatus.CANCELLED ||
    (input.expectedType && payment.debt.type !== input.expectedType)
  ) {
    throw new AppError('Cicilan tidak ditemukan atau sudah dibatalkan.', 400, 'INVALID_PAYMENT');
  }
  if (payment.debt.isDeleted) {
    throw new AppError('Pulihkan catatan utang/piutang terlebih dahulu sebelum membatalkan cicilan.', 400, 'DEBT_ARCHIVED');
  }

  const originalLedger = await tx.cashTransaction.findFirst({
    where: {
      referenceType: CashReferenceType.DEBT_PAYMENT,
      referenceId: payment.id,
      reversalOfId: null,
      isVoided: false,
    },
    orderBy: { id: 'asc' },
  });

  if (!originalLedger) {
    throw new AppError(
      'Entri cash_transactions asli untuk cicilan ini tidak ditemukan.',
      404,
      'LEDGER_ENTRY_NOT_FOUND'
    );
  }

  const reversalClassification =
    payment.debt.type === DebtType.DEBT
      ? LedgerClassification.DEBT_REPAYMENT_REVERSAL
      : LedgerClassification.RECEIVABLE_REPAYMENT_REVERSAL;

  const reversalLedger = await reverseLedgerEntryTx(tx, {
    originalLedgerId: originalLedger.id,
    transactionDate: input.transactionDate ?? new Date(),
    reversalClassification,
    reason: trimmedReason,
  });

  const cancelledPayment = await tx.debtPayment.update({
    where: { id: payment.id },
    data: {
      status: DebtPaymentStatus.CANCELLED,
      cancelledAt: new Date(),
      cancelReason: trimmedReason,
    },
  });

  const validPayments = await tx.debtPayment.findMany({
    where: { debtId: payment.debtId, status: DebtPaymentStatus.VALID },
    select: { amount: true },
  });

  const recomputed = computeRestoredDebtState({
    initialAmountCents: decimalToCents(payment.debt.initialAmount),
    validPaymentAmountsCents: validPayments.map((p) => decimalToCents(p.amount)),
    dueDate: payment.debt.dueDate,
    referenceDate: input.transactionDate ?? new Date(),
  });

  const updatedDebt = await tx.debt.update({
    where: { id: payment.debtId },
    data: {
      paidAmount: centsToDecimalString(recomputed.paidCents),
      remainingAmount: centsToDecimalString(recomputed.remainingCents),
      status: recomputed.status,
    },
  });

  await tx.debtAuditLog.create({
    data: {
      debtId: payment.debtId,
      walletId: payment.walletId,
      paymentId: payment.id,
      action: DebtAuditAction.PAYMENT_REVERSED,
      previousAmount: payment.amount,
      newAmount: '0.00',
      description: `Cicilan #${payment.id} dibatalkan via reversal ledger #${reversalLedger.id}. Alasan: ${trimmedReason}`,
    },
  });

  return {
    payment: cancelledPayment,
    debt: updatedDebt,
    reversalLedger,
  };
}

export async function listDebtsData(
  prisma: Prisma.TransactionClient | import('@prisma/client').PrismaClient,
  options: { type?: DebtType; includeArchived?: boolean } = {}
) {
  const debts = await prisma.debt.findMany({
    where: {
      ...(options.type ? { type: options.type } : {}),
      ...(options.includeArchived ? {} : { isDeleted: false }),
    },
    include: {
      payments: { orderBy: [{ paymentDate: 'desc' }, { id: 'desc' }] },
      auditLogs: { orderBy: { createdAt: 'desc' } },
    },
    orderBy: [{ isDeleted: 'asc' }, { dueDate: 'asc' }, { id: 'desc' }],
  });

  const paymentIds = debts.flatMap((d) => d.payments.map((p) => p.id));
  const cashTransactions =
    paymentIds.length > 0
      ? await prisma.cashTransaction.findMany({
          where: {
            referenceType: CashReferenceType.DEBT_PAYMENT,
            referenceId: { in: paymentIds },
          },
          orderBy: [{ transactionDate: 'desc' }, { id: 'desc' }],
        })
      : [];

  return {
    debts,
    cashTransactions,
  };
}

export async function createDebtTx(
  tx: Prisma.TransactionClient,
  input: {
    type: DebtType;
    partyName: string;
    initialAmount: string | number;
    loanDate: Date;
    dueDate: Date;
    walletId?: number | null;
    affectsCashNow?: boolean;
    notes?: string | null;
  }
) {
  const amountCents = decimalToCents(input.initialAmount);
  if (amountCents <= 0n) {
    throw new AppError('Nominal awal harus lebih besar dari Rp0.', 400, 'INVALID_AMOUNT');
  }

  const amountStr = centsToDecimalString(amountCents);
  const now = new Date();
  const initialStatus =
    input.dueDate.getTime() < new Date(now.toISOString().slice(0, 10)).getTime()
      ? DebtStatus.OVERDUE
      : DebtStatus.UNPAID;

  const shouldAffectCash = Boolean(input.affectsCashNow && input.walletId);
  const debt = await tx.debt.create({
    data: {
      type: input.type,
      partyName: input.partyName.trim(),
      walletId: shouldAffectCash ? input.walletId! : null,
      initialAmount: amountStr,
      paidAmount: '0.00',
      remainingAmount: amountStr,
      loanDate: input.loanDate,
      dueDate: input.dueDate,
      status: initialStatus,
      affectsCashNow: shouldAffectCash,
      notes: input.notes?.trim() || null,
      isDeleted: false,
    },
  });

  if (shouldAffectCash && input.walletId) {
    const { recordLedgerEntryTx } = await import('./ledger.service');
    await recordLedgerEntryTx(tx, {
      walletId: input.walletId,
      transactionDate: input.loanDate,
      direction: input.type === DebtType.DEBT ? 'INFLOW' : 'OUTFLOW',
      classification:
        input.type === DebtType.DEBT
          ? LedgerClassification.DEBT_DISBURSEMENT
          : LedgerClassification.RECEIVABLE_DISBURSEMENT,
      amount: amountStr,
      referenceType: CashReferenceType.DEBT,
      referenceId: debt.id,
      description: `${input.type === DebtType.DEBT ? 'Pencairan pinjaman utang dari' : 'Pemberian pinjaman piutang ke'} ${debt.partyName}`,
    });
  }

  await tx.debtAuditLog.create({
    data: {
      debtId: debt.id,
      walletId: shouldAffectCash ? input.walletId ?? null : null,
      action: DebtAuditAction.DEBT_CREATED,
      newAmount: amountStr,
      description: `${input.type === DebtType.DEBT ? 'Utang kepada' : 'Piutang kepada'} ${debt.partyName} sebesar Rp${amountStr} dicatat.`,
    },
  });

  return tx.debt.findUniqueOrThrow({
    where: { id: debt.id },
    include: { payments: true, auditLogs: { orderBy: { createdAt: 'desc' } } },
  });
}

export async function addDebtPaymentTx(
  tx: Prisma.TransactionClient,
  input: {
    debtId: number;
    paymentDate: Date;
    amount: string | number;
    walletId: number;
    notes?: string | null;
    expectedType?: DebtType;
  }
) {
  const debt = await tx.debt.findUnique({
    where: { id: input.debtId },
    include: {
      payments: {
        where: { status: DebtPaymentStatus.VALID },
        select: { amount: true },
      },
    },
  });

  if (!debt || debt.isDeleted || (input.expectedType && debt.type !== input.expectedType)) {
    throw new AppError('Catatan utang/piutang tidak ditemukan atau sedang diarsipkan.', 404, 'DEBT_NOT_FOUND');
  }

  const amountCents = decimalToCents(input.amount);
  const remainingCents = decimalToCents(debt.remainingAmount);
  if (amountCents <= 0n || amountCents > remainingCents) {
    throw new AppError(
      'Nominal cicilan harus lebih besar dari Rp0 dan tidak boleh melebihi sisa tagihan.',
      400,
      'INVALID_PAYMENT_AMOUNT'
    );
  }

  const wallet = await tx.wallet.findUnique({ where: { id: input.walletId } });
  if (!wallet || !wallet.isActive) {
    throw new AppError('Dompet tidak ditemukan atau berstatus nonaktif.', 400, 'WALLET_INACTIVE');
  }

  if (debt.type === DebtType.DEBT) {
    const { getWalletAvailableBalanceTx } = await import('./savings.service');
    const { availableCents } = await getWalletAvailableBalanceTx(tx, input.walletId);
    if (amountCents > availableCents) {
      throw new AppError(
        `Saldo tersedia ${wallet.name} (Rp${centsToDecimalString(availableCents)}) tidak mencukupi untuk membayar cicilan utang.`,
        400,
        'INSUFFICIENT_AVAILABLE_BALANCE'
      );
    }
  }

  const amountStr = centsToDecimalString(amountCents);
  const payment = await tx.debtPayment.create({
    data: {
      debtId: debt.id,
      walletId: input.walletId,
      paymentDate: input.paymentDate,
      amount: amountStr,
      notes: input.notes?.trim() || null,
      status: DebtPaymentStatus.VALID,
    },
  });

  const { recordLedgerEntryTx } = await import('./ledger.service');
  const ledger = await recordLedgerEntryTx(tx, {
    walletId: input.walletId,
    transactionDate: input.paymentDate,
    direction: debt.type === DebtType.DEBT ? 'OUTFLOW' : 'INFLOW',
    classification:
      debt.type === DebtType.DEBT
        ? LedgerClassification.DEBT_REPAYMENT
        : LedgerClassification.RECEIVABLE_REPAYMENT,
    amount: amountStr,
    referenceType: CashReferenceType.DEBT_PAYMENT,
    referenceId: payment.id,
    description: `${debt.type === DebtType.DEBT ? 'Pembayaran utang ke' : 'Penerimaan piutang dari'} ${debt.partyName}`,
  });

  const recomputed = computeRestoredDebtState({
    initialAmountCents: decimalToCents(debt.initialAmount),
    validPaymentAmountsCents: [
      ...debt.payments.map((p) => decimalToCents(p.amount)),
      amountCents,
    ],
    dueDate: debt.dueDate,
    referenceDate: input.paymentDate,
  });

  const updatedDebt = await tx.debt.update({
    where: { id: debt.id },
    data: {
      paidAmount: centsToDecimalString(recomputed.paidCents),
      remainingAmount: centsToDecimalString(recomputed.remainingCents),
      status: recomputed.status,
    },
  });

  await tx.debtAuditLog.create({
    data: {
      debtId: debt.id,
      walletId: input.walletId,
      paymentId: payment.id,
      action: DebtAuditAction.PAYMENT_ADDED,
      newAmount: amountStr,
      description: `${debt.type === DebtType.DEBT ? 'Cicilan utang' : 'Penerimaan piutang'} Rp${amountStr} (${debt.partyName}) melalui ${wallet.name}.`,
    },
  });

  return {
    debt: updatedDebt,
    payment,
    ledger,
  };
}
