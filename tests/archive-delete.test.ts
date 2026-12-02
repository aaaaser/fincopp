import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DebtStatus, SavingsGoalStatus } from '@prisma/client';
import {
  computeRestoredDebtState,
  evaluateDebtDeletion,
  reverseDebtPaymentTx,
} from '../server/services/debt.service';
import {
  archiveOrDeleteSavingsGoalTx,
  evaluateSavingsGoalDeletion,
  validateSavingsGoalRestoration,
} from '../server/services/savings.service';
import { INITIAL_DEBTS, INITIAL_SAVINGS_GOALS } from '../src/mock/seedData';

test('Target Tabungan: hapus permanen hanya diizinkan bila 0 setoran & tanpa transaksi pembelian', () => {
  const perm = evaluateSavingsGoalDeletion({
    contributionCount: 0,
    hasPurchaseTransaction: false,
    allocatedTotalCents: 0n,
  });
  assert.equal(perm.mode, 'PERMANENT_DELETE');
  assert.equal(perm.canPermanentDelete, true);
  assert.equal(perm.shouldReleaseAllocations, false);

  const archiveWithDeposits = evaluateSavingsGoalDeletion({
    contributionCount: 2,
    hasPurchaseTransaction: false,
    allocatedTotalCents: 150000000n,
  });
  assert.equal(archiveWithDeposits.mode, 'ARCHIVE');
  assert.equal(archiveWithDeposits.canPermanentDelete, false);
  assert.equal(archiveWithDeposits.shouldReleaseAllocations, true);

  const archiveWithPurchase = evaluateSavingsGoalDeletion({
    contributionCount: 0,
    hasPurchaseTransaction: true,
    allocatedTotalCents: 0n,
  });
  assert.equal(archiveWithPurchase.mode, 'ARCHIVE');
  assert.equal(archiveWithPurchase.canPermanentDelete, false);
});

test('Pemulihan Target Tabungan: menolak bila saldo tersedia dompet tidak cukup, berhasil bila cukup', () => {
  assert.throws(
    () =>
      validateSavingsGoalRestoration({
        previousStatus: SavingsGoalStatus.ACTIVE,
        validContributions: [{ walletId: 1, amountCents: 200000000n }],
        wallets: [
          {
            id: 1,
            name: 'BCA Utama',
            isActive: true,
            currentBalanceCents: 300000000n,
            otherAllocatedCents: 150000000n, // Tersedia hanya 1.500.000
          },
        ],
      }),
    /tidak mencukupi/i
  );

  assert.throws(
    () =>
      validateSavingsGoalRestoration({
        previousStatus: SavingsGoalStatus.ACTIVE,
        validContributions: [{ walletId: 2, amountCents: 50000000n }],
        wallets: [
          {
            id: 2,
            name: 'Dompet Nonaktif',
            isActive: false,
            currentBalanceCents: 500000000n,
            otherAllocatedCents: 0n,
          },
        ],
      }),
    /nonaktif/i
  );

  const ok = validateSavingsGoalRestoration({
    previousStatus: SavingsGoalStatus.PAUSED,
    validContributions: [
      { walletId: 1, amountCents: 100000000n },
      { walletId: 1, amountCents: 50000000n },
    ],
    wallets: [
      {
        id: 1,
        name: 'BCA Utama',
        isActive: true,
        currentBalanceCents: 500000000n,
        otherAllocatedCents: 200000000n, // Tersedia 3.000.000 >= 1.500.000
      },
    ],
  });
  assert.equal(ok.restoredStatus, SavingsGoalStatus.PAUSED);
  assert.deepEqual(ok.requiredAllocations, [{ walletId: 1, amountCents: 150000000n }]);
});

test('Utang & Piutang: data dengan riwayat pembayaran atau transaksi kas wajib soft delete', () => {
  const perm = evaluateDebtDeletion({
    paymentCount: 0,
    affectsCashNow: false,
    ledgerTxCount: 0,
  });
  assert.equal(perm.mode, 'PERMANENT_DELETE');
  assert.equal(perm.canPermanentDelete, true);

  // Utang berstatus LUNAS yang punya riwayat cicilan TIDAK BOLEH dihapus permanen
  const paidWithHistory = evaluateDebtDeletion({
    paymentCount: 1,
    affectsCashNow: false,
    ledgerTxCount: 1,
  });
  assert.equal(paidWithHistory.mode, 'ARCHIVE');
  assert.equal(paidWithHistory.canPermanentDelete, false);

  const cashDisbursedOnly = evaluateDebtDeletion({
    paymentCount: 0,
    affectsCashNow: true,
    ledgerTxCount: 1,
  });
  assert.equal(cashDisbursedOnly.mode, 'ARCHIVE');
  assert.equal(cashDisbursedOnly.canPermanentDelete, false);
});

test('Pemulihan Utang & Pembatalan Cicilan: hitung ulang nominal & status dari pembayaran VALID saja', () => {
  const partial = computeRestoredDebtState({
    initialAmountCents: 100000000n,
    validPaymentAmountsCents: [40000000n],
    dueDate: new Date('2026-12-01'),
    referenceDate: new Date('2026-11-18'),
  });
  assert.equal(partial.paidCents, 40000000n);
  assert.equal(partial.remainingCents, 60000000n);
  assert.equal(partial.status, DebtStatus.PARTIAL);

  // Jika semua cicilan dibatalkan (validPaymentAmountsCents = []) dan lewat jatuh tempo -> OVERDUE
  const overdueAfterReversal = computeRestoredDebtState({
    initialAmountCents: 100000000n,
    validPaymentAmountsCents: [],
    dueDate: new Date('2026-11-10'),
    referenceDate: new Date('2026-11-18'),
  });
  assert.equal(overdueAfterReversal.paidCents, 0n);
  assert.equal(overdueAfterReversal.remainingCents, 100000000n);
  assert.equal(overdueAfterReversal.status, DebtStatus.OVERDUE);
});

test('Validasi Alasan Wajib: menolak penghapusan atau reversal dengan alasan < 3 karakter', async () => {
  await assert.rejects(
    () =>
      archiveOrDeleteSavingsGoalTx({} as never, {
        goalId: 1,
        reason: 'ok',
      }),
    /minimal 3 karakter/i
  );

  await assert.rejects(
    () =>
      reverseDebtPaymentTx({} as never, {
        paymentId: 1,
        reason: ' ',
      }),
    /minimal 3 karakter/i
  );
});

test('Keamanan Skema Prisma & Migrasi: bebas cascade delete pada transaksi keuangan & mendukung reversal ledger', () => {
  const schema = fs.readFileSync(path.resolve(process.cwd(), 'prisma/schema.prisma'), 'utf8');
  assert.equal(schema.includes('onDelete: Cascade'), false);
  assert.ok(schema.includes('reversal_of_id'));
  assert.ok(schema.includes('@@map("debt_audit_logs")'));
  assert.ok(schema.includes('DEBT_REPAYMENT_REVERSAL'));
  assert.ok(schema.includes('RECEIVABLE_REPAYMENT_REVERSAL'));

  const migration = fs.readFileSync(
    path.resolve(
      process.cwd(),
      'prisma/migrations/20261202000000_add_archive_and_reversal/migration.sql'
    ),
    'utf8'
  );
  assert.ok(!migration.includes('ON DELETE CASCADE'));
  assert.ok(migration.includes('cash_transactions_reversal_of_id_fkey'));
  assert.ok(migration.includes('CREATE TABLE `debt_audit_logs`'));
});

test('Seed Data Prototype: menyediakan contoh data arsip dan target 0 setoran tanpa masuk ke total aktif', () => {
  const activeDebts = INITIAL_DEBTS.filter((d) => !d.isDeleted);
  const archivedDebts = INITIAL_DEBTS.filter((d) => Boolean(d.isDeleted));
  assert.ok(archivedDebts.length >= 1);
  assert.ok(activeDebts.length >= 1);

  const activeGoals = INITIAL_SAVINGS_GOALS.filter(
    (g) => !g.isDeleted && g.status !== 'DIARSIPKAN'
  );
  const archivedGoals = INITIAL_SAVINGS_GOALS.filter(
    (g) => Boolean(g.isDeleted) || g.status === 'DIARSIPKAN'
  );
  assert.ok(archivedGoals.length >= 1);
  assert.ok(activeGoals.length >= 1);
});
