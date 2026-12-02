import {
  CashFlowDirection,
  CashReferenceType,
  LedgerClassification,
  Prisma,
  PrismaClient,
  SavingsGoalStatus,
  WalletType,
} from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { centsToDecimalString, decimalToCents } from '../utils/decimal';
import { recordLedgerEntryTx } from './ledger.service';

export async function listWalletsWithAllocations(prisma: PrismaClient | Prisma.TransactionClient) {
  const [wallets, activeAllocations] = await Promise.all([
    prisma.wallet.findMany({
      orderBy: { id: 'asc' },
    }),
    prisma.savingsGoalAllocation.findMany({
      where: {
        allocatedAmount: { gt: 0 },
        goal: {
          isDeleted: false,
          status: {
            in: [
              SavingsGoalStatus.ACTIVE,
              SavingsGoalStatus.ACHIEVED,
              SavingsGoalStatus.PAUSED,
            ],
          },
        },
      },
      select: {
        walletId: true,
        allocatedAmount: true,
      },
    }),
  ]);

  const allocMap = new Map<number, bigint>();
  for (const alloc of activeAllocations) {
    allocMap.set(
      alloc.walletId,
      (allocMap.get(alloc.walletId) ?? 0n) + decimalToCents(alloc.allocatedAmount)
    );
  }

  return wallets.map((w) => {
    const currentCents = decimalToCents(w.currentBalance);
    const allocatedCents = allocMap.get(w.id) ?? 0n;
    const availableCents = currentCents > allocatedCents ? currentCents - allocatedCents : 0n;
    return {
      ...w,
      allocatedAmount: centsToDecimalString(allocatedCents),
      availableBalance: centsToDecimalString(availableCents),
    };
  });
}

export async function listNonRecurringExpenseCategories(
  prisma: PrismaClient | Prisma.TransactionClient
) {
  return prisma.expenseCategory.findMany({
    where: { isRecurringType: false },
    orderBy: { id: 'asc' },
  });
}

export async function createWalletTx(
  tx: Prisma.TransactionClient,
  input: {
    name: string;
    type: WalletType;
    initialBalance: string | number;
    description?: string;
    isActive: boolean;
  }
) {
  const trimmedName = input.name.trim();
  const existing = await tx.wallet.findUnique({ where: { name: trimmedName } });
  if (existing) {
    throw new AppError(
      `Dompet dengan nama "${trimmedName}" sudah terdaftar.`,
      409,
      'DUPLICATE_WALLET'
    );
  }

  const initialCents = decimalToCents(input.initialBalance);
  const initialStr = centsToDecimalString(initialCents);

  const wallet = await tx.wallet.create({
    data: {
      name: trimmedName,
      type: input.type,
      initialBalance: initialStr,
      currentBalance: '0.00',
      description: input.description?.trim() || null,
      isActive: input.isActive,
    },
  });

  if (initialCents > 0n) {
    await recordLedgerEntryTx(tx, {
      walletId: wallet.id,
      transactionDate: new Date(),
      direction: CashFlowDirection.INFLOW,
      classification: LedgerClassification.INITIAL_BALANCE,
      amount: initialStr,
      referenceType: CashReferenceType.WALLET,
      referenceId: wallet.id,
      description: `Saldo awal dompet ${wallet.name}`,
    });
  }

  return tx.wallet.findUniqueOrThrow({ where: { id: wallet.id } });
}

export async function updateWalletTx(
  tx: Prisma.TransactionClient,
  walletId: number,
  input: {
    name?: string;
    type?: WalletType;
    description?: string | null;
    isActive?: boolean;
  }
) {
  const existing = await tx.wallet.findUnique({ where: { id: walletId } });
  if (!existing) {
    throw new AppError(`Dompet dengan ID ${walletId} tidak ditemukan.`, 404, 'WALLET_NOT_FOUND');
  }

  const nextName = input.name?.trim();
  if (nextName && nextName !== existing.name) {
    const dup = await tx.wallet.findUnique({ where: { name: nextName } });
    if (dup) {
      throw new AppError(
        `Dompet dengan nama "${nextName}" sudah terdaftar.`,
        409,
        'DUPLICATE_WALLET'
      );
    }
  }

  return tx.wallet.update({
    where: { id: walletId },
    data: {
      ...(nextName ? { name: nextName } : {}),
      ...(input.type ? { type: input.type } : {}),
      ...(input.description !== undefined
        ? { description: input.description?.trim() || null }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });
}
