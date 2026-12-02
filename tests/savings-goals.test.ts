import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  computeSavingsGoalProgress,
  computeWalletAvailableCents,
  planGoalPurchaseDeductions,
} from '../server/services/savings.service';
import { calculateSavingsProgress } from '../src/utils/savings';

test('Target Tabungan: kalkulasi progres, sisa target, dan persentase dibatasi 100%', () => {
  const summary = computeSavingsGoalProgress(1_000_000_00n, [
    { amountCents: 400_000_00n, status: 'VALID' },
    { amountCents: 350_000_00n, status: 'VALID' },
    { amountCents: 500_000_00n, status: 'CANCELLED' },
  ]);

  assert.equal(summary.totalCollectedCents, 750_000_00n);
  assert.equal(summary.remainingCents, 250_000_00n);
  assert.equal(summary.percentage, 75);
  assert.equal(summary.isAchieved, false);

  const overSummary = computeSavingsGoalProgress(1_000_000_00n, [
    { amountCents: 1_250_000_00n, status: 'VALID' },
  ]);
  assert.equal(overSummary.remainingCents, 0n);
  assert.equal(overSummary.percentage, 100);
  assert.equal(overSummary.isAchieved, true);
});

test('Target Tabungan: saldo tersedia dompet mencegah over-allocation lintas target', () => {
  const currentBalance = 12_450_000_00n;
  const allocatedGoal1 = 6_200_000_00n;
  const allocatedGoal2 = 1_500_000_00n;

  const available = computeWalletAvailableCents(currentBalance, [
    allocatedGoal1,
    allocatedGoal2,
  ]);

  assert.equal(available, 4_750_000_00n);
  // Simulasi permintaan alokasi baru sebesar Rp5.000.000 harus ditolak karena > Rp4.750.000
  assert.equal(5_000_000_00n > available, true);
  // Setelah pembatalan alokasi Rp1.500.000, saldo tersedia kembali naik
  const afterCancel = computeWalletAvailableCents(currentBalance, [allocatedGoal1]);
  assert.equal(afterCancel, 6_250_000_00n);
});

test('Target Tabungan: pembelian menggunakan dana alokasi tanpa pemotongan ganda dan melepas surplus', () => {
  const plan = planGoalPurchaseDeductions({
    actualAmountCents: 2_300_000_00n,
    paymentMode: 'ALLOCATED',
    allocations: [
      { walletId: 1, allocatedCents: 2_000_000_00n },
      { walletId: 2, allocatedCents: 500_000_00n },
    ],
    wallets: [
      {
        id: 1,
        name: 'BCA',
        isActive: true,
        currentBalanceCents: 5_000_000_00n,
        totalOtherAllocatedCents: 1_000_000_00n,
      },
      {
        id: 2,
        name: 'DANA',
        isActive: true,
        currentBalanceCents: 1_000_000_00n,
        totalOtherAllocatedCents: 0n,
      },
    ],
  });

  const totalDeducted = plan.deductions.reduce((s, d) => s + d.amountCents, 0n);
  assert.equal(totalDeducted, 2_300_000_00n);
  assert.equal(plan.releasedSurplusCents, 200_000_00n);
  assert.deepEqual(plan.deductions, [
    { walletId: 1, amountCents: 2_000_000_00n },
    { walletId: 2, amountCents: 300_000_00n },
  ]);
});

test('Target Tabungan: mode dompet tunggal menolak jika saldo melebihi dana tersedia pasca-pelepasan', () => {
  assert.throws(
    () =>
      planGoalPurchaseDeductions({
        actualAmountCents: 4_500_000_00n,
        paymentMode: 'SINGLE_WALLET',
        singleWalletId: 1,
        allocations: [{ walletId: 1, allocatedCents: 2_000_000_00n }],
        wallets: [
          {
            id: 1,
            name: 'BCA',
            isActive: true,
            currentBalanceCents: 5_000_000_00n,
            totalOtherAllocatedCents: 1_000_000_00n,
          },
        ],
      }),
    /tidak mencukupi/
  );
});

test('Frontend Utilitas Tabungan: estimasi tanggal tercapai bersifat indikatif dan mengabaikan setoran dibatalkan', () => {
  const result = calculateSavingsProgress(
    {
      id: 'sg-test',
      name: 'Monitor 4K',
      category: 'Peralatan kerja',
      description: 'Monitor kerja resolusi 4K',
      targetAmount: 6_000_000,
      startDate: '2026-09-01',
      targetDate: '2027-01-31',
      priority: 'SEDANG',
      status: 'AKTIF',
      linkedWalletIds: ['w-bca'],
      createdAt: '2026-09-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
    [
      {
        id: 'c1',
        goalId: 'sg-test',
        walletId: 'w-bca',
        amount: 1_500_000,
        contributionDate: '2026-09-15',
        status: 'VALID',
        createdAt: '2026-09-15T00:00:00Z',
        updatedAt: '2026-09-15T00:00:00Z',
      },
      {
        id: 'c2',
        goalId: 'sg-test',
        walletId: 'w-bca',
        amount: 1_500_000,
        contributionDate: '2026-10-15',
        status: 'VALID',
        createdAt: '2026-10-15T00:00:00Z',
        updatedAt: '2026-10-15T00:00:00Z',
      },
      {
        id: 'c3',
        goalId: 'sg-test',
        walletId: 'w-bca',
        amount: 2_000_000,
        contributionDate: '2026-11-01',
        status: 'DIBATALKAN',
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-02T00:00:00Z',
      },
    ]
  );

  assert.equal(result.totalCollected, 3_000_000);
  assert.equal(result.remainingAmount, 3_000_000);
  assert.equal(result.percentage, 50);
  assert.equal(result.validContributionCount, 2);
  assert.equal(result.growthSeries.length, 2);
  assert.ok(result.estimatedDateIso !== null);
  assert.ok(result.estimateNote.toLowerCase().includes('indikatif'));
});

test('SQL Migration Target Tabungan tersedia dan mencakup seluruh tabel & foreign key', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'prisma/migrations/20261201000000_add_savings_goals/migration.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');
  assert.ok(sql.includes('CREATE TABLE `savings_goals`'));
  assert.ok(sql.includes('CREATE TABLE `savings_goal_allocations`'));
  assert.ok(sql.includes('CREATE TABLE `savings_contributions`'));
  assert.ok(sql.includes('CREATE TABLE `savings_audit_logs`'));
  assert.ok(sql.includes('DECIMAL(18, 2)'));
});
