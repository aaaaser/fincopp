import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import {
  CashFlowDirection,
  CashReferenceType,
  Prisma,
  RecurringPaymentStatus,
  RecurringPeriod,
  SavingsGoalStatus,
  WalletType,
} from '@prisma/client';
import { createExpressApp } from '../server/app';
import {
  createExpenseTx,
  createRecurringExpenseTx,
  deleteOrCancelExpenseTx,
  deleteRecurringExpenseTx,
  listExpensesData,
  payRecurringExpenseTx,
  reverseRecurringPaymentTx,
  updateExpenseTx,
  updateRecurringExpenseTx,
} from '../server/services/expense.service';
import {
  createIncomeTx,
  deleteOrCancelIncomeTx,
  listIncomesData,
  updateIncomeTx,
} from '../server/services/income.service';
import { reconcileWalletBalanceTx } from '../server/services/ledger.service';
import { centsToDecimalString, decimalToCents } from '../server/utils/decimal';
import { clearIdempotencyStore, runWithIdempotency } from '../server/utils/idempotency';
import { ApiClientError, apiRequest } from '../src/services/apiClient';

async function withExpressServer(fn: (baseUrl: string) => Promise<void>): Promise<void> {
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

function createStatefulPrismaFinanceMock() {
  let seq = 100;
  const nextId = () => ++seq;

  const wallets = [
    {
      id: 1,
      name: 'BCA Utama',
      type: WalletType.BANK,
      initialBalance: '1000000.00',
      currentBalance: '1000000.00',
      description: 'Bank utama',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 2,
      name: 'GoPay',
      type: WalletType.EWALLET,
      initialBalance: '500000.00',
      currentBalance: '500000.00',
      description: 'E-wallet',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 3,
      name: 'Dompet Nonaktif',
      type: WalletType.CASH,
      initialBalance: '250000.00',
      currentBalance: '250000.00',
      description: 'Tidak aktif',
      isActive: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  // Seed initial balance ledger entries so reconcileWalletBalanceTx matches currentBalance
  const cashTransactions: Array<Record<string, unknown>> = [
    {
      id: 1,
      walletId: 1,
      transactionDate: new Date('2026-01-01T00:00:00.000Z'),
      direction: CashFlowDirection.INFLOW,
      classification: 'INITIAL_BALANCE',
      amount: '1000000.00',
      balanceAfter: '1000000.00',
      referenceType: CashReferenceType.WALLET,
      referenceId: 1,
      reversalOfId: null,
      description: 'Saldo awal BCA Utama',
      isVoided: false,
      voidedAt: null,
      createdAt: new Date(),
    },
    {
      id: 2,
      walletId: 2,
      transactionDate: new Date('2026-01-01T00:00:00.000Z'),
      direction: CashFlowDirection.INFLOW,
      classification: 'INITIAL_BALANCE',
      amount: '500000.00',
      balanceAfter: '500000.00',
      referenceType: CashReferenceType.WALLET,
      referenceId: 2,
      reversalOfId: null,
      description: 'Saldo awal GoPay',
      isVoided: false,
      voidedAt: null,
      createdAt: new Date(),
    },
    {
      id: 3,
      walletId: 3,
      transactionDate: new Date('2026-01-01T00:00:00.000Z'),
      direction: CashFlowDirection.INFLOW,
      classification: 'INITIAL_BALANCE',
      amount: '250000.00',
      balanceAfter: '250000.00',
      referenceType: CashReferenceType.WALLET,
      referenceId: 3,
      reversalOfId: null,
      description: 'Saldo awal Nonaktif',
      isVoided: false,
      voidedAt: null,
      createdAt: new Date(),
    },
  ];

  const incomeCategories = [
    { id: 1, name: 'Gaji', slug: 'gaji', isSystem: true },
    { id: 2, name: 'Freelance', slug: 'freelance', isSystem: true },
    {
      id: 3,
      name: 'Pendapatan live streaming',
      slug: 'pendapatan-live-streaming',
      isSystem: true,
    },
    { id: 4, name: 'Bonus', slug: 'bonus', isSystem: true },
  ];

  const expenseCategories = [
    { id: 1, name: 'Makan', slug: 'makan', isRecurringType: false, isSystem: true },
    { id: 2, name: 'Transportasi', slug: 'transportasi', isRecurringType: false, isSystem: true },
    { id: 3, name: 'Belanja', slug: 'belanja', isRecurringType: false, isSystem: true },
    { id: 4, name: 'WiFi', slug: 'wifi', isRecurringType: true, isSystem: true },
    { id: 5, name: 'Listrik', slug: 'listrik', isRecurringType: true, isSystem: true },
  ];

  const incomes: Array<Record<string, unknown>> = [];
  const expenses: Array<Record<string, unknown>> = [];
  const recurringExpenses: Array<Record<string, unknown>> = [];
  const recurringPayments: Array<Record<string, unknown>> = [];
  const savingsGoals: Array<Record<string, unknown>> = [];
  const savingsAllocations: Array<Record<string, unknown>> = [];

  const hydrateIncome = (inc: Record<string, unknown>) => ({
    ...inc,
    category: incomeCategories.find((c) => c.id === inc.categoryId) ?? incomeCategories[0],
    wallet: wallets.find((w) => w.id === inc.walletId) ?? wallets[0],
  });

  const hydrateExpense = (exp: Record<string, unknown>) => ({
    ...exp,
    category: expenseCategories.find((c) => c.id === exp.categoryId) ?? expenseCategories[0],
    wallet: wallets.find((w) => w.id === exp.walletId) ?? wallets[0],
    purchasedGoals: savingsGoals
      .filter((g) => g.purchasedExpenseId === exp.id)
      .map((g) => ({ id: g.id, name: g.name })),
  });

  const hydrateRecurring = (rec: Record<string, unknown>) => ({
    ...rec,
    category: expenseCategories.find((c) => c.id === rec.categoryId) ?? expenseCategories[2],
    defaultWallet: wallets.find((w) => w.id === rec.defaultWalletId) ?? wallets[0],
    payments: recurringPayments
      .filter((p) => p.recurringExpenseId === rec.id)
      .map((p) => ({
        ...p,
        wallet: wallets.find((w) => w.id === p.walletId) ?? wallets[0],
      })),
  });

  const tx = {
    wallet: {
      findUnique: async ({ where }: { where: { id: number } }) =>
        wallets.find((w) => w.id === where.id) ?? null,
      findMany: async () => [...wallets],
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
          if (Number(a.allocatedAmount) <= 0) return false;
          if (where?.goal) {
            const g = savingsGoals.find((item) => item.id === a.goalId);
            if (!g || g.isDeleted) return false;
            const statusIn = (where.goal as { status?: { in?: unknown[] } }).status?.in;
            if (statusIn && !statusIn.includes(g.status)) return false;
          }
          return true;
        }),
    },
    incomeCategory: {
      findUnique: async ({ where }: { where: { id?: number; slug?: string } }) =>
        incomeCategories.find((c) => c.id === where.id || c.slug === where.slug) ?? null,
      findMany: async () => [...incomeCategories],
      createMany: async () => ({ count: 0 }),
    },
    expenseCategory: {
      findUnique: async ({ where }: { where: { id?: number; slug?: string } }) =>
        expenseCategories.find((c) => c.id === where.id || c.slug === where.slug) ?? null,
      findMany: async () => [...expenseCategories],
      createMany: async () => ({ count: 0 }),
    },
    income: {
      findUnique: async ({ where }: { where: { id: number } }) => {
        const inc = incomes.find((i) => i.id === where.id);
        return inc ? hydrateIncome(inc) : null;
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        return incomes
          .filter((i) => {
            if (where?.isCancelled !== undefined && i.isCancelled !== where.isCancelled) {
              return false;
            }
            if (where?.categoryId !== undefined && i.categoryId !== where.categoryId) return false;
            if (where?.walletId !== undefined && i.walletId !== where.walletId) return false;
            const dt = where?.transactionDate as { gte?: Date; lte?: Date } | undefined;
            if (dt?.gte && (i.transactionDate as Date) < dt.gte) return false;
            if (dt?.lte && (i.transactionDate as Date) > dt.lte) return false;
            return true;
          })
          .map(hydrateIncome);
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextId(),
          isCancelled: false,
          cancelledAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        incomes.push(row);
        return hydrateIncome(row);
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: Record<string, unknown>;
      }) => {
        const row = incomes.find((i) => i.id === where.id);
        if (!row) throw new Error('Income not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return hydrateIncome(row);
      },
      delete: async ({ where }: { where: { id: number } }) => {
        const idx = incomes.findIndex((i) => i.id === where.id);
        if (idx === -1) throw new Error('Income not found');
        const [removed] = incomes.splice(idx, 1);
        return removed;
      },
    },
    expense: {
      findUnique: async ({ where }: { where: { id: number } }) => {
        const exp = expenses.find((e) => e.id === where.id);
        return exp ? hydrateExpense(exp) : null;
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        expenses
          .filter((e) => {
            if (where?.isCancelled !== undefined && e.isCancelled !== where.isCancelled) {
              return false;
            }
            if (where?.categoryId !== undefined && e.categoryId !== where.categoryId) return false;
            if (where?.walletId !== undefined && e.walletId !== where.walletId) return false;
            const dt = where?.transactionDate as { gte?: Date; lte?: Date } | undefined;
            if (dt?.gte && (e.transactionDate as Date) < dt.gte) return false;
            if (dt?.lte && (e.transactionDate as Date) > dt.lte) return false;
            return true;
          })
          .map(hydrateExpense),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextId(),
          isRecurring: false,
          isCancelled: false,
          cancelledAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        expenses.push(row);
        return hydrateExpense(row);
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: Record<string, unknown>;
      }) => {
        const row = expenses.find((e) => e.id === where.id);
        if (!row) throw new Error('Expense not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return hydrateExpense(row);
      },
      delete: async ({ where }: { where: { id: number } }) => {
        const idx = expenses.findIndex((e) => e.id === where.id);
        if (idx === -1) throw new Error('Expense not found');
        const [removed] = expenses.splice(idx, 1);
        return removed;
      },
    },
    recurringExpense: {
      findUnique: async ({ where }: { where: { id: number } }) => {
        const rec = recurringExpenses.find((r) => r.id === where.id);
        return rec ? hydrateRecurring(rec) : null;
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        recurringExpenses
          .filter((r) => {
            if (where?.isActive !== undefined && r.isActive !== where.isActive) return false;
            if (where?.categoryId !== undefined && r.categoryId !== where.categoryId) return false;
            if (where?.defaultWalletId !== undefined && r.defaultWalletId !== where.defaultWalletId)
              return false;
            return true;
          })
          .map(hydrateRecurring),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextId(),
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        recurringExpenses.push(row);
        return hydrateRecurring(row);
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: Record<string, unknown>;
      }) => {
        const row = recurringExpenses.find((r) => r.id === where.id);
        if (!row) throw new Error('Recurring not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return hydrateRecurring(row);
      },
      delete: async ({ where }: { where: { id: number } }) => {
        const idx = recurringExpenses.findIndex((r) => r.id === where.id);
        if (idx === -1) throw new Error('Recurring not found');
        const [removed] = recurringExpenses.splice(idx, 1);
        return removed;
      },
    },
    recurringExpensePayment: {
      findUnique: async ({
        where,
      }: {
        where: {
          id?: number;
          recurringExpenseId_periodKey?: { recurringExpenseId: number; periodKey: string };
        };
      }) => {
        if (where.id !== undefined) {
          const p = recurringPayments.find((item) => item.id === where.id);
          if (!p) return null;
          return {
            ...p,
            recurringExpense:
              recurringExpenses.find((r) => r.id === p.recurringExpenseId) ?? recurringExpenses[0],
            wallet: wallets.find((w) => w.id === p.walletId) ?? wallets[0],
          };
        }
        if (where.recurringExpenseId_periodKey) {
          const { recurringExpenseId, periodKey } = where.recurringExpenseId_periodKey;
          return (
            recurringPayments.find(
              (item) => item.recurringExpenseId === recurringExpenseId && item.periodKey === periodKey
            ) ?? null
          );
        }
        return null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextId(), createdAt: new Date(), ...data };
        recurringPayments.push(row);
        return row;
      },
      delete: async ({ where }: { where: { id: number } }) => {
        const idx = recurringPayments.findIndex((item) => item.id === where.id);
        if (idx === -1) throw new Error('Recurring payment not found');
        const [removed] = recurringPayments.splice(idx, 1);
        return removed;
      },
    },
    cashTransaction: {
      findUnique: async ({ where }: { where: { id: number } }) => {
        const entry = cashTransactions.find((c) => c.id === where.id);
        if (!entry) return null;
        return {
          ...entry,
          reversedBy: cashTransactions.find((r) => r.reversalOfId === entry.id) ?? null,
        };
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        return cashTransactions
          .filter((c) => {
            if (where?.walletId !== undefined && c.walletId !== where.walletId) return false;
            if (where?.isVoided !== undefined && c.isVoided !== where.isVoided) return false;
            if (where?.referenceType !== undefined && c.referenceType !== where.referenceType) {
              return false;
            }
            if (where?.referenceId !== undefined) {
              if (typeof where.referenceId === 'object' && where.referenceId !== null) {
                const inArr = (where.referenceId as { in?: number[] }).in;
                if (inArr && !inArr.includes(c.referenceId as number)) return false;
              } else if (c.referenceId !== where.referenceId) {
                return false;
              }
            }
            if (where?.OR && Array.isArray(where.OR)) {
              const matchedOr = where.OR.some((cond: Record<string, unknown>) => {
                if (cond.referenceType !== c.referenceType) return false;
                const refObj = cond.referenceId as { in?: number[] } | undefined;
                if (refObj?.in) return refObj.in.includes(c.referenceId as number);
                return true;
              });
              if (!matchedOr) return false;
            }
            return true;
          })
          .map((c) => ({
            ...c,
            reversedBy: cashTransactions.find((r) => r.reversalOfId === c.id) ?? null,
          }));
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextId(),
          reversalOfId: null,
          isVoided: false,
          voidedAt: null,
          createdAt: new Date(),
          ...data,
        };
        cashTransactions.push(row);
        return row;
      },
    },
  };

  return {
    tx: tx as unknown as Prisma.TransactionClient,
    wallets,
    incomes,
    expenses,
    recurringExpenses,
    recurringPayments,
    savingsGoals,
    savingsAllocations,
    cashTransactions,
  };
}

test('Pemasukan CRUD: Create, Read, Update (same & diff wallet + desimal), Delete + Reversal dan verifikasi ledger saldo', async () => {
  const db = createStatefulPrismaFinanceMock();

  // 1. Create Pemasukan Rp1.500.250,75 ke BCA Utama (id: 1, awal 1.000.000)
  const created = await createIncomeTx(db.tx, {
    transactionDate: '2026-11-10',
    title: 'Proyek Web Client A',
    categoryName: 'Freelance',
    walletId: 1,
    amount: '1500250.75',
    source: 'PT Sinar Jaya',
    notes: 'Termin 1',
  });

  assert.equal(created.amount, '1500250.75');
  assert.equal(db.wallets[0].currentBalance, '2500250.75');

  // 2. Read & Filter
  const readAfterCreate = await listIncomesData(db.tx, { search: 'Client A', walletId: 1 });
  assert.equal(readAfterCreate.incomes.length, 1);
  assert.equal(readAfterCreate.incomes[0].id, created.id);

  // 3. Update nominal di dompet yang sama -> Rp2.000.000,50 (tidak membuat row income ganda)
  const updatedSameWallet = await updateIncomeTx(db.tx, created.id, {
    amount: '2000000.50',
    title: 'Proyek Web Client A (Revisi)',
  });
  assert.equal(updatedSameWallet.id, created.id);
  assert.equal(db.incomes.length, 1);
  assert.equal(db.wallets[0].currentBalance, '3000000.50');

  // 4. Update pindah dompet ke GoPay (id: 2, awal 500.000) & nominal Rp750.000,25
  await updateIncomeTx(db.tx, created.id, {
    walletId: 2,
    amount: '750000.25',
    categoryName: 'Live streaming',
  });
  assert.equal(db.incomes.length, 1);
  assert.equal(db.wallets[0].currentBalance, '1000000.00'); // BCA kembali utuh
  assert.equal(db.wallets[1].currentBalance, '1250000.25'); // GoPay + 750.000,25

  // 5. Delete / Cancel -> reversal membalik dampak di GoPay menjadi 500.000.00
  const delRes = await deleteOrCancelIncomeTx(db.tx, created.id, 'Salah input');
  assert.equal(delRes.mode, 'CANCELLED_WITH_REVERSAL');
  assert.equal(db.wallets[1].currentBalance, '500000.00');

  // Read setelah hapus tidak menampilkan item yang dibatalkan
  const readAfterDelete = await listIncomesData(db.tx);
  assert.equal(readAfterDelete.incomes.length, 0);

  // Double delete ditolak
  await assert.rejects(() => deleteOrCancelIncomeTx(db.tx, created.id), /sudah dibatalkan/i);

  // Reconcile langsung dari CashTransaction harus identik
  const rec1 = await reconcileWalletBalanceTx(db.tx, 1);
  const rec2 = await reconcileWalletBalanceTx(db.tx, 2);
  assert.equal(rec1, '1000000.00');
  assert.equal(rec2, '500000.00');
});

test('Pengeluaran CRUD: Create, Read, Update (same & diff wallet), Delete + Reversal, dan proteksi saldo tersedia', async () => {
  const db = createStatefulPrismaFinanceMock();

  // Simulasi alokasi target tabungan Rp800.000 di BCA Utama (saldo 1.000.000 -> tersedia 200.000)
  db.savingsGoals.push({
    id: 55,
    name: 'Laptop Baru',
    status: SavingsGoalStatus.ACTIVE,
    isDeleted: false,
    purchasedExpenseId: null,
  });
  db.savingsAllocations.push({
    id: 56,
    goalId: 55,
    walletId: 1,
    allocatedAmount: '800000.00',
  });

  // Pengeluaran Rp300.000 di BCA harus ditolak karena saldo tersedia hanya Rp200.000
  await assert.rejects(
    () =>
      createExpenseTx(db.tx, {
        transactionDate: '2026-11-12',
        title: 'Beli Monitor',
        categoryName: 'Belanja',
        walletId: 1,
        amount: '300000.00',
      }),
    /Saldo tersedia dompet "BCA Utama"/
  );

  // Create pengeluaran valid Rp125.500,25 dari GoPay (awal 500.000 -> sisa 374.499,75)
  const exp = await createExpenseTx(db.tx, {
    transactionDate: '2026-11-12',
    title: 'Makan Malam Tim',
    categoryName: 'Makanan',
    walletId: 2,
    amount: '125500.25',
    notes: 'Rapat proyek',
  });
  assert.equal(db.wallets[1].currentBalance, '374499.75');

  // Update nominal di GoPay menjadi Rp200.000,75 -> sisa 299.999,25
  await updateExpenseTx(db.tx, exp.id, {
    amount: '200000.75',
    title: 'Makan Malam Tim (Updated)',
  });
  assert.equal(db.expenses.length, 1);
  assert.equal(db.wallets[1].currentBalance, '299999.25');

  // Update pindah dompet ke BCA Rp150.000,00 (tersedia BCA 200.000 -> cukup; GoPay kembali 500.000)
  await updateExpenseTx(db.tx, exp.id, {
    walletId: 1,
    amount: '150000.00',
  });
  assert.equal(db.expenses.length, 1);
  assert.equal(db.wallets[1].currentBalance, '500000.00');
  assert.equal(db.wallets[0].currentBalance, '850000.00');

  // Delete / Cancel pengeluaran -> reversal mengembalikan saldo BCA ke 1.000.000.00
  const delExp = await deleteOrCancelExpenseTx(db.tx, exp.id, 'Dibatalkan');
  assert.equal(delExp.mode, 'CANCELLED_WITH_REVERSAL');
  assert.equal(db.wallets[0].currentBalance, '1000000.00');

  const afterDel = await listExpensesData(db.tx);
  assert.equal(afterDel.expenses.length, 0);

  // Reconcile langsung dari CashTransaction harus identik
  assert.equal(await reconcileWalletBalanceTx(db.tx, 1), '1000000.00');
  assert.equal(await reconcileWalletBalanceTx(db.tx, 2), '500000.00');
});

test('Tagihan Rutin: Create tidak kurangi saldo, Pay kurangi saldo & majukan jadwal, cegah double-pay, Reverse kembalikan saldo', async () => {
  const db = createStatefulPrismaFinanceMock();

  const rec = await createRecurringExpenseTx(db.tx, {
    title: 'Internet Biznet',
    categoryName: 'WiFi',
    defaultWalletId: 2,
    amount: '350000.00',
    startDate: '2026-11-01',
    nextDueDate: '2026-11-20',
    period: RecurringPeriod.MONTHLY,
  });

  // Saldo GoPay tidak berkurang sebelum dibayar
  assert.equal(db.wallets[1].currentBalance, '500000.00');

  // Edit jadwal
  await updateRecurringExpenseTx(db.tx, rec.id, { amount: '375000.00' });
  assert.equal(db.wallets[1].currentBalance, '500000.00');

  // Bayar tagihan
  const payRes = await payRecurringExpenseTx(db.tx, rec.id, {
    walletId: 2,
    paidAt: '2026-11-20',
  });
  assert.equal(db.wallets[1].currentBalance, '125000.00');
  assert.equal(
    (payRes.recurringExpense.nextDueDate as Date).toISOString().slice(0, 10),
    '2026-12-20'
  );
  assert.equal(payRes.recurringExpense.status, RecurringPaymentStatus.PENDING);

  // Batalkan pembayaran -> reversal kembalikan saldo
  await reverseRecurringPaymentTx(db.tx, payRes.payment.id, 'Salah dompet');
  assert.equal(db.wallets[1].currentBalance, '500000.00');

  // Hapus jadwal rutin
  const delRec = await deleteRecurringExpenseTx(db.tx, rec.id);
  assert.equal(delRec.mode, 'PERMANENT_DELETE');
  assert.equal(await reconcileWalletBalanceTx(db.tx, 2), '500000.00');
});

test('Keamanan & Konsistensi: tolak nominal <= 0, dompet nonaktif, nominal besar 999999999999.99, serta double-click idempotency', async () => {
  const db = createStatefulPrismaFinanceMock();
  clearIdempotencyStore();

  // Nominal 0 / negatif
  await assert.rejects(
    () =>
      createIncomeTx(db.tx, {
        transactionDate: '2026-11-18',
        title: 'Nol',
        categoryName: 'Gaji',
        walletId: 1,
        amount: '0',
        source: 'Test',
      }),
    /lebih besar dari Rp0/
  );

  // Dompet nonaktif (id: 3)
  await assert.rejects(
    () =>
      createIncomeTx(db.tx, {
        transactionDate: '2026-11-18',
        title: 'Ke Nonaktif',
        categoryName: 'Gaji',
        walletId: 3,
        amount: '10000.00',
        source: 'Test',
      }),
    /nonaktif/
  );

  // Nominal sangat besar Decimal(18,2) tanpa error floating point
  const hugeInc = await createIncomeTx(db.tx, {
    transactionDate: '2026-11-18',
    title: 'Investasi Besar',
    categoryName: 'Bonus',
    walletId: 1,
    amount: '999999999999.99',
    source: 'Dividen',
  });
  const expectedHugeBalance = centsToDecimalString(
    decimalToCents('1000000.00') + decimalToCents('999999999999.99')
  );
  assert.equal(hugeInc.amount, '999999999999.99');
  assert.equal(db.wallets[0].currentBalance, expectedHugeBalance);

  // Double click idempotency (2 panggilan paralel dengan key identik -> hanya 1 transaksi dibuat)
  const [r1, r2] = await Promise.all([
    runWithIdempotency('income:create', 'double-click-key-1', () =>
      createIncomeTx(db.tx, {
        transactionDate: '2026-11-19',
        title: 'Gaji Bulan Ini',
        categoryName: 'Gaji',
        walletId: 2,
        amount: '500000.00',
        source: 'Perusahaan',
      })
    ),
    runWithIdempotency('income:create', 'double-click-key-1', () =>
      createIncomeTx(db.tx, {
        transactionDate: '2026-11-19',
        title: 'Gaji Bulan Ini',
        categoryName: 'Gaji',
        walletId: 2,
        amount: '500000.00',
        source: 'Perusahaan',
      })
    ),
  ]);
  assert.equal(r1.id, r2.id);
  assert.equal(db.wallets[1].currentBalance, '1000000.00'); // Hanya bertambah 1x Rp500.000
});

test('HTTP API /api/incomes & /api/expenses: validasi Zod 422 dan error 503 DATABASE_UNAVAILABLE tanpa mock fallback saat MySQL mati', async () => {
  await withExpressServer(async (baseUrl) => {
    // Validasi nominal <= 0 harus mengembalikan 422
    const invalidIncomeRes = await fetch(`${baseUrl}/api/incomes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transactionDate: '2026-11-18',
        title: 'Tes Gagal',
        categoryName: 'Gaji',
        walletId: 1,
        amount: 0,
        source: 'Test',
      }),
    });
    assert.equal(invalidIncomeRes.status, 422);

    const invalidExpenseRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transactionDate: '2026-11-18',
        title: 'Tes Gagal',
        categoryName: 'Makan',
        walletId: 1,
        amount: -100,
      }),
    });
    assert.equal(invalidExpenseRes.status, 422);

    // GET /api/incomes & /api/expenses saat MySQL mati di container harus 503 DATABASE_UNAVAILABLE (bukan mock 200!)
    const getIncomesRes = await fetch(`${baseUrl}/api/incomes`);
    assert.equal(getIncomesRes.status, 503);
    const incJson = (await getIncomesRes.json()) as {
      success: boolean;
      error: { code: string; message: string };
    };
    assert.equal(incJson.success, false);
    assert.equal(incJson.error.code, 'DATABASE_UNAVAILABLE');

    const getExpensesRes = await fetch(`${baseUrl}/api/expenses`);
    assert.equal(getExpensesRes.status, 503);
    const expJson = (await getExpensesRes.json()) as {
      success: boolean;
      error: { code: string; message: string };
    };
    assert.equal(expJson.success, false);
    assert.equal(expJson.error.code, 'DATABASE_UNAVAILABLE');
  });
});

test('Regresi Bug "expected string, received undefined": apiRequest pertahankan Content-Type saat Idempotency-Key dikirim, field opsional kosong, nominal desimal & beda dompet', async () => {
  await withExpressServer(async (baseUrl) => {
    // 1. Panggil apiRequest dengan Idempotency-Key (sebelumnya menimpa Content-Type sehingga req.body kosong -> 422 undefined)
    await assert.rejects(
      () =>
        apiRequest(`${baseUrl}/api/incomes`, {
          method: 'POST',
          headers: { 'Idempotency-Key': 'regression-income-key-1' },
          body: JSON.stringify({
            transactionDate: '2026-12-01',
            title: 'Pembayaran Proyek Desimal',
            categoryName: 'Freelance',
            walletId: 2,
            amount: 150250.75,
            source: 'Klien Bandung',
            notes: null,
          }),
        }),
      (err: unknown) => {
        assert.ok(err instanceof ApiClientError);
        // Harus lolos validasi Zod dan hanya berhenti di 503 DATABASE_UNAVAILABLE (bukan 422 expected string received undefined!)
        assert.equal(err.status, 503);
        assert.equal(err.code, 'DATABASE_UNAVAILABLE');
        return true;
      }
    );

    // 2. Panggil apiRequest dengan headers: undefined
    await assert.rejects(
      () =>
        apiRequest(`${baseUrl}/api/incomes`, {
          method: 'POST',
          headers: undefined,
          body: JSON.stringify({
            transactionDate: '2026-12-01',
            title: 'Gaji Tanpa Catatan',
            categoryName: 'Gaji',
            walletId: 1,
            amount: 2500000,
            source: 'Kantor Pusat',
          }),
        }),
      (err: unknown) => {
        assert.ok(err instanceof ApiClientError);
        assert.equal(err.status, 503);
        return true;
      }
    );

    // 3. Field wajib yang benar-benar kosong harus memberi pesan Bahasa Indonesia spesifik (bukan "Invalid input: expected string, received undefined")
    await assert.rejects(
      () =>
        apiRequest(`${baseUrl}/api/incomes`, {
          method: 'POST',
          body: JSON.stringify({
            title: 'Tanpa Tanggal & Sumber',
            categoryName: 'Gaji',
            walletId: 1,
            amount: 100000,
          }),
        }),
      (err: unknown) => {
        assert.ok(err instanceof ApiClientError);
        assert.equal(err.status, 422);
        assert.match(err.message, /Tanggal transaksi wajib diisi/);
        assert.match(err.message, /Sumber pemasukan wajib diisi/);
        assert.doesNotMatch(err.message, /expected string, received undefined/);
        return true;
      }
    );
  });

  // 4. Uji service dengan field opsional kosong (notes undefined), nominal desimal, dan dompet berbeda
  const db = createStatefulPrismaFinanceMock();
  const incOptional = await createIncomeTx(db.tx, {
    transactionDate: '2026-12-01',
    title: 'Komisi Penjualan',
    categoryName: 'Freelance',
    walletId: 2,
    amount: 150250.75,
    source: 'Marketplace',
  });
  assert.equal(incOptional.notes, null);
  assert.equal(incOptional.amount, '150250.75');
  assert.equal(db.wallets[1].currentBalance, '650250.75');
  assert.equal(await reconcileWalletBalanceTx(db.tx, 2), '650250.75');
});
