import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import {
  DebtType,
  SavingsGoalCategory,
  SavingsGoalPriority,
  SavingsGoalStatus,
  WalletType,
} from '@prisma/client';
import { createExpressApp } from '../server/app';
import {
  addDebtPaymentTx,
  archiveOrDeleteDebtTx,
  createDebtTx,
  listDebtsData,
  restoreDebtTx,
} from '../server/services/debt.service';
import {
  addSavingsContributionTx,
  archiveOrDeleteSavingsGoalTx,
  createSavingsGoalTx,
  listSavingsGoalsData,
  restoreSavingsGoalTx,
} from '../server/services/savings.service';

// Helper untuk membuat server HTTP sementara dari Express app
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

// In-memory stateful Prisma TransactionClient simulator untuk memverifikasi
// logika persistensi & reload query pada service layer Prisma tanpa mock UI.
function createStatefulPrismaMock() {
  let seq = 100;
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
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 2,
      name: 'GoPay',
      type: WalletType.EWALLET,
      initialBalance: '2500000.00',
      currentBalance: '2500000.00',
      description: 'E-wallet',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  const savingsGoals: Array<Record<string, unknown>> = [];
  const savingsAllocations: Array<Record<string, unknown>> = [];
  const savingsContributions: Array<Record<string, unknown>> = [];
  const savingsAuditLogs: Array<Record<string, unknown>> = [];
  const debts: Array<Record<string, unknown>> = [];
  const debtPayments: Array<Record<string, unknown>> = [];
  const debtAuditLogs: Array<Record<string, unknown>> = [];
  const cashTransactions: Array<Record<string, unknown>> = [];

  const hydrateGoal = (g: Record<string, unknown>) => ({
    ...g,
    allocations: savingsAllocations.filter((a) => a.goalId === g.id),
    contributions: savingsContributions.filter((c) => c.goalId === g.id),
    auditLogs: savingsAuditLogs.filter((l) => l.goalId === g.id),
    purchasedExpense: null,
    _count: {
      contributions: savingsContributions.filter((c) => c.goalId === g.id).length,
    },
  });

  const hydrateDebt = (d: Record<string, unknown>) => ({
    ...d,
    payments: debtPayments.filter((p) => p.debtId === d.id),
    auditLogs: debtAuditLogs.filter((l) => l.debtId === d.id),
  });

  const tx = {
    wallet: {
      findUnique: async ({ where }: { where: { id: number } }) =>
        wallets.find((w) => w.id === where.id) ?? null,
      findMany: async ({ where }: { where?: { id?: { in?: number[] } } } = {}) => {
        if (where?.id?.in) {
          return wallets.filter((w) => where.id!.in!.includes(w.id));
        }
        return [...wallets];
      },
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
    savingsGoal: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextId(),
          purchasedExpenseId: null,
          previousStatus: null,
          isDeleted: false,
          deletedAt: null,
          deleteReason: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        savingsGoals.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: { id: number } }) => {
        const g = savingsGoals.find((item) => item.id === where.id);
        return g ? hydrateGoal(g) : null;
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const list = savingsGoals.filter((g) => {
          if (where && where.isDeleted === false && g.isDeleted) return false;
          if (
            where &&
            typeof where.status === 'object' &&
            where.status !== null &&
            'not' in where.status &&
            g.status === (where.status as { not: unknown }).not
          ) {
            return false;
          }
          return true;
        });
        return list.map(hydrateGoal);
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: Record<string, unknown>;
      }) => {
        const g = savingsGoals.find((item) => item.id === where.id);
        if (!g) throw new Error('Goal not found');
        Object.assign(g, data, { updatedAt: new Date() });
        return g;
      },
      delete: async ({ where }: { where: { id: number } }) => {
        const idx = savingsGoals.findIndex((item) => item.id === where.id);
        if (idx === -1) throw new Error('Goal not found');
        const [removed] = savingsGoals.splice(idx, 1);
        return removed;
      },
    },
    savingsGoalAllocation: {
      findUnique: async ({
        where,
      }: {
        where: { goalId_walletId: { goalId: number; walletId: number } };
      }) =>
        savingsAllocations.find(
          (a) =>
            a.goalId === where.goalId_walletId.goalId &&
            a.walletId === where.goalId_walletId.walletId
        ) ?? null,
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        savingsAllocations.filter((a) => {
          if (where?.walletId !== undefined && a.walletId !== where.walletId) return false;
          if (
            where?.goalId &&
            typeof where.goalId === 'object' &&
            'not' in where.goalId &&
            a.goalId === (where.goalId as { not: number }).not
          ) {
            return false;
          }
          if (where?.allocatedAmount && typeof where.allocatedAmount === 'object') {
            if (Number(a.allocatedAmount) <= 0) return false;
          }
          if (where?.goal) {
            const g = savingsGoals.find((item) => item.id === a.goalId);
            if (!g || g.isDeleted) return false;
            const statusIn = (where.goal as { status?: { in?: unknown[] } }).status?.in;
            if (statusIn && !statusIn.includes(g.status)) return false;
          }
          return true;
        }),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), createdAt: new Date(), updatedAt: new Date(), ...data };
        savingsAllocations.push(row);
        return row;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: Record<string, unknown>;
      }) => {
        const row = savingsAllocations.find((a) => a.id === where.id);
        if (!row) throw new Error('Allocation not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { goalId: number };
        data: Record<string, unknown>;
      }) => {
        let count = 0;
        for (const a of savingsAllocations) {
          if (a.goalId === where.goalId) {
            Object.assign(a, data, { updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { goalId_walletId: { goalId: number; walletId: number } };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const existing = savingsAllocations.find(
          (a) =>
            a.goalId === where.goalId_walletId.goalId &&
            a.walletId === where.goalId_walletId.walletId
        );
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const row = { id: nextId(), createdAt: new Date(), updatedAt: new Date(), ...create };
        savingsAllocations.push(row);
        return row;
      },
      deleteMany: async ({ where }: { where: { goalId: number } }) => {
        for (let i = savingsAllocations.length - 1; i >= 0; i -= 1) {
          if (savingsAllocations[i].goalId === where.goalId) {
            savingsAllocations.splice(i, 1);
          }
        }
        return { count: 1 };
      },
    },
    savingsContribution: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextId(),
          cancelledAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        savingsContributions.push(row);
        return row;
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        savingsContributions.filter((c) => {
          if (where?.goalId !== undefined && c.goalId !== where.goalId) return false;
          if (where?.status !== undefined && c.status !== where.status) return false;
          return true;
        }),
    },
    savingsAuditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), createdAt: new Date(), ...data };
        savingsAuditLogs.push(row);
        return row;
      },
    },
    debt: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextId(),
          deletedAt: null,
          deleteReason: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        debts.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: { id: number } }) => {
        const d = debts.find((item) => item.id === where.id);
        return d ? hydrateDebt(d) : null;
      },
      findUniqueOrThrow: async ({ where }: { where: { id: number } }) => {
        const d = debts.find((item) => item.id === where.id);
        if (!d) throw new Error('Debt not found');
        return hydrateDebt(d);
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        debts
          .filter((d) => {
            if (where?.type && d.type !== where.type) return false;
            if (where?.isDeleted === false && d.isDeleted) return false;
            return true;
          })
          .map(hydrateDebt),
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: Record<string, unknown>;
      }) => {
        const d = debts.find((item) => item.id === where.id);
        if (!d) throw new Error('Debt not found');
        Object.assign(d, data, { updatedAt: new Date() });
        return d;
      },
      delete: async ({ where }: { where: { id: number } }) => {
        const idx = debts.findIndex((item) => item.id === where.id);
        if (idx === -1) throw new Error('Debt not found');
        const [removed] = debts.splice(idx, 1);
        return removed;
      },
    },
    debtPayment: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextId(),
          cancelledAt: null,
          cancelReason: null,
          createdAt: new Date(),
          ...data,
        };
        debtPayments.push(row);
        return row;
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        debtPayments.filter((p) => {
          if (where?.debtId !== undefined && p.debtId !== where.debtId) return false;
          if (where?.status !== undefined && p.status !== where.status) return false;
          return true;
        }),
    },
    debtAuditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), createdAt: new Date(), ...data };
        debtAuditLogs.push(row);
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
      count: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        cashTransactions.filter((ct) => {
          if (where?.referenceType && ct.referenceType !== where.referenceType) return false;
          if (typeof where?.referenceId === 'number' && ct.referenceId !== where.referenceId) {
            return false;
          }
          if (
            where?.referenceId &&
            typeof where.referenceId === 'object' &&
            'in' in where.referenceId &&
            !(where.referenceId as { in: number[] }).in.includes(Number(ct.referenceId))
          ) {
            return false;
          }
          return true;
        }).length,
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
    tx: tx as unknown as Parameters<typeof archiveOrDeleteSavingsGoalTx>[0],
    state: {
      wallets,
      savingsGoals,
      savingsAllocations,
      savingsContributions,
      savingsAuditLogs,
      debts,
      debtPayments,
      debtAuditLogs,
      cashTransactions,
    },
  };
}

test('HTTP API: tanpa DATABASE_URL mengembalikan 503 DATABASE_UNAVAILABLE (bukan mock fallback) & memvalidasi ID/alasan (422)', async () => {
  await withExpressServer(async (baseUrl) => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as {
      data: { database: { configured: boolean } };
    };
    assert.equal(healthJson.data.database.configured, false);

    // Endpoint data MySQL wajib menolak dengan 503 eksplisit
    for (const ep of ['/api/wallets', '/api/savings-goals', '/api/debts', '/api/receivables']) {
      const res = await fetch(`${baseUrl}${ep}`);
      assert.equal(res.status, 503, `${ep} harus 503 saat DATABASE_URL belum dikonfigurasi`);
      const body = (await res.json()) as {
        success: boolean;
        error: { code: string };
      };
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'DATABASE_UNAVAILABLE');
    }

    // Validasi parameter ID non-numerik -> 422
    const badIdRes = await fetch(`${baseUrl}/api/savings-goals/not-a-number`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Salah input' }),
    });
    assert.equal(badIdRes.status, 422);

    // Validasi alasan hapus < 3 karakter -> 422
    const shortReasonSavings = await fetch(`${baseUrl}/api/savings-goals/1`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'ab' }),
    });
    assert.equal(shortReasonSavings.status, 422);

    const shortReasonDebt = await fetch(`${baseUrl}/api/debts/1`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'ok' }),
    });
    assert.equal(shortReasonDebt.status, 422);

    // Payload valid tetap masuk ke requirePrisma() dan mengembalikan 503 jujur
    const validSavingsDelete = await fetch(`${baseUrl}/api/savings-goals/1`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Salah buat target' }),
    });
    assert.equal(validSavingsDelete.status, 503);

    const validReceivableDelete = await fetch(`${baseUrl}/api/receivables/1`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Catatan dobel' }),
    });
    assert.equal(validReceivableDelete.status, 503);
  });
});

test('Persistensi Target Tabungan (0 setoran): create -> reload -> hapus permanen -> reload tetap hilang', async () => {
  const { tx, state } = createStatefulPrismaMock();

  const created = await createSavingsGoalTx(tx, {
    name: 'Monitor 4K',
    category: SavingsGoalCategory.ELEKTRONIK,
    description: 'Monitor kerja',
    targetAmount: 4500000,
    startDate: new Date('2026-12-01'),
    targetDate: new Date('2027-02-01'),
    priority: SavingsGoalPriority.MEDIUM,
    status: SavingsGoalStatus.ACTIVE,
    linkedWalletIds: [1],
  });

  // Simulasi reload daftar target
  const beforeDelete = await listSavingsGoalsData(tx as never, { includeArchived: true });
  assert.equal(beforeDelete.length, 1);
  assert.equal(beforeDelete[0].id, created.id);

  // Hapus permanen karena 0 setoran & tanpa transaksi pembelian
  const delRes = await archiveOrDeleteSavingsGoalTx(tx, {
    goalId: created.id,
    reason: 'Salah buat target',
  });
  assert.equal(delRes.mode, 'PERMANENT_DELETE');

  // Simulasi reload halaman / aplikasi setelah delete
  const afterDeleteActive = await listSavingsGoalsData(tx as never, { includeArchived: false });
  const afterDeleteAll = await listSavingsGoalsData(tx as never, { includeArchived: true });
  assert.equal(afterDeleteActive.length, 0);
  assert.equal(afterDeleteAll.length, 0);
  assert.equal(state.savingsAllocations.length, 0);
});

test('Persistensi Target Tabungan (dengan setoran): soft delete -> alokasi dilepas -> reload aktif kosong, arsip tetap ada -> restore', async () => {
  const { tx } = createStatefulPrismaMock();

  const goal = await createSavingsGoalTx(tx, {
    name: 'Kamera Mirrorless',
    category: SavingsGoalCategory.PERALATAN_KERJA,
    description: 'Untuk konten live',
    targetAmount: 8000000,
    startDate: new Date('2026-12-01'),
    targetDate: new Date('2027-04-01'),
    priority: SavingsGoalPriority.HIGH,
    status: SavingsGoalStatus.ACTIVE,
    linkedWalletIds: [1],
  });

  await addSavingsContributionTx(tx, {
    goalId: goal.id,
    walletId: 1,
    amount: 1500000,
    contributionDate: new Date('2026-12-02'),
    note: 'Setoran awal',
  });

  const delRes = await archiveOrDeleteSavingsGoalTx(tx, {
    goalId: goal.id,
    reason: 'Ditunda karena prioritas lain',
  });
  assert.equal(delRes.mode, 'ARCHIVE');

  // Reload daftar aktif -> tidak muncul lagi
  const activeAfterArchive = await listSavingsGoalsData(tx as never, { includeArchived: false });
  assert.equal(activeAfterArchive.length, 0);

  // Reload termasuk arsip -> muncul di arsip dengan alokasi dilepas (0) & riwayat setoran tetap utuh
  const allAfterArchive = await listSavingsGoalsData(tx as never, { includeArchived: true });
  assert.equal(allAfterArchive.length, 1);
  assert.equal(allAfterArchive[0].isDeleted, true);
  assert.equal(allAfterArchive[0].status, SavingsGoalStatus.ARCHIVED);
  assert.equal(allAfterArchive[0].deleteReason, 'Ditunda karena prioritas lain');
  assert.equal(allAfterArchive[0].contributions.length, 1);
  assert.equal(allAfterArchive[0].allocations[0].allocatedAmount, '0.00');

  // Restore dari arsip -> alokasi 1.500.000 dipulihkan kembali
  const restored = await restoreSavingsGoalTx(tx, { goalId: goal.id });
  assert.equal(restored.isDeleted, false);
  assert.equal(restored.status, SavingsGoalStatus.ACTIVE);

  const activeAfterRestore = await listSavingsGoalsData(tx as never, { includeArchived: false });
  assert.equal(activeAfterRestore.length, 1);
  assert.equal(activeAfterRestore[0].allocations[0].allocatedAmount, '1500000.00');
});

test('Persistensi Utang & Piutang: 0 pembayaran hapus permanen & dengan cicilan soft delete jaga cash_transactions', async () => {
  const { tx, state } = createStatefulPrismaMock();

  // 1. Piutang 0 pembayaran -> hapus permanen -> reload tetap hilang
  const emptyReceivable = await createDebtTx(tx, {
    type: DebtType.RECEIVABLE,
    partyName: 'Andi Salah Input',
    initialAmount: 500000,
    loanDate: new Date('2026-12-01'),
    dueDate: new Date('2026-12-30'),
  });

  const permDel = await archiveOrDeleteDebtTx(tx, {
    debtId: emptyReceivable.id,
    reason: 'Salah input piutang',
    expectedType: DebtType.RECEIVABLE,
  });
  assert.equal(permDel.mode, 'PERMANENT_DELETE');

  const receivablesAfterReload = await listDebtsData(tx as never, {
    type: DebtType.RECEIVABLE,
    includeArchived: true,
  });
  assert.equal(receivablesAfterReload.debts.length, 0);

  // 2. Utang dengan cicilan -> endpoint Piutang menolak (type guard), endpoint Utang soft delete
  const debtWithPayment = await createDebtTx(tx, {
    type: DebtType.DEBT,
    partyName: 'Budi Supplier',
    initialAmount: 1000000,
    loanDate: new Date('2026-12-01'),
    dueDate: new Date('2026-12-30'),
  });

  await addDebtPaymentTx(tx, {
    debtId: debtWithPayment.id,
    paymentDate: new Date('2026-12-02'),
    amount: 400000,
    walletId: 1,
    notes: 'Cicilan pertama',
    expectedType: DebtType.DEBT,
  });

  assert.equal(state.wallets[0].currentBalance, '9600000.00');
  assert.equal(state.cashTransactions.length, 1);

  // Guard jenis DEBT vs RECEIVABLE
  await assert.rejects(
    () =>
      archiveOrDeleteDebtTx(tx, {
        debtId: debtWithPayment.id,
        reason: 'Uji guard tipe',
        expectedType: DebtType.RECEIVABLE,
      }),
    /tidak ditemukan/i
  );

  // Archive utang yang memiliki cicilan
  const archivedRes = await archiveOrDeleteDebtTx(tx, {
    debtId: debtWithPayment.id,
    reason: 'Diarsipkan untuk audit akhir tahun',
    expectedType: DebtType.DEBT,
  });
  assert.equal(archivedRes.mode, 'ARCHIVE');

  // Reload aktif -> tidak muncul
  const activeDebts = await listDebtsData(tx as never, {
    type: DebtType.DEBT,
    includeArchived: false,
  });
  assert.equal(activeDebts.debts.length, 0);

  // Reload semua -> ada di arsip, cicilan & cash_transactions & saldo dompet tetap utuh
  const allDebts = await listDebtsData(tx as never, {
    type: DebtType.DEBT,
    includeArchived: true,
  });
  assert.equal(allDebts.debts.length, 1);
  assert.equal(allDebts.debts[0].isDeleted, true);
  assert.equal(allDebts.debts[0].deleteReason, 'Diarsipkan untuk audit akhir tahun');
  assert.equal(allDebts.debts[0].payments.length, 1);
  assert.equal(allDebts.cashTransactions.length, 1);
  assert.equal(state.wallets[0].currentBalance, '9600000.00');

  // Restore kembali -> muncul lagi di daftar aktif dengan sisa 600.000
  const restored = await restoreDebtTx(tx, {
    debtId: debtWithPayment.id,
    expectedType: DebtType.DEBT,
  });
  assert.equal(restored.isDeleted, false);
  assert.equal(restored.remainingAmount, '600000.00');
});
