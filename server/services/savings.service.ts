import {
  CashFlowDirection,
  CashReferenceType,
  LedgerClassification,
  NotificationType,
  Prisma,
  SavingsAuditAction,
  SavingsContributionStatus,
  SavingsGoalStatus,
} from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { centsToDecimalString, decimalToCents } from '../utils/decimal';
import { recordLedgerEntryTx } from './ledger.service';

export interface PureContributionRecord {
  amountCents: bigint;
  status: 'VALID' | 'CANCELLED';
}

export interface PureProgressSummary {
  totalCollectedCents: bigint;
  remainingCents: bigint;
  percentage: number;
  isAchieved: boolean;
}

/**
 * Menghitung saldo tersedia dompet = Saldo Aktual - Total Alokasi Target Tabungan aktif.
 * Menjamin dana tabungan yang sudah dicadangkan tidak dapat dipakai ulang (anti double allocation).
 */
export function computeWalletAvailableCents(
  currentBalanceCents: bigint,
  activeAllocationsCents: bigint[]
): bigint {
  const reserved = activeAllocationsCents.reduce((sum, amt) => sum + (amt > 0n ? amt : 0n), 0n);
  const available = currentBalanceCents - reserved;
  return available > 0n ? available : 0n;
}

/**
 * Menghitung progres target tabungan berdasarkan setoran berstatus VALID saja.
 */
export function computeSavingsGoalProgress(
  targetAmountCents: bigint,
  contributions: PureContributionRecord[]
): PureProgressSummary {
  const totalCollectedCents = contributions
    .filter((c) => c.status === 'VALID')
    .reduce((sum, c) => sum + c.amountCents, 0n);

  const remainingCents =
    targetAmountCents > totalCollectedCents ? targetAmountCents - totalCollectedCents : 0n;

  const pct =
    targetAmountCents > 0n
      ? Math.min(Number((totalCollectedCents * 10000n) / targetAmountCents) / 100, 100)
      : 0;

  return {
    totalCollectedCents,
    remainingCents,
    percentage: pct,
    isAchieved: targetAmountCents > 0n && totalCollectedCents >= targetAmountCents,
  };
}

export interface PlannedPurchaseDeduction {
  walletId: number;
  amountCents: bigint;
}

/**
 * Merencanakan pemotongan saldo aktual dompet saat target tabungan dikonversi menjadi pembelian nyata.
 * Alokasi dana target dilepas terlebih dahulu lalu saldo dompet dipotong SEKALI saja (tanpa double deduction).
 */
export function planGoalPurchaseDeductions(params: {
  actualAmountCents: bigint;
  paymentMode: 'ALLOCATED' | 'SINGLE_WALLET';
  allocations: Array<{ walletId: number; allocatedCents: bigint }>;
  wallets: Array<{ id: number; name: string; isActive: boolean; currentBalanceCents: bigint; totalOtherAllocatedCents: bigint }>;
  singleWalletId?: number;
  topUpWalletId?: number;
}): {
  deductions: PlannedPurchaseDeduction[];
  releasedSurplusCents: bigint;
} {
  if (params.actualAmountCents <= 0n) {
    throw new AppError('Nominal pembelian harus lebih besar dari Rp0.', 400, 'INVALID_AMOUNT');
  }

  const walletMap = new Map(params.wallets.map((w) => [w.id, w]));
  const goalAllocMap = new Map<number, bigint>();
  let totalGoalAllocated = 0n;

  for (const a of params.allocations) {
    if (a.allocatedCents > 0n) {
      goalAllocMap.set(a.walletId, (goalAllocMap.get(a.walletId) ?? 0n) + a.allocatedCents);
      totalGoalAllocated += a.allocatedCents;
    }
  }

  const deductionsMap = new Map<number, bigint>();

  if (params.paymentMode === 'SINGLE_WALLET') {
    if (!params.singleWalletId) {
      throw new AppError('Dompet pembayaran wajib dipilih.', 400, 'WALLET_REQUIRED');
    }
    const w = walletMap.get(params.singleWalletId);
    if (!w || !w.isActive) {
      throw new AppError('Dompet pembayaran tidak ditemukan atau nonaktif.', 400, 'WALLET_INACTIVE');
    }
    // Setelah alokasi target ini dilepas, saldo yang bisa dibelanjakan = currentBalance - totalOtherAllocated
    const maxSpendable = w.currentBalanceCents - w.totalOtherAllocatedCents;
    if (params.actualAmountCents > maxSpendable) {
      throw new AppError(
        `Saldo tersedia pada ${w.name} setelah melepas alokasi tidak mencukupi.`,
        400,
        'INSUFFICIENT_WALLET_BALANCE'
      );
    }
    deductionsMap.set(w.id, params.actualAmountCents);
  } else {
    let remaining = params.actualAmountCents;
    for (const [wid, allocCents] of goalAllocMap.entries()) {
      if (remaining <= 0n) break;
      const take = allocCents < remaining ? allocCents : remaining;
      const w = walletMap.get(wid);
      if (!w || w.currentBalanceCents - w.totalOtherAllocatedCents < take) {
        throw new AppError(
          `Saldo aktual pada dompet alokasi ${w?.name ?? wid} tidak mencukupi.`,
          400,
          'INSUFFICIENT_WALLET_BALANCE'
        );
      }
      if (take > 0n) {
        deductionsMap.set(wid, (deductionsMap.get(wid) ?? 0n) + take);
        remaining -= take;
      }
    }

    if (remaining > 0n) {
      const topUpId = params.topUpWalletId ?? params.wallets.find((w) => w.isActive)?.id;
      const extraWallet = topUpId ? walletMap.get(topUpId) : undefined;
      if (!extraWallet || !extraWallet.isActive) {
        throw new AppError('Dompet penutup kekurangan dana tidak aktif.', 400, 'WALLET_INACTIVE');
      }
      const alreadyUsedFromExtra = deductionsMap.get(extraWallet.id) ?? 0n;
      const extraAvailable =
        extraWallet.currentBalanceCents - extraWallet.totalOtherAllocatedCents - alreadyUsedFromExtra;
      if (extraAvailable < remaining) {
        throw new AppError(
          `Saldo tersedia pada ${extraWallet.name} tidak mencukupi kekurangan pembelian.`,
          400,
          'INSUFFICIENT_WALLET_BALANCE'
        );
      }
      deductionsMap.set(extraWallet.id, alreadyUsedFromExtra + remaining);
    }
  }

  const releasedSurplusCents =
    totalGoalAllocated > params.actualAmountCents
      ? totalGoalAllocated - params.actualAmountCents
      : 0n;

  return {
    deductions: Array.from(deductionsMap.entries()).map(([walletId, amountCents]) => ({
      walletId,
      amountCents,
    })),
    releasedSurplusCents,
  };
}

/**
 * Menghitung saldo tersedia dompet secara transaksional dari MySQL 8.
 */
export async function getWalletAvailableBalanceTx(
  tx: Prisma.TransactionClient,
  walletId: number
): Promise<{ currentCents: bigint; allocatedCents: bigint; availableCents: bigint }> {
  const wallet = await tx.wallet.findUnique({ where: { id: walletId } });
  if (!wallet) {
    throw new AppError(`Dompet dengan ID ${walletId} tidak ditemukan.`, 404, 'WALLET_NOT_FOUND');
  }

  const allocations = await tx.savingsGoalAllocation.findMany({
    where: {
      walletId,
      allocatedAmount: { gt: 0 },
      goal: {
        status: {
          in: [
            SavingsGoalStatus.ACTIVE,
            SavingsGoalStatus.ACHIEVED,
            SavingsGoalStatus.PAUSED,
          ],
        },
      },
    },
    select: { allocatedAmount: true },
  });

  const currentCents = decimalToCents(wallet.currentBalance);
  const allocList = allocations.map((a) => decimalToCents(a.allocatedAmount));
  const allocatedCents = allocList.reduce((s, c) => s + c, 0n);
  const availableCents = computeWalletAvailableCents(currentCents, allocList);

  return { currentCents, allocatedCents, availableCents };
}

/**
 * Menambahkan setoran alokasi target tabungan secara atomik.
 * Tidak membuat transaksi pengeluaran dan tidak mengubah wallets.current_balance.
 */
export async function addSavingsContributionTx(
  tx: Prisma.TransactionClient,
  input: {
    goalId: number;
    walletId: number;
    amount: string | number;
    contributionDate: Date;
    note?: string;
  }
) {
  const amountCents = decimalToCents(input.amount);
  if (amountCents <= 0n) {
    throw new AppError('Nominal setoran harus lebih besar dari Rp0.', 400, 'INVALID_AMOUNT');
  }

  const goal = await tx.savingsGoal.findUnique({ where: { id: input.goalId } });
  if (!goal) {
    throw new AppError('Target tabungan tidak ditemukan.', 404, 'GOAL_NOT_FOUND');
  }
  if (
    goal.status === SavingsGoalStatus.CANCELLED ||
    goal.status === SavingsGoalStatus.COMPLETED ||
    goal.status === SavingsGoalStatus.PURCHASED
  ) {
    throw new AppError(
      'Tidak dapat menambah setoran ke target yang sudah selesai, dibeli, atau dibatalkan.',
      400,
      'GOAL_CLOSED'
    );
  }

  const wallet = await tx.wallet.findUnique({ where: { id: input.walletId } });
  if (!wallet || !wallet.isActive) {
    throw new AppError('Dompet sumber tidak ditemukan atau nonaktif.', 400, 'WALLET_INACTIVE');
  }

  const { availableCents } = await getWalletAvailableBalanceTx(tx, input.walletId);
  if (amountCents > availableCents) {
    throw new AppError(
      `Saldo tersedia ${wallet.name} (Rp${centsToDecimalString(availableCents)}) tidak mencukupi untuk alokasi sebesar Rp${centsToDecimalString(amountCents)}.`,
      400,
      'INSUFFICIENT_AVAILABLE_BALANCE'
    );
  }

  const amountStr = centsToDecimalString(amountCents);
  const contribution = await tx.savingsContribution.create({
    data: {
      goalId: input.goalId,
      walletId: input.walletId,
      amount: amountStr,
      contributionDate: input.contributionDate,
      note: input.note?.trim() || null,
      status: SavingsContributionStatus.VALID,
    },
  });

  const existingAlloc = await tx.savingsGoalAllocation.findUnique({
    where: {
      goalId_walletId: { goalId: input.goalId, walletId: input.walletId },
    },
  });

  if (existingAlloc) {
    const nextAlloc = decimalToCents(existingAlloc.allocatedAmount) + amountCents;
    await tx.savingsGoalAllocation.update({
      where: { id: existingAlloc.id },
      data: { allocatedAmount: centsToDecimalString(nextAlloc) },
    });
  } else {
    await tx.savingsGoalAllocation.create({
      data: {
        goalId: input.goalId,
        walletId: input.walletId,
        allocatedAmount: amountStr,
      },
    });
  }

  await tx.savingsAuditLog.create({
    data: {
      goalId: input.goalId,
      walletId: input.walletId,
      contributionId: contribution.id,
      action: SavingsAuditAction.CONTRIBUTION_ADDED,
      newAmount: amountStr,
      description: `Setoran alokasi Rp${amountStr} dari dompet ${wallet.name}.`,
    },
  });

  const allValid = await tx.savingsContribution.findMany({
    where: { goalId: input.goalId, status: SavingsContributionStatus.VALID },
    select: { amount: true },
  });
  const totalCollectedCents = allValid.reduce((s, r) => s + decimalToCents(r.amount), 0n);
  const targetCents = decimalToCents(goal.targetAmount);

  if (goal.status === SavingsGoalStatus.ACTIVE && totalCollectedCents >= targetCents) {
    await tx.savingsGoal.update({
      where: { id: input.goalId },
      data: { status: SavingsGoalStatus.ACHIEVED },
    });

    await tx.savingsAuditLog.create({
      data: {
        goalId: input.goalId,
        action: SavingsAuditAction.STATUS_CHANGED,
        description: `Target "${goal.name}" mencapai 100% dan berstatus Tercapai.`,
      },
    });

    await tx.notification.upsert({
      where: {
        type_referenceType_referenceId_reminderKey: {
          type: NotificationType.SAVINGS_GOAL_ACHIEVED,
          referenceType: 'SAVINGS_GOAL',
          referenceId: input.goalId,
          reminderKey: 'ACHIEVED_100',
        },
      },
      create: {
        type: NotificationType.SAVINGS_GOAL_ACHIEVED,
        referenceType: 'SAVINGS_GOAL',
        referenceId: input.goalId,
        reminderKey: 'ACHIEVED_100',
        title: `Target Tabungan Tercapai: ${goal.name}`,
        message: `Total tabungan mencapai Rp${centsToDecimalString(totalCollectedCents)}.`,
      },
      update: {},
    });
  }

  return contribution;
}

/**
 * Mengubah setoran valid dengan jejak audit dan penyesuaian alokasi dompet.
 */
export async function editSavingsContributionTx(
  tx: Prisma.TransactionClient,
  contributionId: number,
  input: {
    walletId: number;
    amount: string | number;
    contributionDate: Date;
    note?: string;
  }
) {
  const existing = await tx.savingsContribution.findUnique({
    where: { id: contributionId },
  });
  if (!existing || existing.status !== SavingsContributionStatus.VALID) {
    throw new AppError('Setoran tidak ditemukan atau sudah dibatalkan.', 400, 'INVALID_CONTRIBUTION');
  }

  const nextAmountCents = decimalToCents(input.amount);
  if (nextAmountCents <= 0n) {
    throw new AppError('Nominal setoran harus lebih besar dari Rp0.', 400, 'INVALID_AMOUNT');
  }

  const prevAmountCents = decimalToCents(existing.amount);
  const nextWallet = await tx.wallet.findUnique({ where: { id: input.walletId } });
  if (!nextWallet || !nextWallet.isActive) {
    throw new AppError('Dompet tujuan alokasi tidak aktif.', 400, 'WALLET_INACTIVE');
  }

  const { availableCents } = await getWalletAvailableBalanceTx(tx, input.walletId);
  const maxAllowed =
    input.walletId === existing.walletId ? availableCents + prevAmountCents : availableCents;

  if (nextAmountCents > maxAllowed) {
    throw new AppError(
      `Saldo tersedia ${nextWallet.name} tidak mencukupi perubahan setoran.`,
      400,
      'INSUFFICIENT_AVAILABLE_BALANCE'
    );
  }

  const prevAlloc = await tx.savingsGoalAllocation.findUnique({
    where: {
      goalId_walletId: { goalId: existing.goalId, walletId: existing.walletId },
    },
  });
  if (prevAlloc) {
    const reduced = decimalToCents(prevAlloc.allocatedAmount) - prevAmountCents;
    await tx.savingsGoalAllocation.update({
      where: { id: prevAlloc.id },
      data: { allocatedAmount: centsToDecimalString(reduced > 0n ? reduced : 0n) },
    });
  }

  const targetAlloc = await tx.savingsGoalAllocation.findUnique({
    where: {
      goalId_walletId: { goalId: existing.goalId, walletId: input.walletId },
    },
  });
  if (targetAlloc) {
    const increased = decimalToCents(targetAlloc.allocatedAmount) + nextAmountCents;
    await tx.savingsGoalAllocation.update({
      where: { id: targetAlloc.id },
      data: { allocatedAmount: centsToDecimalString(increased) },
    });
  } else {
    await tx.savingsGoalAllocation.create({
      data: {
        goalId: existing.goalId,
        walletId: input.walletId,
        allocatedAmount: centsToDecimalString(nextAmountCents),
      },
    });
  }

  const nextAmountStr = centsToDecimalString(nextAmountCents);
  const updated = await tx.savingsContribution.update({
    where: { id: contributionId },
    data: {
      walletId: input.walletId,
      amount: nextAmountStr,
      contributionDate: input.contributionDate,
      note: input.note?.trim() || null,
    },
  });

  await tx.savingsAuditLog.create({
    data: {
      goalId: existing.goalId,
      walletId: input.walletId,
      contributionId,
      action: SavingsAuditAction.CONTRIBUTION_UPDATED,
      previousAmount: centsToDecimalString(prevAmountCents),
      newAmount: nextAmountStr,
      description: `Setoran diubah dari Rp${centsToDecimalString(prevAmountCents)} menjadi Rp${nextAmountStr}.`,
    },
  });

  return updated;
}

/**
 * Membatalkan setoran tanpa menghapus permanen dan mengembalikan dana alokasi ke saldo tersedia.
 */
export async function cancelSavingsContributionTx(
  tx: Prisma.TransactionClient,
  contributionId: number
) {
  const existing = await tx.savingsContribution.findUnique({
    where: { id: contributionId },
  });
  if (!existing || existing.status === SavingsContributionStatus.CANCELLED) {
    throw new AppError('Setoran sudah dibatalkan atau tidak ditemukan.', 400, 'INVALID_CONTRIBUTION');
  }

  const amountCents = decimalToCents(existing.amount);
  const updated = await tx.savingsContribution.update({
    where: { id: contributionId },
    data: {
      status: SavingsContributionStatus.CANCELLED,
      cancelledAt: new Date(),
    },
  });

  const alloc = await tx.savingsGoalAllocation.findUnique({
    where: {
      goalId_walletId: { goalId: existing.goalId, walletId: existing.walletId },
    },
  });
  if (alloc) {
    const nextAlloc = decimalToCents(alloc.allocatedAmount) - amountCents;
    await tx.savingsGoalAllocation.update({
      where: { id: alloc.id },
      data: { allocatedAmount: centsToDecimalString(nextAlloc > 0n ? nextAlloc : 0n) },
    });
  }

  await tx.savingsAuditLog.create({
    data: {
      goalId: existing.goalId,
      walletId: existing.walletId,
      contributionId,
      action: SavingsAuditAction.CONTRIBUTION_CANCELLED,
      previousAmount: centsToDecimalString(amountCents),
      newAmount: '0.00',
      description: `Setoran Rp${centsToDecimalString(amountCents)} dibatalkan; alokasi dikembalikan ke saldo tersedia.`,
    },
  });

  return updated;
}

/**
 * Mengonversi target tabungan menjadi transaksi pengeluaran nyata SEKALI saja (anti double deduction),
 * melepas alokasi dana target, dan menandai target berstatus PURCHASED.
 */
export async function markSavingsGoalPurchasedTx(
  tx: Prisma.TransactionClient,
  input: {
    goalId: number;
    title: string;
    expenseCategoryId: number;
    purchaseDate: Date;
    actualAmount: string | number;
    paymentMode: 'ALLOCATED' | 'SINGLE_WALLET';
    singleWalletId?: number;
    topUpWalletId?: number;
    notes?: string;
  }
) {
  const goal = await tx.savingsGoal.findUnique({
    where: { id: input.goalId },
    include: { allocations: true },
  });
  if (!goal) {
    throw new AppError('Target tabungan tidak ditemukan.', 404, 'GOAL_NOT_FOUND');
  }

  const actualCents = decimalToCents(input.actualAmount);
  const wallets = await tx.wallet.findMany();
  const otherAllocs = await tx.savingsGoalAllocation.findMany({
    where: {
      goalId: { not: input.goalId },
      allocatedAmount: { gt: 0 },
      goal: {
        status: {
          in: [
            SavingsGoalStatus.ACTIVE,
            SavingsGoalStatus.ACHIEVED,
            SavingsGoalStatus.PAUSED,
          ],
        },
      },
    },
  });

  const otherMap = new Map<number, bigint>();
  for (const a of otherAllocs) {
    otherMap.set(a.walletId, (otherMap.get(a.walletId) ?? 0n) + decimalToCents(a.allocatedAmount));
  }

  const plan = planGoalPurchaseDeductions({
    actualAmountCents: actualCents,
    paymentMode: input.paymentMode,
    allocations: goal.allocations.map((a) => ({
      walletId: a.walletId,
      allocatedCents: decimalToCents(a.allocatedAmount),
    })),
    wallets: wallets.map((w) => ({
      id: w.id,
      name: w.name,
      isActive: w.isActive,
      currentBalanceCents: decimalToCents(w.currentBalance),
      totalOtherAllocatedCents: otherMap.get(w.id) ?? 0n,
    })),
    singleWalletId: input.singleWalletId,
    topUpWalletId: input.topUpWalletId,
  });

  // 1. Lepas semua alokasi target agar tidak membekukan dana lagi
  await tx.savingsGoalAllocation.updateMany({
    where: { goalId: input.goalId },
    data: { allocatedAmount: '0.00' },
  });

  // 2. Catat pengeluaran & potong ledger SEKALI per dompet pembayaran
  let firstExpenseId: number | null = null;
  for (const d of plan.deductions) {
    const amtStr = centsToDecimalString(d.amountCents);
    const expense = await tx.expense.create({
      data: {
        transactionDate: input.purchaseDate,
        title: input.title,
        categoryId: input.expenseCategoryId,
        walletId: d.walletId,
        amount: amtStr,
        notes: input.notes ?? `Pembelian Target Tabungan "${goal.name}"`,
        isRecurring: false,
      },
    });
    if (firstExpenseId === null) firstExpenseId = expense.id;

    await recordLedgerEntryTx(tx, {
      walletId: d.walletId,
      transactionDate: input.purchaseDate,
      direction: CashFlowDirection.OUTFLOW,
      classification: LedgerClassification.EXPENSE,
      amount: amtStr,
      referenceType: CashReferenceType.EXPENSE,
      referenceId: expense.id,
      description: `Pembelian target "${goal.name}": ${input.title}`,
    });
  }

  // 3. Tandai target SUDAH DIBELI + tulis audit log
  const updatedGoal = await tx.savingsGoal.update({
    where: { id: input.goalId },
    data: {
      status: SavingsGoalStatus.PURCHASED,
      purchasedExpenseId: firstExpenseId,
    },
  });

  await tx.savingsAuditLog.create({
    data: {
      goalId: input.goalId,
      action: SavingsAuditAction.GOAL_PURCHASED,
      newAmount: centsToDecimalString(actualCents),
      description: `Target "${goal.name}" ditandai sudah dibeli senilai Rp${centsToDecimalString(actualCents)}. Surplus alokasi dilepas: Rp${centsToDecimalString(plan.releasedSurplusCents)}.`,
    },
  });

  return {
    goal: updatedGoal,
    deductions: plan.deductions,
    releasedSurplusCents: plan.releasedSurplusCents,
  };
}
