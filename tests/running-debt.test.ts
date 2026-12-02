import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import test from 'node:test';
import {
  CashReferenceType,
  LedgerClassification,
  RunningDebtEntryStatus,
  RunningDebtEntryType,
  RunningDebtStatus,
  WalletType,
} from '@prisma/client';
import { createExpressApp } from '../server/app';
import {
  addRunningDebtChargeTx,
  addRunningDebtPaymentTx,
  archiveOrDeleteRunningDebtAccountTx,
  computeRunningDebtDashboardSummary,
  computeRunningDebtSummary,
  createRunningDebtAccountTx,
  getRunningDebtDetailData,
  listRunningDebtsData,
  restoreRunningDebtAccountTx,
  reverseRunningDebtEntryTx,
  updateRunningDebtAccountTx,
} from '../server/services/runningDebt.service';

async function withExpressServer(
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = createExpressApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

function createStatefulRunningDebtPrismaMock() {
  let seq = 1;
  const nextId = () => ++seq;

  const wallets = [
    {
      id: 1,
      name: 'BCA Utama',
      type: WalletType.BANK,
      initialBalance: '10000000.00',
      currentBalance: '10000000.00',
      description: 'Rekening utama',
      isActive: true,
      createdAt: new Date('2026-12-01T00:00:00Z'),
      updatedAt: new Date('2026-12-01T00:00:00Z'),
    },
    {
      id: 2,
      name: 'Kas Tunai',
      type: WalletType.CASH,
      initialBalance: '50000.00',
      currentBalance: '50000.00',
      description: 'Dompet kecil',
      isActive: true,
      createdAt: new Date('2026-12-01T00:00:00Z'),
      updatedAt: new Date('2026-12-01T00:00:00Z'),
    },
  ];

  const savingsGoals: Array<Record<string, unknown>> = [
    {
      id: 90,
      name: 'Dana Darurat',
      status: 'ACTIVE',
      isDeleted: false,
    },
  ];
  const savingsAllocations: Array<Record<string, unknown>> = [
    // Mengalokasikan Rp30.000 dari Kas Tunai (saldo 50.000 -> tersedia hanya 20.000)
    {
      id: 91,
      goalId: 90,
      walletId: 2,
      allocatedAmount: '30000.00',
    },
  ];

  const accounts: Array<Record<string, unknown>> = [];
  const entries: Array<Record<string, unknown>> = [];
  const auditLogs: Array<Record<string, unknown>> = [];
  const cashTransactions: Array<Record<string, unknown>> = [];

  const getSortedEntriesForAccount = (accountId: number) =>
    entries
      .filter((e) => e.accountId === accountId)
      .sort((a, b) => {
        const dA = (a.transactionDate as Date).toISOString().slice(0, 10);
        const dB = (b.transactionDate as Date).toISOString().slice(0, 10);
        if (dA !== dB) return dA.localeCompare(dB);
        const cDiff = (a.createdAt as Date).getTime() - (b.createdAt as Date).getTime();
        if (cDiff !== 0) return cDiff;
        return Number(a.id) - Number(b.id);
      });

  const hydrateAccount = (acc: Record<string, unknown>) => ({
    ...acc,
    entries: getSortedEntriesForAccount(Number(acc.id)),
    auditLogs: auditLogs
      .filter((l) => l.accountId === acc.id)
      .sort((a, b) => (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime()),
  });

  const tx = {
    wallet: {
      findUnique: async ({ where }: { where: { id: number } }) =>
        wallets.find((w) => w.id === where.id) ?? null,
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: Record<string, unknown>;
      }) => {
        const w = wallets.find((item) => item.id === where.id);
        if (!w) throw new Error('Wallet not found');
        Object.assign(w, data, { updatedAt: new Date() });
        return w;
      },
    },
    savingsGoalAllocation: {
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        savingsAllocations.filter((a) => {
          if (where?.walletId !== undefined && a.walletId !== where.walletId) return false;
          if (where?.goal) {
            const g = savingsGoals.find((item) => item.id === a.goalId);
            if (!g || g.isDeleted) return false;
          }
          return true;
        }),
    },
    runningDebtAccount: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextId(),
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
          deleteReason: null,
          ...data,
        };
        accounts.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: { id: number } }) => {
        const acc = accounts.find((item) => item.id === where.id);
        return acc ? hydrateAccount(acc) : null;
      },
      findUniqueOrThrow: async ({ where }: { where: { id: number } }) => {
        const acc = accounts.find((item) => item.id === where.id);
        if (!acc) throw new Error('Account not found');
        return hydrateAccount(acc);
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        accounts
          .filter((a) => {
            if (where?.isDeleted === false && a.isDeleted) return false;
            return true;
          })
          .map(hydrateAccount),
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: Record<string, unknown>;
      }) => {
        const acc = accounts.find((item) => item.id === where.id);
        if (!acc) throw new Error('Account not found');
        Object.assign(acc, data, { updatedAt: new Date() });
        return hydrateAccount(acc);
      },
      delete: async ({ where }: { where: { id: number } }) => {
        const idx = accounts.findIndex((item) => item.id === where.id);
        if (idx === -1) throw new Error('Account not found');
        const [removed] = accounts.splice(idx, 1);
        return removed;
      },
    },
    runningDebtEntry: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextId(),
          walletId: null,
          cashTransactionId: null,
          idempotencyKey: null,
          notes: null,
          cancelledAt: null,
          cancelReason: null,
          createdAt: new Date(Date.now() + entries.length * 10),
          ...data,
        };
        entries.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: { id?: number; idempotencyKey?: string } }) => {
        const entry =
          where.id !== undefined
            ? entries.find((e) => e.id === where.id)
            : entries.find((e) => e.idempotencyKey === where.idempotencyKey);
        if (!entry) return null;
        const acc = accounts.find((a) => a.id === entry.accountId);
        return {
          ...entry,
          account: acc ?? null,
        };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: Record<string, unknown>;
      }) => {
        const entry = entries.find((e) => e.id === where.id);
        if (!entry) throw new Error('Entry not found');
        Object.assign(entry, data);
        return entry;
      },
    },
    runningDebtAuditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), createdAt: new Date(), ...data };
        auditLogs.push(row);
        return row;
      },
    },
    cashTransaction: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextId(),
          isVoided: false,
          voidedAt: null,
          reversalOfId: null,
          createdAt: new Date(),
          ...data,
        };
        cashTransactions.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: { id: number } }) => {
        const row = cashTransactions.find((ct) => ct.id === where.id);
        if (!row) return null;
        const reversedBy =
          cashTransactions.find((other) => other.reversalOfId === row.id) ?? null;
        return { ...row, reversedBy };
      },
      findFirst: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        cashTransactions.find((ct) => {
          if (where?.referenceType && ct.referenceType !== where.referenceType) return false;
          if (where?.referenceId !== undefined && ct.referenceId !== where.referenceId) {
            return false;
          }
          if (where?.reversalOfId === null && ct.reversalOfId !== null) return false;
          if (where?.isVoided === false && ct.isVoided) return false;
          return true;
        }) ?? null,
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        cashTransactions.filter((ct) => {
          if (where?.referenceType && ct.referenceType !== where.referenceType) return false;
          if (
            where?.referenceId &&
            typeof where.referenceId === 'object' &&
            'in' in where.referenceId &&
            !(where.referenceId as { in: number[] }).in.includes(Number(ct.referenceId))
          ) {
            return false;
          }
          return true;
        }),
    },
  };

  return {
    tx: tx as unknown as Parameters<typeof createRunningDebtAccountTx>[0],
    state: {
      wallets,
      accounts,
      entries,
      auditLogs,
      cashTransactions,
    },
  };
}

test('Skenario Wajib Warung Bu Siti (10 Langkah): 0 -> +50rb -> +30rb -> -20rb -> +40rb = Rp100.000, saldo dompet -Rp20.000, bebas duplikat', async () => {
  const { tx, state } = createStatefulRunningDebtPrismaMock();

  // 1. Buat akun Warung Bu Siti dengan saldo awal 0
  const created = await createRunningDebtAccountTx(tx, {
    storeName: 'Warung Bu Siti',
    ownerName: 'Bu Siti',
    phoneNumber: '081234567890',
    address: 'Jl. Kenanga No. 5',
    initialBalance: '0.00',
    startDate: new Date('2026-12-01'),
    notes: 'Belanja kebutuhan harian',
  });
  assert.equal(created.storeName, 'Warung Bu Siti');
  assert.equal(created.currentBalance, '0.00');
  assert.equal(created.status, RunningDebtStatus.SETTLED);

  // 2. Tambah utang Rp50.000 (tidak memotong dompet & tidak menambah pemasukan)
  const charge1 = await addRunningDebtChargeTx(tx, {
    accountId: created.id,
    transactionDate: new Date('2026-12-02'),
    description: 'Beras 5kg + Minyak Goreng',
    amount: '50000.00',
    idempotencyKey: 'warung-chg-1',
  });
  assert.equal(charge1.account.currentBalance, '50000.00');
  assert.equal(charge1.entry.balanceAfter, '50000.00');
  assert.equal(state.wallets[0].currentBalance, '10000000.00');
  assert.equal(state.cashTransactions.length, 0);

  // 3. Tambah utang lagi Rp30.000 -> total Rp80.000
  const charge2 = await addRunningDebtChargeTx(tx, {
    accountId: created.id,
    transactionDate: new Date('2026-12-03'),
    description: 'Telur, Gula, Kopi',
    amount: '30000.00',
    idempotencyKey: 'warung-chg-2',
  });
  assert.equal(charge2.account.currentBalance, '80000.00');
  assert.equal(charge2.entry.balanceAfter, '80000.00');
  assert.equal(state.wallets[0].currentBalance, '10000000.00');

  // 4. Bayar sebagian Rp20.000 dari dompet BCA Utama -> sisa utang Rp60.000, saldo BCA Utama berkurang Rp20.000
  const pay1 = await addRunningDebtPaymentTx(tx, {
    accountId: created.id,
    transactionDate: new Date('2026-12-04'),
    amount: '20000.00',
    walletId: 1,
    notes: 'Cicilan pertama',
    idempotencyKey: 'warung-pay-1',
  });
  assert.equal(pay1.account.currentBalance, '60000.00');
  assert.equal(pay1.entry.balanceAfter, '60000.00');
  assert.equal(pay1.entry.cashTransactionId, pay1.ledger.id);
  assert.equal(pay1.ledger.classification, LedgerClassification.RUNNING_DEBT_PAYMENT);
  assert.equal(pay1.ledger.referenceType, CashReferenceType.RUNNING_DEBT_ENTRY);
  assert.equal(state.wallets[0].currentBalance, '9980000.00');
  assert.equal(state.cashTransactions.length, 1);

  // 5. Tambah utang lagi Rp40.000 -> sisa utang menjadi Rp100.000
  const charge3 = await addRunningDebtChargeTx(tx, {
    accountId: created.id,
    transactionDate: new Date('2026-12-05'),
    description: 'Gas LPG + Sabun',
    amount: '40000.00',
    idempotencyKey: 'warung-chg-3',
  });
  assert.equal(charge3.account.currentBalance, '100000.00');
  assert.equal(charge3.account.totalCharged, '120000.00');
  assert.equal(charge3.account.totalPaid, '20000.00');
  assert.equal(charge3.account.status, RunningDebtStatus.ACTIVE);

  // 6–8. Reload data dari query database -> saldo tetap Rp100.000 & riwayat kronologis akurat
  const reloadedList = await listRunningDebtsData(tx as never, {
    includeArchived: false,
    month: '2026-12',
  });
  assert.equal(reloadedList.accounts.length, 1);
  assert.equal(reloadedList.accounts[0].currentBalance, '100000.00');
  assert.deepEqual(
    reloadedList.accounts[0].entries.map((e) => e.balanceAfter),
    ['50000.00', '80000.00', '60000.00', '100000.00']
  );

  // 9. Saldo dompet pembayar berkurang tepat Rp20.000 (10.000.000 -> 9.980.000)
  assert.equal(state.wallets[0].currentBalance, '9980000.00');

  // 10. Anti-duplikasi idempotencyKey menolak request ganda tanpa menambah baris kedua
  await assert.rejects(
    () =>
      addRunningDebtChargeTx(tx, {
        accountId: created.id,
        transactionDate: new Date('2026-12-05'),
        description: 'Gas LPG + Sabun (Duplikat)',
        amount: '40000.00',
        idempotencyKey: 'warung-chg-3',
      }),
    /duplikat/i
  );
  await assert.rejects(
    () =>
      addRunningDebtPaymentTx(tx, {
        accountId: created.id,
        transactionDate: new Date('2026-12-04'),
        amount: '20000.00',
        walletId: 1,
        idempotencyKey: 'warung-pay-1',
      }),
    /duplikat/i
  );
  assert.equal(state.entries.length, 4);
  assert.equal(state.cashTransactions.length, 1);
  assert.equal(state.wallets[0].currentBalance, '9980000.00');

  // Verifikasi ringkasan Dashboard 5 metrik
  assert.equal(reloadedList.summary.totalRunningDebt, '100000.00');
  assert.equal(reloadedList.summary.activeAccountCount, 1);
  assert.equal(reloadedList.summary.monthlyCharged, '120000.00');
  assert.equal(reloadedList.summary.monthlyPaid, '20000.00');
  assert.deepEqual(reloadedList.summary.largestAccount, {
    id: created.id,
    storeName: 'Warung Bu Siti',
    currentBalance: '100000.00',
  });
});

test('Validasi Pembayaran Utang Berjalan: tolak overpayment & tolak bila saldo tersedia dompet tidak cukup', async () => {
  const { tx } = createStatefulRunningDebtPrismaMock();
  const acc = await createRunningDebtAccountTx(tx, {
    storeName: 'Warung Pak Budi',
    initialBalance: '35000.00',
    startDate: new Date('2026-12-01'),
  });

  // 1. Tolak bayar melebihi sisa utang (40.000 > 35.000)
  await assert.rejects(
    () =>
      addRunningDebtPaymentTx(tx, {
        accountId: acc.id,
        transactionDate: new Date('2026-12-02'),
        amount: '40000.00',
        walletId: 1,
      }),
    /melebihi sisa utang/i
  );

  // 2. Kas Tunai punya saldo 50.000 tapi 30.000 dialokasikan ke tabungan -> tersedia 20.000 -> bayar 35.000 ditolak
  await assert.rejects(
    () =>
      addRunningDebtPaymentTx(tx, {
        accountId: acc.id,
        transactionDate: new Date('2026-12-02'),
        amount: '35000.00',
        walletId: 2,
      }),
    /Saldo tersedia Kas Tunai/i
  );
});

test('Reversal, Filter Tanggal, Edit Saldo Awal, Arsip & Pulihkan Utang Berjalan', async () => {
  const { tx, state } = createStatefulRunningDebtPrismaMock();

  const acc = await createRunningDebtAccountTx(tx, {
    storeName: 'Warung Mbak Yuni',
    initialBalance: '10000.00',
    startDate: new Date('2026-12-01'),
  });

  await addRunningDebtChargeTx(tx, {
    accountId: acc.id,
    transactionDate: new Date('2026-12-02'),
    description: 'Es teh & gorengan',
    amount: '25000.00',
  });
  const payRes = await addRunningDebtPaymentTx(tx, {
    accountId: acc.id,
    transactionDate: new Date('2026-12-05'),
    amount: '15000.00',
    walletId: 1,
  });
  assert.equal(payRes.account.currentBalance, '20000.00');
  assert.equal(state.wallets[0].currentBalance, '9985000.00');

  // Reversal pembayaran -> saldo warung kembali Rp35.000 & BCA Utama kembali Rp10.000.000 via reversal ledger
  const reversed = await reverseRunningDebtEntryTx(tx, {
    entryId: payRes.entry.id,
    reason: 'Salah pilih dompet pembayaran',
  });
  assert.equal(reversed.account.currentBalance, '35000.00');
  assert.equal(reversed.entry.status, RunningDebtEntryStatus.CANCELLED);
  assert.equal(state.wallets[0].currentBalance, '10000000.00');
  assert.equal(state.cashTransactions.length, 2);
  assert.equal(
    state.cashTransactions[1].classification,
    LedgerClassification.RUNNING_DEBT_PAYMENT_REVERSAL
  );

  // Filter tanggal riwayat
  const detailFiltered = await getRunningDebtDetailData(tx as never, acc.id, {
    startDate: new Date('2026-12-04'),
    endDate: new Date('2026-12-06'),
  });
  assert.equal(detailFiltered.account.entries.length, 1);

  // Edit saldo awal dari 10.000 menjadi 20.000 -> total hutang menyesuaikan otomatis menjadi 45.000
  const updated = await updateRunningDebtAccountTx(tx, {
    accountId: acc.id,
    initialBalance: '20000.00',
  });
  assert.equal(updated.currentBalance, '45000.00');
  assert.equal(updated.entries[0].balanceAfter, '45000.00');

  // Arsipkan akun yang sudah memiliki histori (soft delete)
  const archRes = await archiveOrDeleteRunningDebtAccountTx(tx, {
    accountId: acc.id,
    reason: 'Warung tutup sementara',
  });
  assert.equal(archRes.mode, 'ARCHIVE');

  const activeOnly = await listRunningDebtsData(tx as never, { includeArchived: false });
  assert.equal(activeOnly.accounts.length, 0);

  // Pulihkan dari arsip
  const restored = await restoreRunningDebtAccountTx(tx, { accountId: acc.id });
  assert.equal(restored.isDeleted, false);
  assert.equal(restored.status, RunningDebtStatus.ACTIVE);
  assert.equal(restored.currentBalance, '45000.00');

  // Akun tanpa transaksi (0 entries) dihapus permanen
  const emptyWarung = await createRunningDebtAccountTx(tx, {
    storeName: 'Warung Salah Input',
    initialBalance: '0.00',
    startDate: new Date('2026-12-01'),
  });
  const permRes = await archiveOrDeleteRunningDebtAccountTx(tx, {
    accountId: emptyWarung.id,
    reason: 'Duplikat nama warung',
  });
  assert.equal(permRes.mode, 'PERMANENT_DELETE');
});

test('Perhitungan Murni Utang Berjalan & Dashboard Summary: handle overdue, settled, dan urutan kronologis', () => {
  const summary = computeRunningDebtSummary({
    initialBalance: '10000.00',
    dueDate: new Date('2026-12-01'),
    referenceDate: new Date('2026-12-05'),
    entries: [
      {
        id: 2,
        entryType: RunningDebtEntryType.PAYMENT,
        status: RunningDebtEntryStatus.VALID,
        transactionDate: new Date('2026-12-03'),
        createdAt: new Date('2026-12-03T10:00:00Z'),
        amount: '25000.00',
      },
      {
        id: 1,
        entryType: RunningDebtEntryType.CHARGE,
        status: RunningDebtEntryStatus.VALID,
        transactionDate: new Date('2026-12-02'),
        createdAt: new Date('2026-12-02T08:00:00Z'),
        amount: '50000.00',
      },
    ],
  });

  assert.equal(summary.currentBalanceCents, 3500000n);
  assert.equal(summary.status, RunningDebtStatus.OVERDUE);
  assert.deepEqual(
    summary.entryBalances.map((e) => ({ id: e.id, balanceAfter: e.balanceAfter })),
    [
      { id: 1, balanceAfter: '60000.00' },
      { id: 2, balanceAfter: '35000.00' },
    ]
  );

  const dash = computeRunningDebtDashboardSummary(
    [
      {
        id: 1,
        storeName: 'Warung A',
        initialBalance: '0.00',
        currentBalance: '75000.00',
        status: RunningDebtStatus.ACTIVE,
        isDeleted: false,
        entries: [
          {
            entryType: RunningDebtEntryType.CHARGE,
            status: RunningDebtEntryStatus.VALID,
            transactionDate: new Date('2026-12-02'),
            amount: '100000.00',
          },
          {
            entryType: RunningDebtEntryType.PAYMENT,
            status: RunningDebtEntryStatus.VALID,
            transactionDate: new Date('2026-12-03'),
            amount: '25000.00',
          },
        ],
      },
      {
        id: 2,
        storeName: 'Warung B',
        initialBalance: '0.00',
        currentBalance: '150000.00',
        status: RunningDebtStatus.ACTIVE,
        isDeleted: false,
        entries: [],
      },
      {
        id: 3,
        storeName: 'Warung Arsip',
        initialBalance: '0.00',
        currentBalance: '999000.00',
        status: RunningDebtStatus.ARCHIVED,
        isDeleted: true,
        entries: [],
      },
    ],
    '2026-12'
  );

  assert.equal(dash.totalRunningDebt, '225000.00');
  assert.equal(dash.activeAccountCount, 2);
  assert.equal(dash.monthlyCharged, '100000.00');
  assert.equal(dash.monthlyPaid, '25000.00');
  assert.equal(dash.largestAccount?.storeName, 'Warung B');
});

test('HTTP API Running Debt & Integritas Skema Migrasi: validasi Zod (422), mock fallback tanpa DB (200/201), dan bebas ON DELETE CASCADE', async () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'prisma/migrations/20261203000000_add_running_debts/migration.sql'
  );
  assert.ok(fs.existsSync(migrationPath));
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');
  assert.ok(!migrationSql.includes('ON DELETE CASCADE'));
  assert.ok(migrationSql.includes('CREATE TABLE `running_debt_accounts`'));
  assert.ok(migrationSql.includes('CREATE TABLE `running_debt_entries`'));
  assert.ok(migrationSql.includes('CREATE TABLE `running_debt_audit_logs`'));
  assert.ok(migrationSql.includes('RUNNING_DEBT_PAYMENT'));

  await withExpressServer(async (baseUrl) => {
    const listRes = await fetch(`${baseUrl}/api/running-debts`);
    assert.equal(listRes.status, 200);

    const summaryRes = await fetch(`${baseUrl}/api/running-debts/summary`);
    assert.equal(summaryRes.status, 200);

    const badChargeRes = await fetch(`${baseUrl}/api/running-debts/1/charges`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transactionDate: '2026-12-01',
        description: 'Beras',
        amount: -5000,
      }),
    });
    assert.equal(badChargeRes.status, 422);

    const badPayRes = await fetch(`${baseUrl}/api/running-debts/1/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transactionDate: '2026-12-01',
        amount: 0,
        walletId: 1,
      }),
    });
    assert.equal(badPayRes.status, 422);

    const validCreateWithoutDb = await fetch(`${baseUrl}/api/running-debts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeName: 'Warung Bu Siti',
        initialBalance: 0,
        startDate: '2026-12-01',
      }),
    });
    assert.equal(validCreateWithoutDb.status, 201);
  });
});
