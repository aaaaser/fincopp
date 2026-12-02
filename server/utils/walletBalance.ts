import { Prisma, SavingsGoalStatus } from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { centsToDecimalString, decimalToCents } from './decimal';

export interface WalletAvailabilityInfo {
  id: number;
  name: string;
  isActive: boolean;
  currentCents: bigint;
  allocatedCents: bigint;
  availableCents: bigint;
}

/**
 * Menghitung saldo tersedia dompet secara akurat berbasis BigInt sen:
 * saldoTersedia = currentBalance - total alokasi Target Tabungan aktif.
 */
export async function getWalletAvailabilityTx(
  tx: Prisma.TransactionClient,
  walletId: number,
  options: { requireActive?: boolean } = {}
): Promise<WalletAvailabilityInfo> {
  const wallet = await tx.wallet.findUnique({
    where: { id: walletId },
  });

  if (!wallet) {
    throw new AppError(`Dompet dengan ID ${walletId} tidak ditemukan.`, 404, 'WALLET_NOT_FOUND');
  }

  if (options.requireActive && !wallet.isActive) {
    throw new AppError(
      `Dompet "${wallet.name}" berstatus nonaktif dan tidak dapat digunakan untuk transaksi.`,
      400,
      'WALLET_INACTIVE'
    );
  }

  const activeAllocs = await tx.savingsGoalAllocation.findMany({
    where: {
      walletId,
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
    select: { allocatedAmount: true },
  });

  const allocatedCents = activeAllocs.reduce(
    (sum, item) => sum + decimalToCents(item.allocatedAmount),
    0n
  );
  const currentCents = decimalToCents(wallet.currentBalance);
  const availableCents = currentCents > allocatedCents ? currentCents - allocatedCents : 0n;

  return {
    id: wallet.id,
    name: wallet.name,
    isActive: wallet.isActive,
    currentCents,
    allocatedCents,
    availableCents,
  };
}

export function formatInsufficientAvailableMessage(
  wallet: WalletAvailabilityInfo,
  requiredCents: bigint
): string {
  return `Saldo tersedia dompet "${wallet.name}" (Rp${centsToDecimalString(wallet.availableCents)}) tidak mencukupi untuk transaksi sebesar Rp${centsToDecimalString(requiredCents)} (saldo aktual Rp${centsToDecimalString(wallet.currentCents)}, alokasi tabungan Rp${centsToDecimalString(wallet.allocatedCents)}).`;
}
