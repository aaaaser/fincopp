import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  INITIAL_BACKUP_LOGS,
  INITIAL_CASH_LEDGER,
  INITIAL_DEBTS,
  INITIAL_DEBT_AUDIT_LOGS,
  INITIAL_DONATIONS,
  INITIAL_EXPENSES,
  INITIAL_INCOMES,
  INITIAL_MATCH_HISTORY,
  INITIAL_NOTIFICATIONS,
  INITIAL_QUEUE,
  INITIAL_SAVINGS_ALLOCATIONS,
  INITIAL_SAVINGS_AUDIT_LOGS,
  INITIAL_SAVINGS_CONTRIBUTIONS,
  INITIAL_SAVINGS_GOALS,
  INITIAL_SETTINGS,
  INITIAL_TRANSFERS,
  INITIAL_WALLETS,
} from '../mock/seedData';
import type {
  AppSettingsState,
  BackupRecord,
  CashLedgerEntry,
  DebtAuditLog,
  DebtKind,
  DebtRecord,
  DonationRecord,
  ExpenseRecord,
  IncomeRecord,
  MatchHistoryRecord,
  MatchQueueItem,
  NonRecurringCategory,
  NotificationItem,
  SavingsAuditLog,
  SavingsContribution,
  SavingsGoal,
  SavingsGoalAllocation,
  SavingsGoalStatus,
  Wallet,
  WalletTransfer,
} from '../types/finance';
import { calculateMatchAllocation, formatRupiah } from '../utils/currency';
import { calculateSavingsProgress, type SavingsProgressSummary } from '../utils/savings';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

export type QuickAddAction =
  | 'income'
  | 'expense'
  | 'transfer'
  | 'donation'
  | 'debt'
  | 'savings_contribution';

interface FincopContextValue {
  wallets: Wallet[];
  incomes: IncomeRecord[];
  expenses: ExpenseRecord[];
  transfers: WalletTransfer[];
  debts: DebtRecord[];
  donations: DonationRecord[];
  queue: MatchQueueItem[];
  sortedActiveQueue: MatchQueueItem[];
  matchHistory: MatchHistoryRecord[];
  notifications: NotificationItem[];
  backupLogs: BackupRecord[];
  settings: AppSettingsState;
  savingsGoals: SavingsGoal[];
  savingsAllocations: SavingsGoalAllocation[];
  savingsContributions: SavingsContribution[];
  savingsAuditLogs: SavingsAuditLog[];
  debtAuditLogs: DebtAuditLog[];
  cashLedger: CashLedgerEntry[];
  toasts: ToastMessage[];
  quickAddType: QuickAddAction | null;
  setQuickAddType: (action: QuickAddAction | null) => void;
  notify: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  getWalletName: (walletId: string) => string;
  getWalletAllocatedAmount: (walletId: string) => number;
  getWalletAvailableBalance: (walletId: string) => number;
  getGoalProgress: (goalId: string) => SavingsProgressSummary | null;

  // Wallets
  addWallet: (payload: Omit<Wallet, 'id' | 'currentBalance'>) => void;
  updateWallet: (id: string, payload: Partial<Omit<Wallet, 'id' | 'initialBalance'>>) => void;

  // Incomes
  addIncome: (payload: Omit<IncomeRecord, 'id'>) => void;
  updateIncome: (id: string, payload: Omit<IncomeRecord, 'id'>) => void;
  deleteIncome: (id: string) => void;

  // Expenses
  addExpense: (payload: Omit<ExpenseRecord, 'id'>) => void;
  updateExpense: (id: string, payload: Omit<ExpenseRecord, 'id'>) => void;
  deleteExpense: (id: string) => void;
  markRecurringPaid: (expenseId: string, walletId: string) => void;

  // Transfers
  addTransfer: (payload: Omit<WalletTransfer, 'id' | 'status'>) => boolean;

  // Debts & Receivables
  addDebt: (payload: {
    kind: DebtKind;
    partyName: string;
    initialAmount: number;
    loanDate: string;
    dueDate: string;
    notes?: string;
  }) => void;
  addDebtPayment: (
    debtId: string,
    payment: { date: string; amount: number; walletId: string; notes?: string }
  ) => boolean;
  cancelDebtPayment: (debtId: string, paymentId: string, reason: string) => boolean;
  getDebtDeletionImpact: (debtId: string) => {
    canPermanentDelete: boolean;
    paymentCount: number;
    validPaymentCount: number;
    totalPaidValid: number;
    hasFinancialHistory: boolean;
    balanceImpactMessage: string;
  } | null;
  deleteOrArchiveDebt: (debtId: string, reason: string) => boolean;
  restoreDebt: (debtId: string) => boolean;

  // Donations & Queue
  addDonation: (payload: {
    nickname: string;
    platform: DonationRecord['platform'];
    date: string;
    amount: number;
    walletId: string;
    pricePerMatch: number;
    notes?: string;
  }) => void;
  startQueueMatch: (queueId: string) => void;
  completeOneMatch: (queueId: string) => void;
  cancelQueueItem: (queueId: string) => void;
  toggleQueuePriority: (queueId: string, makePriority: boolean) => void;
  moveQueueOrder: (queueId: string, direction: 'up' | 'down') => void;

  // Notifications
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;

  // Savings Goals (Target Tabungan / Wishlist)
  addSavingsGoal: (
    payload: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'>
  ) => string;
  updateSavingsGoal: (
    goalId: string,
    payload: Partial<Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'>>
  ) => void;
  updateSavingsGoalStatus: (goalId: string, nextStatus: SavingsGoalStatus) => void;
  addSavingsContribution: (payload: {
    goalId: string;
    walletId: string;
    amount: number;
    contributionDate: string;
    note?: string;
  }) => boolean;
  editSavingsContribution: (
    contributionId: string,
    payload: {
      walletId: string;
      amount: number;
      contributionDate: string;
      note?: string;
    }
  ) => boolean;
  cancelSavingsContribution: (contributionId: string) => boolean;
  markGoalAsPurchased: (
    goalId: string,
    payload: {
      title: string;
      category: NonRecurringCategory;
      purchaseDate: string;
      actualAmount: number;
      paymentMode: 'ALLOCATED' | 'SINGLE_WALLET';
      walletId?: string;
      topUpWalletId?: string;
      notes?: string;
    }
  ) => boolean;
  getSavingsGoalDeletionImpact: (goalId: string) => {
    canPermanentDelete: boolean;
    contributionCount: number;
    validContributionCount: number;
    allocatedTotal: number;
    hasPurchaseTransaction: boolean;
    balanceImpactMessage: string;
  } | null;
  deleteOrArchiveSavingsGoal: (goalId: string, reason: string) => boolean;
  restoreSavingsGoal: (goalId: string) => boolean;

  // Backup & Settings
  runManualBackup: (folderPath?: string) => void;
  runSimulatedRestore: (fileName: string) => void;
  updateSettings: (next: Partial<AppSettingsState>) => void;
  resetPrototypeData: () => void;
}

const FincopContext = createContext<FincopContextValue | null>(null);

function sortFifoQueue(items: MatchQueueItem[]): MatchQueueItem[] {
  const active = items.filter((q) => q.status === 'MENUNGGU' || q.status === 'BERLANGSUNG');
  return [...active].sort((a, b) => {
    if (a.isPriority !== b.isPriority) {
      return a.isPriority ? -1 : 1;
    }
    if (a.priorityOrder !== b.priorityOrder) {
      return a.priorityOrder - b.priorityOrder;
    }
    return new Date(a.queuedAt).getTime() - new Date(b.queuedAt).getTime();
  });
}

function advanceDueDate(dateStr: string, period?: 'MINGGUAN' | 'BULANAN' | 'TAHUNAN'): string {
  const base = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(base.getTime())) return dateStr;
  if (period === 'MINGGUAN') base.setDate(base.getDate() + 7);
  else if (period === 'TAHUNAN') base.setFullYear(base.getFullYear() + 1);
  else base.setMonth(base.getMonth() + 1);
  return base.toISOString().slice(0, 10);
}

export function FincopStoreProvider({ children }: { children: ReactNode }) {
  const [wallets, setWallets] = useState<Wallet[]>(INITIAL_WALLETS);
  const [incomes, setIncomes] = useState<IncomeRecord[]>(INITIAL_INCOMES);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(INITIAL_EXPENSES);
  const [transfers, setTransfers] = useState<WalletTransfer[]>(INITIAL_TRANSFERS);
  const [debts, setDebts] = useState<DebtRecord[]>(INITIAL_DEBTS);
  const [donations, setDonations] = useState<DonationRecord[]>(INITIAL_DONATIONS);
  const [queue, setQueue] = useState<MatchQueueItem[]>(INITIAL_QUEUE);
  const [matchHistory, setMatchHistory] = useState<MatchHistoryRecord[]>(INITIAL_MATCH_HISTORY);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [backupLogs, setBackupLogs] = useState<BackupRecord[]>(INITIAL_BACKUP_LOGS);
  const [settings, setSettings] = useState<AppSettingsState>(INITIAL_SETTINGS);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>(INITIAL_SAVINGS_GOALS);
  const [savingsAllocations, setSavingsAllocations] = useState<SavingsGoalAllocation[]>(
    INITIAL_SAVINGS_ALLOCATIONS
  );
  const [savingsContributions, setSavingsContributions] = useState<SavingsContribution[]>(
    INITIAL_SAVINGS_CONTRIBUTIONS
  );
  const [savingsAuditLogs, setSavingsAuditLogs] = useState<SavingsAuditLog[]>(
    INITIAL_SAVINGS_AUDIT_LOGS
  );
  const [debtAuditLogs, setDebtAuditLogs] = useState<DebtAuditLog[]>(INITIAL_DEBT_AUDIT_LOGS);
  const [cashLedger, setCashLedger] = useState<CashLedgerEntry[]>(INITIAL_CASH_LEDGER);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [quickAddType, setQuickAddType] = useState<QuickAddAction | null>(null);

  const notify = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, ...toast }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const getWalletName = useCallback(
    (walletId: string) => wallets.find((w) => w.id === walletId)?.name ?? 'Dompet Tidak Dikenal',
    [wallets]
  );

  const getWalletAllocatedAmount = useCallback(
    (walletId: string) => {
      const reservedStatuses = new Set<SavingsGoalStatus>(['AKTIF', 'TERCAPAI', 'DITUNDA']);
      const activeGoalIds = new Set(
        savingsGoals
          .filter((g) => !g.isDeleted && reservedStatuses.has(g.status))
          .map((g) => g.id)
      );
      return savingsAllocations
        .filter((a) => a.walletId === walletId && activeGoalIds.has(a.goalId))
        .reduce((sum, a) => sum + a.allocatedAmount, 0);
    },
    [savingsGoals, savingsAllocations]
  );

  const getWalletAvailableBalance = useCallback(
    (walletId: string) => {
      const wallet = wallets.find((w) => w.id === walletId);
      if (!wallet) return 0;
      return Math.max(0, wallet.currentBalance - getWalletAllocatedAmount(walletId));
    },
    [wallets, getWalletAllocatedAmount]
  );

  const getGoalProgress = useCallback(
    (goalId: string) => {
      const goal = savingsGoals.find((g) => g.id === goalId);
      if (!goal) return null;
      return calculateSavingsProgress(goal, savingsContributions);
    },
    [savingsGoals, savingsContributions]
  );

  // --- Wallets ---
  const addWallet = useCallback(
    (payload: Omit<Wallet, 'id' | 'currentBalance'>) => {
      const id = `w-${Date.now()}`;
      setWallets((prev) => [
        ...prev,
        {
          ...payload,
          id,
          currentBalance: payload.initialBalance,
        },
      ]);
      notify({
        type: 'success',
        title: 'Dompet Ditambahkan (Simulasi)',
        message: `Dompet ${payload.name} berhasil ditambahkan ke state lokal.`,
      });
    },
    [notify]
  );

  const updateWallet = useCallback(
    (id: string, payload: Partial<Omit<Wallet, 'id' | 'initialBalance'>>) => {
      setWallets((prev) => prev.map((w) => (w.id === id ? { ...w, ...payload } : w)));
      notify({
        type: 'success',
        title: 'Dompet Diperbarui',
        message: 'Perubahan data dompet diterapkan ke state lokal.',
      });
    },
    [notify]
  );

  // --- Incomes ---
  const addIncome = useCallback(
    (payload: Omit<IncomeRecord, 'id'>) => {
      const id = `inc-${Date.now()}`;
      setIncomes((prev) => [{ ...payload, id }, ...prev]);
      setWallets((prev) =>
        prev.map((w) =>
          w.id === payload.walletId
            ? { ...w, currentBalance: w.currentBalance + payload.amount }
            : w
        )
      );
      notify({
        type: 'success',
        title: 'Pemasukan Dicatat (Simulasi)',
        message: `${payload.title} masuk ke dompet terpilih.`,
      });
    },
    [notify]
  );

  const updateIncome = useCallback(
    (id: string, payload: Omit<IncomeRecord, 'id'>) => {
      const existing = incomes.find((i) => i.id === id);
      if (!existing) return;
      setIncomes((prev) => prev.map((i) => (i.id === id ? { ...payload, id } : i)));
      setWallets((prev) =>
        prev.map((w) => {
          let bal = w.currentBalance;
          if (w.id === existing.walletId) bal -= existing.amount;
          if (w.id === payload.walletId) bal += payload.amount;
          return { ...w, currentBalance: bal };
        })
      );
      notify({
        type: 'success',
        title: 'Pemasukan Diperbarui',
        message: `Perubahan pada "${payload.title}" disimpan di state lokal.`,
      });
    },
    [incomes, notify]
  );

  const deleteIncome = useCallback(
    (id: string) => {
      const existing = incomes.find((i) => i.id === id);
      if (!existing) return;
      setIncomes((prev) => prev.filter((i) => i.id !== id));
      setWallets((prev) =>
        prev.map((w) =>
          w.id === existing.walletId
            ? { ...w, currentBalance: Math.max(0, w.currentBalance - existing.amount) }
            : w
        )
      );
      notify({
        type: 'info',
        title: 'Pemasukan Dibatalkan',
        message: `Catatan "${existing.title}" dihapus dari daftar simulasi.`,
      });
    },
    [incomes, notify]
  );

  // --- Expenses ---
  const addExpense = useCallback(
    (payload: Omit<ExpenseRecord, 'id'>) => {
      if (payload.status === 'LUNAS') {
        const available = getWalletAvailableBalance(payload.walletId);
        if (available < payload.amount) {
          notify({
            type: 'error',
            title: 'Saldo Tersedia Tidak Mencukupi',
            message: `Saldo tersedia ${getWalletName(payload.walletId)} hanya ${formatRupiah(available)} (sebagian dana dialokasikan ke Target Tabungan).`,
          });
          return;
        }
      }

      const id = `exp-${Date.now()}`;
      setExpenses((prev) => [{ ...payload, id }, ...prev]);
      if (payload.status === 'LUNAS') {
        setWallets((prev) =>
          prev.map((w) =>
            w.id === payload.walletId
              ? { ...w, currentBalance: w.currentBalance - payload.amount }
              : w
          )
        );
      }
      notify({
        type: 'success',
        title:
          payload.kind === 'RUTIN'
            ? 'Jadwal Tagihan Rutin Ditambahkan'
            : 'Pengeluaran Dicatat (Simulasi)',
        message:
          payload.kind === 'RUTIN' && payload.status !== 'LUNAS'
            ? 'Saldo belum berkurang sampai pembayaran dikonfirmasi.'
            : `${payload.title} dicatat ke state lokal.`,
      });
    },
    [getWalletAvailableBalance, getWalletName, notify]
  );

  const updateExpense = useCallback(
    (id: string, payload: Omit<ExpenseRecord, 'id'>) => {
      const existing = expenses.find((e) => e.id === id);
      if (!existing) return;
      setExpenses((prev) => prev.map((e) => (e.id === id ? { ...payload, id } : e)));
      setWallets((prev) =>
        prev.map((w) => {
          let bal = w.currentBalance;
          if (existing.status === 'LUNAS' && w.id === existing.walletId) bal += existing.amount;
          if (payload.status === 'LUNAS' && w.id === payload.walletId) bal -= payload.amount;
          return { ...w, currentBalance: bal };
        })
      );
      notify({
        type: 'success',
        title: 'Pengeluaran Diperbarui',
        message: `Data "${payload.title}" diperbarui di state lokal.`,
      });
    },
    [expenses, notify]
  );

  const deleteExpense = useCallback(
    (id: string) => {
      const existing = expenses.find((e) => e.id === id);
      if (!existing) return;
      setExpenses((prev) => prev.filter((e) => e.id !== id));
      if (existing.status === 'LUNAS') {
        setWallets((prev) =>
          prev.map((w) =>
            w.id === existing.walletId
              ? { ...w, currentBalance: w.currentBalance + existing.amount }
              : w
          )
        );
      }
      notify({
        type: 'info',
        title: 'Pengeluaran Dihapus',
        message: `Catatan "${existing.title}" dibatalkan dari simulasi.`,
      });
    },
    [expenses, notify]
  );

  const markRecurringPaid = useCallback(
    (expenseId: string, walletId: string) => {
      const target = expenses.find((e) => e.id === expenseId);
      if (!target) return;
      if (target.status === 'LUNAS') {
        notify({
          type: 'error',
          title: 'Pembayaran Ganda Dicegah',
          message: 'Tagihan periode ini sudah berstatus Lunas.',
        });
        return;
      }

      const sourceWallet = wallets.find((w) => w.id === walletId);
      const available = getWalletAvailableBalance(walletId);
      if (!sourceWallet || available < target.amount) {
        notify({
          type: 'error',
          title: 'Saldo Tersedia Tidak Mencukupi',
          message: `Saldo tersedia ${sourceWallet?.name ?? 'dompet'} (${formatRupiah(available)}) kurang untuk tagihan ini.`,
        });
        return;
      }

      setWallets((prev) =>
        prev.map((w) =>
          w.id === walletId ? { ...w, currentBalance: w.currentBalance - target.amount } : w
        )
      );

      const nextDue = target.dueDate ? advanceDueDate(target.dueDate, target.period) : undefined;
      setExpenses((prev) => [
        ...prev.map((e) =>
          e.id === expenseId ? { ...e, status: 'LUNAS' as const, walletId } : e
        ),
        ...(nextDue
          ? [
              {
                ...target,
                id: `exp-${Date.now()}`,
                date: target.dueDate ?? target.date,
                dueDate: nextDue,
                status: 'BELUM_DIBAYAR' as const,
                notes: `Jadwal otomatis periode berikutnya (${target.period ?? 'BULANAN'})`,
              },
            ]
          : []),
      ]);

      notify({
        type: 'success',
        title: 'Tagihan Dibayar & Jadwal Baru Dibuat',
        message: `${target.title} dibayar dari ${sourceWallet.name}.`,
      });
    },
    [expenses, wallets, getWalletAvailableBalance, notify]
  );

  // --- Transfers ---
  const addTransfer = useCallback(
    (payload: Omit<WalletTransfer, 'id' | 'status'>): boolean => {
      if (payload.fromWalletId === payload.toWalletId) {
        notify({
          type: 'error',
          title: 'Transfer Ditolak',
          message: 'Dompet asal dan dompet tujuan tidak boleh sama.',
        });
        return false;
      }

      const origin = wallets.find((w) => w.id === payload.fromWalletId);
      const totalDebit = payload.amount + payload.fee;
      const available = getWalletAvailableBalance(payload.fromWalletId);
      if (!origin || available < totalDebit) {
        notify({
          type: 'error',
          title: 'Saldo Tersedia Tidak Mencukupi',
          message: `Saldo tersedia ${origin?.name ?? 'asal'} (${formatRupiah(available)}) kurang dari nominal + biaya transfer.`,
        });
        return false;
      }

      const id = `trf-${Date.now()}`;
      setTransfers((prev) => [{ ...payload, id, status: 'SELESAI' }, ...prev]);
      setWallets((prev) =>
        prev.map((w) => {
          if (w.id === payload.fromWalletId) {
            return { ...w, currentBalance: w.currentBalance - totalDebit };
          }
          if (w.id === payload.toWalletId) {
            return { ...w, currentBalance: w.currentBalance + payload.amount };
          }
          return w;
        })
      );
      notify({
        type: 'success',
        title: 'Transfer Antar-Dompet Berhasil',
        message: 'Saldo kedua dompet diperbarui tanpa memengaruhi pemasukan/pengeluaran.',
      });
      return true;
    },
    [wallets, getWalletAvailableBalance, notify]
  );

  // --- Debts ---
  const addDebt = useCallback(
    (payload: {
      kind: DebtKind;
      partyName: string;
      initialAmount: number;
      loanDate: string;
      dueDate: string;
      notes?: string;
    }) => {
      const id = `dbt-${Date.now()}`;
      const now = new Date().toISOString();
      setDebts((prev) => [
        {
          id,
          kind: payload.kind,
          partyName: payload.partyName,
          initialAmount: payload.initialAmount,
          paidAmount: 0,
          remainingAmount: payload.initialAmount,
          loanDate: payload.loanDate,
          dueDate: payload.dueDate,
          status: 'BELUM_LUNAS',
          notes: payload.notes,
          payments: [],
        },
        ...prev,
      ]);
      setDebtAuditLogs((prev) => [
        {
          id: `dal-${Date.now()}`,
          debtId: id,
          action: 'UTANG_DIBUAT',
          newAmount: payload.initialAmount,
          description: `${payload.kind === 'UTANG' ? 'Utang kepada' : 'Piutang kepada'} ${payload.partyName} sebesar ${formatRupiah(payload.initialAmount)} dicatat.`,
          createdAt: now,
        },
        ...prev,
      ]);
      notify({
        type: 'success',
        title: payload.kind === 'UTANG' ? 'Utang Dicatat' : 'Piutang Dicatat',
        message: `${payload.partyName} ditambahkan ke daftar simulasi.`,
      });
    },
    [notify]
  );

  const addDebtPayment = useCallback(
    (
      debtId: string,
      payment: { date: string; amount: number; walletId: string; notes?: string }
    ): boolean => {
      const target = debts.find((d) => d.id === debtId && !d.isDeleted);
      if (!target) return false;
      if (payment.amount <= 0 || payment.amount > target.remainingAmount) {
        notify({
          type: 'error',
          title: 'Nominal Cicilan Tidak Valid',
          message: 'Nominal cicilan tidak boleh melebihi sisa pembayaran.',
        });
        return false;
      }

      if (target.kind === 'UTANG') {
        const wallet = wallets.find((w) => w.id === payment.walletId);
        const available = getWalletAvailableBalance(payment.walletId);
        if (!wallet || available < payment.amount) {
          notify({
            type: 'error',
            title: 'Saldo Tersedia Tidak Cukup',
            message: `Saldo tersedia ${wallet?.name ?? ''} (${formatRupiah(available)}) tidak mencukupi untuk membayar cicilan utang.`,
          });
          return false;
        }
      }

      const now = new Date().toISOString();
      const paymentId = `dp-${Date.now()}`;
      const ledgerId = `cl-${Date.now()}`;

      setWallets((prev) =>
        prev.map((w) => {
          if (w.id !== payment.walletId) return w;
          return {
            ...w,
            currentBalance:
              target.kind === 'UTANG'
                ? w.currentBalance - payment.amount
                : w.currentBalance + payment.amount,
          };
        })
      );

      setCashLedger((prev) => [
        {
          id: ledgerId,
          date: payment.date,
          walletId: payment.walletId,
          direction: target.kind === 'UTANG' ? 'OUTFLOW' : 'INFLOW',
          classification:
            target.kind === 'UTANG' ? 'DEBT_REPAYMENT' : 'RECEIVABLE_REPAYMENT',
          amount: payment.amount,
          referenceType: 'DEBT_PAYMENT',
          referenceId: paymentId,
          description: `${target.kind === 'UTANG' ? 'Pembayaran utang ke' : 'Penerimaan piutang dari'} ${target.partyName}`,
          createdAt: now,
        },
        ...prev,
      ]);

      setDebts((prev) =>
        prev.map((d) => {
          if (d.id !== debtId) return d;
          const nextPaid = d.paidAmount + payment.amount;
          const nextRemaining = d.initialAmount - nextPaid;
          const nextStatus =
            nextRemaining === 0 ? 'LUNAS' : nextPaid > 0 ? 'SEBAGIAN' : d.status;
          return {
            ...d,
            paidAmount: nextPaid,
            remainingAmount: nextRemaining,
            status: nextStatus,
            payments: [
              {
                id: paymentId,
                ...payment,
                status: 'VALID',
                ledgerTxId: ledgerId,
              },
              ...d.payments,
            ],
          };
        })
      );

      setDebtAuditLogs((prev) => [
        {
          id: `dal-${Date.now()}`,
          debtId,
          action: 'CICILAN_DIBAYAR',
          walletId: payment.walletId,
          newAmount: payment.amount,
          description: `${target.kind === 'UTANG' ? 'Cicilan utang' : 'Penerimaan piutang'} ${formatRupiah(payment.amount)} (${target.partyName}) melalui ${getWalletName(payment.walletId)}.`,
          createdAt: now,
        },
        ...prev,
      ]);

      notify({
        type: 'success',
        title:
          target.kind === 'UTANG'
            ? 'Cicilan Utang Dibayar'
            : 'Pembayaran Piutang Diterima',
        message: 'Saldo dompet, buku kas, dan sisa tagihan diperbarui.',
      });
      return true;
    },
    [debts, wallets, getWalletAvailableBalance, getWalletName, notify]
  );

  const cancelDebtPayment = useCallback(
    (debtId: string, paymentId: string, reason: string): boolean => {
      const debt = debts.find((d) => d.id === debtId && !d.isDeleted);
      if (!debt) return false;
      const payment = debt.payments.find(
        (p) => p.id === paymentId && (p.status ?? 'VALID') === 'VALID'
      );
      if (!payment) return false;

      const trimmedReason = reason.trim();
      if (trimmedReason.length < 3) {
        notify({
          type: 'error',
          title: 'Alasan Pembatalan Wajib Diisi',
          message: 'Masukkan alasan pembatalan transaksi minimal 3 karakter.',
        });
        return false;
      }

      // Jika PIUTANG dibatalkan penerimaannya, saldo keluar dari dompet penerima -> cek saldo tersedia
      if (debt.kind === 'PIUTANG') {
        const available = getWalletAvailableBalance(payment.walletId);
        if (available < payment.amount) {
          notify({
            type: 'error',
            title: 'Saldo Tersedia Tidak Mencukupi Reversal',
            message: `Saldo tersedia ${getWalletName(payment.walletId)} (${formatRupiah(available)}) kurang untuk membalik penerimaan ${formatRupiah(payment.amount)}.`,
          });
          return false;
        }
      }

      const now = new Date().toISOString();
      const reversalLedgerId = `cl-rev-${Date.now()}`;

      // Buat transaksi pembalik (reversal) tanpa menghapus cash_transactions asli
      setCashLedger((prev) => [
        {
          id: reversalLedgerId,
          date: '2026-11-18',
          walletId: payment.walletId,
          direction: debt.kind === 'UTANG' ? 'INFLOW' : 'OUTFLOW',
          classification:
            debt.kind === 'UTANG'
              ? 'DEBT_REPAYMENT_REVERSAL'
              : 'RECEIVABLE_REPAYMENT_REVERSAL',
          amount: payment.amount,
          referenceType: 'DEBT_PAYMENT',
          referenceId: payment.id,
          reversalOfId: payment.ledgerTxId,
          description: `Pembalik (reversal) transaksi ${debt.kind.toLowerCase()} ${debt.partyName}: ${trimmedReason}`,
          createdAt: now,
        },
        ...prev,
      ]);

      setWallets((prev) =>
        prev.map((w) => {
          if (w.id !== payment.walletId) return w;
          return {
            ...w,
            currentBalance:
              debt.kind === 'UTANG'
                ? w.currentBalance + payment.amount
                : w.currentBalance - payment.amount,
          };
        })
      );

      setDebts((prev) =>
        prev.map((d) => {
          if (d.id !== debtId) return d;
          const nextPayments = d.payments.map((p) =>
            p.id === paymentId
              ? {
                  ...p,
                  status: 'DIBATALKAN' as const,
                  cancelledAt: now,
                  cancelReason: trimmedReason,
                }
              : p
          );
          const nextPaid = nextPayments
            .filter((p) => (p.status ?? 'VALID') === 'VALID')
            .reduce((s, p) => s + p.amount, 0);
          const nextRemaining = Math.max(0, d.initialAmount - nextPaid);
          const nextStatus =
            nextRemaining === 0
              ? 'LUNAS'
              : nextPaid > 0
                ? 'SEBAGIAN'
                : d.dueDate < '2026-11-18'
                  ? 'TERLAMBAT'
                  : 'BELUM_LUNAS';
          return {
            ...d,
            paidAmount: nextPaid,
            remainingAmount: nextRemaining,
            status: nextStatus,
            payments: nextPayments,
          };
        })
      );

      setDebtAuditLogs((prev) => [
        {
          id: `dal-${Date.now()}`,
          debtId,
          action: 'CICILAN_DIBATALKAN',
          walletId: payment.walletId,
          previousAmount: payment.amount,
          newAmount: 0,
          description: `Pembayaran ${formatRupiah(payment.amount)} (${debt.partyName}) dibatalkan dengan transaksi pembalik pada ${getWalletName(payment.walletId)}. Alasan: ${trimmedReason}`,
          createdAt: now,
        },
        ...prev,
      ]);

      notify({
        type: 'info',
        title: 'Transaksi Pembalik Dibuat',
        message: `Pembayaran ${formatRupiah(payment.amount)} dibatalkan tanpa menghapus histori kas.`,
      });
      return true;
    },
    [debts, getWalletAvailableBalance, getWalletName, notify]
  );

  const getDebtDeletionImpact = useCallback(
    (debtId: string) => {
      const debt = debts.find((d) => d.id === debtId);
      if (!debt) return null;
      const paymentCount = debt.payments.length;
      const validPayments = debt.payments.filter((p) => (p.status ?? 'VALID') === 'VALID');
      const totalPaidValid = validPayments.reduce((s, p) => s + p.amount, 0);
      const relatedLedgerCount = cashLedger.filter(
        (cl) =>
          cl.referenceType === 'DEBT_PAYMENT' &&
          debt.payments.some((p) => p.id === cl.referenceId)
      ).length;
      const hasFinancialHistory =
        paymentCount > 0 || Boolean(debt.affectsCashNow) || relatedLedgerCount > 0;
      const canPermanentDelete = !hasFinancialHistory;

      const balanceImpactMessage = canPermanentDelete
        ? 'Tidak ada dampak terhadap saldo dompet. Catatan belum memiliki pembayaran dan akan dihapus permanen.'
        : 'Saldo dompet tidak berubah. Data akan diarsipkan (soft delete) agar seluruh riwayat cicilan dan entri buku kas (cash_transactions) tetap utuh.';

      return {
        canPermanentDelete,
        paymentCount,
        validPaymentCount: validPayments.length,
        totalPaidValid,
        hasFinancialHistory,
        balanceImpactMessage,
      };
    },
    [debts, cashLedger]
  );

  const deleteOrArchiveDebt = useCallback(
    (debtId: string, reason: string): boolean => {
      const debt = debts.find((d) => d.id === debtId && !d.isDeleted);
      const impact = getDebtDeletionImpact(debtId);
      if (!debt || !impact) return false;

      const trimmedReason = reason.trim();
      if (trimmedReason.length < 3) {
        notify({
          type: 'error',
          title: 'Alasan Penghapusan Wajib Diisi',
          message: 'Tuliskan alasan penghapusan minimal 3 karakter.',
        });
        return false;
      }

      const now = new Date().toISOString();

      if (impact.canPermanentDelete) {
        setDebts((prev) => prev.filter((d) => d.id !== debtId));
        setDebtAuditLogs((prev) => [
          {
            id: `dal-${Date.now()}`,
            debtId,
            action: 'DIHAPUS_PERMANEN',
            previousAmount: debt.initialAmount,
            newAmount: 0,
            description: `${debt.kind} "${debt.partyName}" (${formatRupiah(debt.initialAmount)}) dihapus permanen tanpa riwayat pembayaran. Alasan: ${trimmedReason}`,
            createdAt: now,
          },
          ...prev,
        ]);
        notify({
          type: 'info',
          title: 'Catatan Dihapus Permanen',
          message: `${debt.kind} "${debt.partyName}" berhasil dihapus karena belum memiliki riwayat transaksi.`,
        });
        return true;
      }

      // Soft delete -> arsipkan, pertahankan seluruh riwayat cicilan & cash_transactions
      setDebts((prev) =>
        prev.map((d) =>
          d.id === debtId
            ? {
                ...d,
                isDeleted: true,
                deletedAt: now,
                deleteReason: trimmedReason,
              }
            : d
        )
      );

      setDebtAuditLogs((prev) => [
        {
          id: `dal-${Date.now()}`,
          debtId,
          action: 'DIARSIPKAN',
          previousAmount: debt.remainingAmount,
          newAmount: debt.remainingAmount,
          description: `${debt.kind} "${debt.partyName}" diarsipkan (soft delete, ${impact.paymentCount} riwayat cicilan dipertahankan). Alasan: ${trimmedReason}`,
          createdAt: now,
        },
        ...prev,
      ]);

      notify({
        type: 'info',
        title: 'Catatan Diarsipkan',
        message: `${debt.kind} "${debt.partyName}" dipindahkan ke Arsip; riwayat cicilan & buku kas tetap tersimpan.`,
      });
      return true;
    },
    [debts, getDebtDeletionImpact, notify]
  );

  const restoreDebt = useCallback(
    (debtId: string): boolean => {
      const debt = debts.find((d) => d.id === debtId && d.isDeleted);
      if (!debt) return false;

      const now = new Date().toISOString();
      const validPaid = debt.payments
        .filter((p) => (p.status ?? 'VALID') === 'VALID')
        .reduce((s, p) => s + p.amount, 0);
      const nextRemaining = Math.max(0, debt.initialAmount - validPaid);
      const nextStatus =
        nextRemaining === 0
          ? 'LUNAS'
          : validPaid > 0
            ? 'SEBAGIAN'
            : debt.dueDate < '2026-11-18'
              ? 'TERLAMBAT'
              : 'BELUM_LUNAS';

      setDebts((prev) =>
        prev.map((d) =>
          d.id === debtId
            ? {
                ...d,
                isDeleted: false,
                deletedAt: undefined,
                deleteReason: undefined,
                paidAmount: validPaid,
                remainingAmount: nextRemaining,
                status: nextStatus,
              }
            : d
        )
      );

      setDebtAuditLogs((prev) => [
        {
          id: `dal-${Date.now()}`,
          debtId,
          action: 'DIPULIHKAN',
          newAmount: nextRemaining,
          description: `${debt.kind} "${debt.partyName}" dipulihkan dari arsip dengan status ${nextStatus} dan sisa ${formatRupiah(nextRemaining)}.`,
          createdAt: now,
        },
        ...prev,
      ]);

      notify({
        type: 'success',
        title: 'Catatan Dipulihkan',
        message: `${debt.kind} "${debt.partyName}" kembali aktif di daftar utama.`,
      });
      return true;
    },
    [debts, notify]
  );

  // --- Donations & Queue ---
  const addDonation = useCallback(
    (payload: {
      nickname: string;
      platform: DonationRecord['platform'];
      date: string;
      amount: number;
      walletId: string;
      pricePerMatch: number;
      notes?: string;
    }) => {
      const { matchCount, remainderRupiah } = calculateMatchAllocation(
        payload.amount,
        payload.pricePerMatch
      );
      const donationId = `don-${Date.now()}`;
      const newDonation: DonationRecord = {
        id: donationId,
        nickname: payload.nickname,
        platform: payload.platform,
        date: payload.date,
        amount: payload.amount,
        walletId: payload.walletId,
        pricePerMatch: payload.pricePerMatch,
        matchCount,
        remainderAmount: remainderRupiah,
        notes: payload.notes,
      };

      setDonations((prev) => [newDonation, ...prev]);
      setWallets((prev) =>
        prev.map((w) =>
          w.id === payload.walletId
            ? { ...w, currentBalance: w.currentBalance + payload.amount }
            : w
        )
      );

      if (matchCount > 0 && settings.autoQueueFromDonation) {
        const newQueueItem: MatchQueueItem = {
          id: `q-${Date.now()}`,
          donationId,
          nickname: payload.nickname,
          platform: payload.platform,
          totalMatches: matchCount,
          completedMatches: 0,
          remainingMatches: matchCount,
          status: 'MENUNGGU',
          queuedAt: new Date().toISOString(),
          isPriority: false,
          priorityOrder: 0,
        };
        setQueue((prev) => [...prev, newQueueItem]);
      }

      notify({
        type: 'success',
        title: 'Donasi Dicatat & Antrean Dibuat',
        message: `${payload.nickname}: ${matchCount} match ditambahkan ke antrean FIFO.`,
      });
    },
    [settings.autoQueueFromDonation, notify]
  );

  const startQueueMatch = useCallback(
    (queueId: string) => {
      setQueue((prev) =>
        prev.map((item) =>
          item.id === queueId && item.status === 'MENUNGGU'
            ? { ...item, status: 'BERLANGSUNG' }
            : item
        )
      );
      notify({
        type: 'info',
        title: 'Match Dimulai',
        message: 'Status antrean diubah menjadi Berlangsung.',
      });
    },
    [notify]
  );

  const completeOneMatch = useCallback(
    (queueId: string) => {
      const target = queue.find((q) => q.id === queueId);
      if (!target || target.remainingMatches <= 0 || target.status === 'SELESAI') {
        notify({
          type: 'error',
          title: 'Tidak Dapat Menyelesaikan Match',
          message: 'Tidak ada sisa match pada antrean ini.',
        });
        return;
      }

      const nextCompleted = target.completedMatches + 1;
      const nextRemaining = target.totalMatches - nextCompleted;
      const isDone = nextRemaining === 0;

      setQueue((prev) =>
        prev.map((item) =>
          item.id === queueId
            ? {
                ...item,
                completedMatches: nextCompleted,
                remainingMatches: nextRemaining,
                status: isDone ? 'SELESAI' : 'BERLANGSUNG',
              }
            : item
        )
      );

      if (isDone) {
        setMatchHistory((prev) => [
          {
            id: `mh-${Date.now()}`,
            queueId,
            nickname: target.nickname,
            platform: target.platform,
            totalMatches: target.totalMatches,
            completedMatches: nextCompleted,
            completedAt: new Date().toISOString(),
            status: 'SELESAI',
          },
          ...prev,
        ]);
      }

      notify({
        type: 'success',
        title: isDone ? 'Seluruh Match Selesai' : '1 Match Diselesaikan',
        message: `${target.nickname}: ${nextCompleted}/${target.totalMatches} match selesai.`,
      });
    },
    [queue, notify]
  );

  const cancelQueueItem = useCallback(
    (queueId: string) => {
      const target = queue.find((q) => q.id === queueId);
      if (!target) return;

      setQueue((prev) =>
        prev.map((item) =>
          item.id === queueId ? { ...item, status: 'DIBATALKAN' } : item
        )
      );
      setMatchHistory((prev) => [
        {
          id: `mh-${Date.now()}`,
          queueId,
          nickname: target.nickname,
          platform: target.platform,
          totalMatches: target.totalMatches,
          completedMatches: target.completedMatches,
          completedAt: new Date().toISOString(),
          status: 'DIBATALKAN',
        },
        ...prev,
      ]);
      notify({
        type: 'info',
        title: 'Antrean Dibatalkan',
        message: `Antrean milik ${target.nickname} dipindahkan ke riwayat mabar.`,
      });
    },
    [queue, notify]
  );

  const toggleQueuePriority = useCallback(
    (queueId: string, makePriority: boolean) => {
      setQueue((prev) => {
        const maxOrder = prev
          .filter((q) => q.isPriority)
          .reduce((acc, q) => Math.max(acc, q.priorityOrder), 0);
        return prev.map((item) =>
          item.id === queueId
            ? {
                ...item,
                isPriority: makePriority,
                priorityOrder: makePriority ? maxOrder + 1 : 0,
              }
            : item
        );
      });
      notify({
        type: 'info',
        title: makePriority ? 'Prioritas Diaktifkan' : 'Prioritas Dinonaktifkan',
        message: 'Urutan antrean mabar diperbarui.',
      });
    },
    [notify]
  );

  const moveQueueOrder = useCallback(
    (queueId: string, direction: 'up' | 'down') => {
      setQueue((prev) => {
        const sorted = sortFifoQueue(prev);
        const index = sorted.findIndex((q) => q.id === queueId);
        if (index === -1) return prev;
        const swapIdx = direction === 'up' ? index - 1 : index + 1;
        if (swapIdx < 0 || swapIdx >= sorted.length) return prev;

        const current = sorted[index];
        const neighbor = sorted[swapIdx];
        if (current.isPriority !== neighbor.isPriority) {
          return prev;
        }

        // Tukar priorityOrder dan/atau queuedAt agar urutan manual stabil dalam kelompoknya
        return prev.map((item) => {
          if (item.id === current.id) {
            return {
              ...item,
              priorityOrder: neighbor.priorityOrder,
              queuedAt: neighbor.queuedAt,
            };
          }
          if (item.id === neighbor.id) {
            return {
              ...item,
              priorityOrder: current.priorityOrder,
              queuedAt: current.queuedAt,
            };
          }
          return item;
        });
      });
    },
    []
  );

  // --- Notifications ---
  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    notify({
      type: 'info',
      title: 'Semua Notifikasi Ditandai Dibaca',
    });
  }, [notify]);

  // --- Savings Goals (Target Tabungan / Wishlist) ---
  const addSavingsGoal = useCallback(
    (payload: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'>): string => {
      const id = `sg-${Date.now()}`;
      const now = new Date().toISOString();
      const newGoal: SavingsGoal = {
        ...payload,
        id,
        createdAt: now,
        updatedAt: now,
      };
      setSavingsGoals((prev) => [newGoal, ...prev]);
      setSavingsAuditLogs((prev) => [
        {
          id: `sal-${Date.now()}`,
          goalId: id,
          action: 'TARGET_DIBUAT',
          newAmount: payload.targetAmount,
          description: `Target "${payload.name}" dibuat dengan target ${formatRupiah(payload.targetAmount)}.`,
          createdAt: now,
        },
        ...prev,
      ]);
      notify({
        type: 'success',
        title: 'Target Tabungan Ditambahkan',
        message: `"${payload.name}" berhasil ditambahkan ke daftar wishlist.`,
      });
      return id;
    },
    [notify]
  );

  const updateSavingsGoal = useCallback(
    (
      goalId: string,
      payload: Partial<Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'>>
    ) => {
      const existing = savingsGoals.find((g) => g.id === goalId);
      if (!existing) return;
      const now = new Date().toISOString();
      const validSum = savingsContributions
        .filter((c) => c.goalId === goalId && c.status === 'VALID')
        .reduce((s, c) => s + c.amount, 0);

      const nextTargetAmount = payload.targetAmount ?? existing.targetAmount;
      let nextStatus = payload.status ?? existing.status;
      if (nextStatus === 'AKTIF' && nextTargetAmount > 0 && validSum >= nextTargetAmount) {
        nextStatus = 'TERCAPAI';
      }

      setSavingsGoals((prev) =>
        prev.map((g) =>
          g.id === goalId
            ? { ...g, ...payload, status: nextStatus, updatedAt: now }
            : g
        )
      );
      setSavingsAuditLogs((prev) => [
        {
          id: `sal-${Date.now()}`,
          goalId,
          action: 'TARGET_DIUBAH',
          previousAmount: existing.targetAmount,
          newAmount: nextTargetAmount,
          description: `Informasi target "${payload.name ?? existing.name}" diperbarui.`,
          createdAt: now,
        },
        ...prev,
      ]);
      notify({
        type: 'success',
        title: 'Target Tabungan Diperbarui',
        message: 'Perubahan target disimpan pada state lokal.',
      });
    },
    [savingsGoals, savingsContributions, notify]
  );

  const updateSavingsGoalStatus = useCallback(
    (goalId: string, nextStatus: SavingsGoalStatus) => {
      const existing = savingsGoals.find((g) => g.id === goalId);
      if (!existing) return;
      const now = new Date().toISOString();
      const totalAllocated = savingsAllocations
        .filter((a) => a.goalId === goalId)
        .reduce((s, a) => s + a.allocatedAmount, 0);

      const shouldReleaseAllocations =
        nextStatus === 'DIBATALKAN' || nextStatus === 'SELESAI';

      setSavingsGoals((prev) =>
        prev.map((g) =>
          g.id === goalId ? { ...g, status: nextStatus, updatedAt: now } : g
        )
      );

      if (shouldReleaseAllocations && totalAllocated > 0) {
        setSavingsAllocations((prev) =>
          prev.map((a) =>
            a.goalId === goalId ? { ...a, allocatedAmount: 0, updatedAt: now } : a
          )
        );
      }

      setSavingsAuditLogs((prev) => [
        ...(shouldReleaseAllocations && totalAllocated > 0
          ? [
              {
                id: `sal-rel-${Date.now()}`,
                goalId,
                action: 'ALOKASI_DILEPAS' as const,
                previousAmount: totalAllocated,
                newAmount: 0,
                description: `Alokasi dana ${formatRupiah(totalAllocated)} dilepaskan kembali ke saldo tersedia dompet.`,
                createdAt: now,
              },
            ]
          : []),
        {
          id: `sal-${Date.now() + 1}`,
          goalId,
          action: 'STATUS_DIUBAH' as const,
          description: `Status target "${existing.name}" diubah dari ${existing.status} menjadi ${nextStatus}.`,
          createdAt: now,
        },
        ...prev,
      ]);

      notify({
        type: 'info',
        title: `Status Target: ${nextStatus.replace('_', ' ')}`,
        message:
          shouldReleaseAllocations && totalAllocated > 0
            ? `Dana alokasi ${formatRupiah(totalAllocated)} kembali ke saldo tersedia.`
            : `Target "${existing.name}" diperbarui.`,
      });
    },
    [savingsGoals, savingsAllocations, notify]
  );

  const addSavingsContribution = useCallback(
    (payload: {
      goalId: string;
      walletId: string;
      amount: number;
      contributionDate: string;
      note?: string;
    }): boolean => {
      const goal = savingsGoals.find((g) => g.id === payload.goalId);
      if (!goal) return false;
      if (
        goal.status === 'DIBATALKAN' ||
        goal.status === 'SELESAI' ||
        goal.status === 'SUDAH_DIBELI'
      ) {
        notify({
          type: 'error',
          title: 'Target Sudah Ditutup',
          message: 'Tidak dapat menambah setoran ke target yang sudah selesai, dibeli, atau dibatalkan.',
        });
        return false;
      }

      if (payload.amount <= 0) {
        notify({
          type: 'error',
          title: 'Nominal Tidak Valid',
          message: 'Nominal setoran harus lebih besar dari Rp0.',
        });
        return false;
      }

      const wallet = wallets.find((w) => w.id === payload.walletId);
      if (!wallet || !wallet.isActive) {
        notify({
          type: 'error',
          title: 'Dompet Tidak Aktif',
          message: 'Pilih dompet yang berstatus aktif untuk alokasi tabungan.',
        });
        return false;
      }

      const available = getWalletAvailableBalance(payload.walletId);
      if (payload.amount > available) {
        notify({
          type: 'error',
          title: 'Saldo Tersedia Tidak Mencukupi',
          message: `Saldo tersedia ${wallet.name} saat ini ${formatRupiah(available)}. Alokasi tidak boleh melebihi saldo tersedia.`,
        });
        return false;
      }

      const now = new Date().toISOString();
      const contribId = `sc-${Date.now()}`;

      setSavingsContributions((prev) => [
        {
          id: contribId,
          goalId: payload.goalId,
          walletId: payload.walletId,
          amount: payload.amount,
          contributionDate: payload.contributionDate,
          note: payload.note,
          status: 'VALID',
          createdAt: now,
          updatedAt: now,
        },
        ...prev,
      ]);

      setSavingsAllocations((prev) => {
        const idx = prev.findIndex(
          (a) => a.goalId === payload.goalId && a.walletId === payload.walletId
        );
        if (idx >= 0) {
          return prev.map((a, i) =>
            i === idx
              ? {
                  ...a,
                  allocatedAmount: a.allocatedAmount + payload.amount,
                  updatedAt: now,
                }
              : a
          );
        }
        return [
          ...prev,
          {
            id: `sga-${Date.now()}`,
            goalId: payload.goalId,
            walletId: payload.walletId,
            allocatedAmount: payload.amount,
            createdAt: now,
            updatedAt: now,
          },
        ];
      });

      const prevValidSum = savingsContributions
        .filter((c) => c.goalId === payload.goalId && c.status === 'VALID')
        .reduce((s, c) => s + c.amount, 0);
      const nextValidSum = prevValidSum + payload.amount;
      const reachedNow = goal.status === 'AKTIF' && nextValidSum >= goal.targetAmount;

      if (!goal.linkedWalletIds.includes(payload.walletId) || reachedNow) {
        setSavingsGoals((prev) =>
          prev.map((g) => {
            if (g.id !== payload.goalId) return g;
            const nextLinked = g.linkedWalletIds.includes(payload.walletId)
              ? g.linkedWalletIds
              : [...g.linkedWalletIds, payload.walletId];
            return {
              ...g,
              linkedWalletIds: nextLinked,
              status: reachedNow ? 'TERCAPAI' : g.status,
              updatedAt: now,
            };
          })
        );
      }

      setSavingsAuditLogs((prev) => [
        ...(reachedNow
          ? [
              {
                id: `sal-ach-${Date.now()}`,
                goalId: payload.goalId,
                action: 'STATUS_DIUBAH' as const,
                description: `Target "${goal.name}" mencapai 100% (${formatRupiah(nextValidSum)}) dan berstatus Tercapai.`,
                createdAt: now,
              },
            ]
          : []),
        {
          id: `sal-${Date.now() + 1}`,
          goalId: payload.goalId,
          action: 'SETORAN_DITAMBAH' as const,
          walletId: payload.walletId,
          newAmount: payload.amount,
          description: `Menambahkan alokasi setoran ${formatRupiah(payload.amount)} dari dompet ${wallet.name}.`,
          createdAt: now,
        },
        ...prev,
      ]);

      if (reachedNow) {
        setNotifications((prev) => [
          {
            id: `ntf-${Date.now()}`,
            category: 'TARGET_TERCAPAI',
            title: `Target Tabungan Tercapai: ${goal.name}`,
            message: `Dana terkumpul mencapai ${formatRupiah(nextValidSum)}. Pilih tandai sudah dibeli, selesaikan, atau pertahankan dana.`,
            date: payload.contributionDate,
            isRead: false,
          },
          ...prev,
        ]);
        notify({
          type: 'success',
          title: `Target Tercapai: ${goal.name}`,
          message: `Dana dialokasikan dari ${wallet.name} tanpa mengurangi saldo aktual dompet.`,
        });
      } else {
        notify({
          type: 'success',
          title: 'Setoran Tabungan Dialokasikan',
          message: `${formatRupiah(payload.amount)} dari ${wallet.name} dicadangkan untuk "${goal.name}".`,
        });
      }

      return true;
    },
    [savingsGoals, savingsContributions, wallets, getWalletAvailableBalance, notify]
  );

  const editSavingsContribution = useCallback(
    (
      contributionId: string,
      payload: {
        walletId: string;
        amount: number;
        contributionDate: string;
        note?: string;
      }
    ): boolean => {
      const existing = savingsContributions.find((c) => c.id === contributionId);
      if (!existing || existing.status !== 'VALID') {
        notify({
          type: 'error',
          title: 'Setoran Tidak Dapat Diedit',
          message: 'Setoran yang sudah dibatalkan tidak dapat diubah.',
        });
        return false;
      }
      if (payload.amount <= 0) {
        notify({
          type: 'error',
          title: 'Nominal Tidak Valid',
          message: 'Nominal setoran harus lebih besar dari Rp0.',
        });
        return false;
      }

      const nextWallet = wallets.find((w) => w.id === payload.walletId);
      if (!nextWallet || !nextWallet.isActive) {
        notify({
          type: 'error',
          title: 'Dompet Tidak Aktif',
          message: 'Pilih dompet yang berstatus aktif.',
        });
        return false;
      }

      const availableOnNext = getWalletAvailableBalance(payload.walletId);
      const maxAllowed =
        payload.walletId === existing.walletId
          ? availableOnNext + existing.amount
          : availableOnNext;

      if (payload.amount > maxAllowed) {
        notify({
          type: 'error',
          title: 'Saldo Tersedia Tidak Mencukupi',
          message: `Batas maksimal alokasi pada ${nextWallet.name} adalah ${formatRupiah(maxAllowed)}.`,
        });
        return false;
      }

      const goal = savingsGoals.find((g) => g.id === existing.goalId);
      if (!goal) return false;
      const now = new Date().toISOString();

      setSavingsContributions((prev) =>
        prev.map((c) =>
          c.id === contributionId
            ? {
                ...c,
                walletId: payload.walletId,
                amount: payload.amount,
                contributionDate: payload.contributionDate,
                note: payload.note,
                updatedAt: now,
              }
            : c
        )
      );

      setSavingsAllocations((prev) => {
        let updated = prev.map((a) => {
          if (a.goalId === existing.goalId && a.walletId === existing.walletId) {
            return {
              ...a,
              allocatedAmount: Math.max(0, a.allocatedAmount - existing.amount),
              updatedAt: now,
            };
          }
          return a;
        });
        const targetIdx = updated.findIndex(
          (a) => a.goalId === existing.goalId && a.walletId === payload.walletId
        );
        if (targetIdx >= 0) {
          updated = updated.map((a, i) =>
            i === targetIdx
              ? {
                  ...a,
                  allocatedAmount: a.allocatedAmount + payload.amount,
                  updatedAt: now,
                }
              : a
          );
        } else {
          updated = [
            ...updated,
            {
              id: `sga-${Date.now()}`,
              goalId: existing.goalId,
              walletId: payload.walletId,
              allocatedAmount: payload.amount,
              createdAt: now,
              updatedAt: now,
            },
          ];
        }
        return updated;
      });

      const nextTotalValid = savingsContributions
        .filter((c) => c.goalId === existing.goalId && c.status === 'VALID')
        .reduce(
          (s, c) => s + (c.id === contributionId ? payload.amount : c.amount),
          0
        );
      const reachedNow = goal.status === 'AKTIF' && nextTotalValid >= goal.targetAmount;
      const droppedBelow = goal.status === 'TERCAPAI' && nextTotalValid < goal.targetAmount;

      if (reachedNow || droppedBelow) {
        setSavingsGoals((prev) =>
          prev.map((g) =>
            g.id === existing.goalId
              ? { ...g, status: reachedNow ? 'TERCAPAI' : 'AKTIF', updatedAt: now }
              : g
          )
        );
      }

      setSavingsAuditLogs((prev) => [
        {
          id: `sal-${Date.now()}`,
          goalId: existing.goalId,
          action: 'SETORAN_DIUBAH',
          walletId: payload.walletId,
          previousAmount: existing.amount,
          newAmount: payload.amount,
          description: `Setoran diubah dari ${formatRupiah(existing.amount)} (${getWalletName(existing.walletId)}) menjadi ${formatRupiah(payload.amount)} (${nextWallet.name}).`,
          createdAt: now,
        },
        ...prev,
      ]);

      notify({
        type: 'success',
        title: 'Setoran Diperbarui & Diaudit',
        message: 'Alokasi dana dompet dan log audit diperbarui.',
      });
      return true;
    },
    [
      savingsContributions,
      savingsGoals,
      wallets,
      getWalletAvailableBalance,
      getWalletName,
      notify,
    ]
  );

  const cancelSavingsContribution = useCallback(
    (contributionId: string): boolean => {
      const existing = savingsContributions.find((c) => c.id === contributionId);
      if (!existing || existing.status === 'DIBATALKAN') {
        notify({
          type: 'error',
          title: 'Setoran Sudah Dibatalkan',
          message: 'Riwayat setoran tetap dipertahankan untuk keperluan audit.',
        });
        return false;
      }

      const goal = savingsGoals.find((g) => g.id === existing.goalId);
      if (!goal) return false;
      const now = new Date().toISOString();

      setSavingsContributions((prev) =>
        prev.map((c) =>
          c.id === contributionId
            ? { ...c, status: 'DIBATALKAN', updatedAt: now }
            : c
        )
      );

      setSavingsAllocations((prev) =>
        prev.map((a) =>
          a.goalId === existing.goalId && a.walletId === existing.walletId
            ? {
                ...a,
                allocatedAmount: Math.max(0, a.allocatedAmount - existing.amount),
                updatedAt: now,
              }
            : a
        )
      );

      const nextValidSum = savingsContributions
        .filter(
          (c) =>
            c.goalId === existing.goalId &&
            c.status === 'VALID' &&
            c.id !== contributionId
        )
        .reduce((s, c) => s + c.amount, 0);

      if (goal.status === 'TERCAPAI' && nextValidSum < goal.targetAmount) {
        setSavingsGoals((prev) =>
          prev.map((g) =>
            g.id === goal.id ? { ...g, status: 'AKTIF', updatedAt: now } : g
          )
        );
      }

      setSavingsAuditLogs((prev) => [
        {
          id: `sal-${Date.now()}`,
          goalId: existing.goalId,
          action: 'SETORAN_DIBATALKAN',
          walletId: existing.walletId,
          previousAmount: existing.amount,
          newAmount: 0,
          description: `Setoran ${formatRupiah(existing.amount)} pada ${getWalletName(existing.walletId)} dibatalkan; alokasi dikembalikan ke saldo tersedia.`,
          createdAt: now,
        },
        ...prev,
      ]);

      notify({
        type: 'info',
        title: 'Setoran Dibatalkan',
        message: `Dana ${formatRupiah(existing.amount)} dikembalikan ke saldo tersedia ${getWalletName(existing.walletId)} tanpa menghapus riwayat.`,
      });
      return true;
    },
    [savingsContributions, savingsGoals, getWalletName, notify]
  );

  const markGoalAsPurchased = useCallback(
    (
      goalId: string,
      payload: {
        title: string;
        category: NonRecurringCategory;
        purchaseDate: string;
        actualAmount: number;
        paymentMode: 'ALLOCATED' | 'SINGLE_WALLET';
        walletId?: string;
        topUpWalletId?: string;
        notes?: string;
      }
    ): boolean => {
      const goal = savingsGoals.find((g) => g.id === goalId);
      if (!goal) return false;
      if (payload.actualAmount <= 0) {
        notify({
          type: 'error',
          title: 'Nominal Pembelian Tidak Valid',
          message: 'Nominal aktual pembelian harus lebih besar dari Rp0.',
        });
        return false;
      }

      const goalAllocs = savingsAllocations.filter(
        (a) => a.goalId === goalId && a.allocatedAmount > 0
      );
      const totalAllocated = goalAllocs.reduce((s, a) => s + a.allocatedAmount, 0);
      const now = new Date().toISOString();

      const walletDeductions = new Map<string, number>();

      if (payload.paymentMode === 'SINGLE_WALLET') {
        const payWalletId = payload.walletId ?? '';
        const payWallet = wallets.find((w) => w.id === payWalletId);
        if (!payWallet || !payWallet.isActive) {
          notify({
            type: 'error',
            title: 'Dompet Pembayaran Tidak Valid',
            message: 'Pilih dompet aktif untuk mencatat transaksi pembelian.',
          });
          return false;
        }
        const thisGoalAllocOnWallet =
          goalAllocs.find((a) => a.walletId === payWalletId)?.allocatedAmount ?? 0;
        const maxSpendable =
          getWalletAvailableBalance(payWalletId) + thisGoalAllocOnWallet;
        if (payload.actualAmount > maxSpendable) {
          notify({
            type: 'error',
            title: 'Saldo Dompet Tidak Mencukupi',
            message: `Saldo yang dapat digunakan pada ${payWallet.name} adalah ${formatRupiah(maxSpendable)}.`,
          });
          return false;
        }
        walletDeductions.set(payWalletId, payload.actualAmount);
      } else {
        let remainingToPay = payload.actualAmount;
        for (const alloc of goalAllocs) {
          if (remainingToPay <= 0) break;
          const take = Math.min(alloc.allocatedAmount, remainingToPay);
          const w = wallets.find((item) => item.id === alloc.walletId);
          if (!w || w.currentBalance < take) {
            notify({
              type: 'error',
              title: 'Saldo Dompet Tidak Mencukupi',
              message: `Saldo aktual dompet ${w?.name ?? ''} kurang dari alokasi.`,
            });
            return false;
          }
          if (take > 0) {
            walletDeductions.set(
              alloc.walletId,
              (walletDeductions.get(alloc.walletId) ?? 0) + take
            );
            remainingToPay -= take;
          }
        }
        if (remainingToPay > 0) {
          const extraWalletId = payload.topUpWalletId || wallets.find((w) => w.isActive)?.id || '';
          const extraWallet = wallets.find((w) => w.id === extraWalletId);
          const extraAvail = getWalletAvailableBalance(extraWalletId);
          if (!extraWallet || !extraWallet.isActive || extraAvail < remainingToPay) {
            notify({
              type: 'error',
              title: 'Kekurangan Dana Pembelian',
              message: `Nominal pembelian melebihi alokasi target sebesar ${formatRupiah(remainingToPay)} dan saldo tersedia dompet tambahan tidak mencukupi.`,
            });
            return false;
          }
          walletDeductions.set(
            extraWalletId,
            (walletDeductions.get(extraWalletId) ?? 0) + remainingToPay
          );
        }
      }

      // 1. Catat transaksi pengeluaran nyata (sekali saja, tanpa double deduction)
      const newExpenses: ExpenseRecord[] = [];
      let idx = 0;
      walletDeductions.forEach((amt, wid) => {
        idx += 1;
        newExpenses.push({
          id: `exp-buy-${Date.now()}-${idx}`,
          title:
            walletDeductions.size > 1
              ? `${payload.title} (${getWalletName(wid)})`
              : payload.title,
          kind: 'TIDAK_RUTIN',
          category: payload.category,
          amount: amt,
          date: payload.purchaseDate,
          status: 'LUNAS',
          walletId: wid,
          notes:
            payload.notes ||
            `Pembelian dari Target Tabungan "${goal.name}" (alokasi dilepas otomatis)`,
        });
      });

      setExpenses((prev) => [...newExpenses, ...prev]);

      // 2. Kurangi saldo aktual dompet sesuai pengeluaran aktual (1x)
      setWallets((prev) =>
        prev.map((w) => {
          const deduction = walletDeductions.get(w.id) ?? 0;
          return deduction > 0
            ? { ...w, currentBalance: w.currentBalance - deduction }
            : w;
        })
      );

      // 3. Kurangi/lepaskan seluruh alokasi target ini agar sisa dana kembali ke saldo tersedia
      setSavingsAllocations((prev) =>
        prev.map((a) =>
          a.goalId === goalId ? { ...a, allocatedAmount: 0, updatedAt: now } : a
        )
      );

      // 4. Tandai target SUDAH_DIBELI + simpan referensi transaksi pembelian
      const primaryExpenseId = newExpenses[0]?.id;
      setSavingsGoals((prev) =>
        prev.map((g) =>
          g.id === goalId
            ? {
                ...g,
                status: 'SUDAH_DIBELI',
                purchasedExpenseId: primaryExpenseId,
                updatedAt: now,
              }
            : g
        )
      );

      const surplusReturned = Math.max(0, totalAllocated - payload.actualAmount);
      setSavingsAuditLogs((prev) => [
        {
          id: `sal-${Date.now()}`,
          goalId,
          action: 'BARANG_DIBELI',
          previousAmount: totalAllocated,
          newAmount: payload.actualAmount,
          description: `Target "${goal.name}" dibeli senilai ${formatRupiah(payload.actualAmount)} (dicatat ke Pengeluaran).${surplusReturned > 0 ? ` Sisa alokasi ${formatRupiah(surplusReturned)} kembali ke saldo tersedia.` : ''}`,
          createdAt: now,
        },
        ...prev,
      ]);

      notify({
        type: 'success',
        title: 'Pembelian Dicatat & Target Selesai',
        message:
          surplusReturned > 0
            ? `Pengeluaran ${formatRupiah(payload.actualAmount)} dicatat. Sisa alokasi ${formatRupiah(surplusReturned)} kembali tersedia.`
            : `Pengeluaran ${formatRupiah(payload.actualAmount)} berhasil dicatat tanpa pengurangan ganda.`,
      });
      return true;
    },
    [
      savingsGoals,
      savingsAllocations,
      wallets,
      getWalletAvailableBalance,
      getWalletName,
      notify,
    ]
  );

  const getSavingsGoalDeletionImpact = useCallback(
    (goalId: string) => {
      const goal = savingsGoals.find((g) => g.id === goalId);
      if (!goal) return null;
      const contribs = savingsContributions.filter((c) => c.goalId === goalId);
      const validContribs = contribs.filter((c) => c.status === 'VALID');
      const allocatedTotal = savingsAllocations
        .filter((a) => a.goalId === goalId)
        .reduce((s, a) => s + a.allocatedAmount, 0);
      const hasPurchaseTransaction =
        Boolean(goal.purchasedExpenseId) || goal.status === 'SUDAH_DIBELI';
      const canPermanentDelete = contribs.length === 0 && !hasPurchaseTransaction;

      let balanceImpactMessage = '';
      if (canPermanentDelete) {
        balanceImpactMessage =
          'Tidak ada dampak terhadap saldo aktual maupun saldo tersedia dompet. Target belum memiliki setoran atau transaksi pembelian dan akan dihapus permanen.';
      } else if (hasPurchaseTransaction) {
        balanceImpactMessage =
          'Target akan diarsipkan. Saldo dompet tidak berubah dan hubungan dengan transaksi pengeluaran pembelian tetap dipertahankan.';
      } else if (allocatedTotal > 0) {
        balanceImpactMessage = `Alokasi dana aktif sebesar ${formatRupiah(allocatedTotal)} akan dilepaskan dan kembali ke saldo tersedia dompet. Saldo aktual dompet tidak berubah dan riwayat setoran tetap tersimpan.`;
      } else {
        balanceImpactMessage =
          'Target akan diarsipkan (soft delete). Seluruh riwayat setoran tetap dipertahankan dan saldo dompet tidak berubah.';
      }

      return {
        canPermanentDelete,
        contributionCount: contribs.length,
        validContributionCount: validContribs.length,
        allocatedTotal,
        hasPurchaseTransaction,
        balanceImpactMessage,
      };
    },
    [savingsGoals, savingsContributions, savingsAllocations]
  );

  const deleteOrArchiveSavingsGoal = useCallback(
    (goalId: string, reason: string): boolean => {
      const goal = savingsGoals.find((g) => g.id === goalId && !g.isDeleted);
      const impact = getSavingsGoalDeletionImpact(goalId);
      if (!goal || !impact) return false;

      const trimmedReason = reason.trim();
      if (trimmedReason.length < 3) {
        notify({
          type: 'error',
          title: 'Alasan Penghapusan Wajib Diisi',
          message: 'Tuliskan alasan penghapusan minimal 3 karakter.',
        });
        return false;
      }

      const now = new Date().toISOString();

      if (impact.canPermanentDelete) {
        setSavingsGoals((prev) => prev.filter((g) => g.id !== goalId));
        setSavingsAllocations((prev) => prev.filter((a) => a.goalId !== goalId));
        setSavingsAuditLogs((prev) => [
          {
            id: `sal-${Date.now()}`,
            goalId,
            action: 'TARGET_DIHAPUS',
            previousAmount: goal.targetAmount,
            newAmount: 0,
            description: `Target "${goal.name}" dihapus permanen (0 setoran). Alasan: ${trimmedReason}`,
            createdAt: now,
          },
          ...prev,
        ]);
        notify({
          type: 'info',
          title: 'Target Dihapus Permanen',
          message: `"${goal.name}" dihapus permanen karena belum memiliki setoran.`,
        });
        return true;
      }

      // Soft delete -> lepaskan alokasi aktif, pertahankan riwayat setoran & relasi pembelian
      if (impact.allocatedTotal > 0) {
        setSavingsAllocations((prev) =>
          prev.map((a) =>
            a.goalId === goalId ? { ...a, allocatedAmount: 0, updatedAt: now } : a
          )
        );
      }

      setSavingsGoals((prev) =>
        prev.map((g) =>
          g.id === goalId
            ? {
                ...g,
                previousStatus: g.status === 'DIARSIPKAN' ? g.previousStatus ?? 'AKTIF' : g.status,
                status: 'DIARSIPKAN',
                isDeleted: true,
                deletedAt: now,
                deleteReason: trimmedReason,
                updatedAt: now,
              }
            : g
        )
      );

      setSavingsAuditLogs((prev) => [
        ...(impact.allocatedTotal > 0
          ? [
              {
                id: `sal-rel-${Date.now()}`,
                goalId,
                action: 'ALOKASI_DILEPAS' as const,
                previousAmount: impact.allocatedTotal,
                newAmount: 0,
                description: `Alokasi aktif ${formatRupiah(impact.allocatedTotal)} dilepaskan kembali ke saldo tersedia sebelum pengarsipan.`,
                createdAt: now,
              },
            ]
          : []),
        {
          id: `sal-${Date.now() + 1}`,
          goalId,
          action: 'TARGET_DIARSIPKAN' as const,
          previousAmount: impact.allocatedTotal,
          newAmount: 0,
          description: `Target "${goal.name}" diarsipkan (${impact.contributionCount} riwayat setoran dipertahankan). Alasan: ${trimmedReason}`,
          createdAt: now,
        },
        ...prev,
      ]);

      notify({
        type: 'info',
        title: 'Target Tabungan Diarsipkan',
        message:
          impact.allocatedTotal > 0
            ? `"${goal.name}" diarsipkan dan ${formatRupiah(impact.allocatedTotal)} kembali ke saldo tersedia.`
            : `"${goal.name}" dipindahkan ke Arsip tanpa menghapus riwayat keuangan.`,
      });
      return true;
    },
    [savingsGoals, getSavingsGoalDeletionImpact, notify]
  );

  const restoreSavingsGoal = useCallback(
    (goalId: string): boolean => {
      const goal = savingsGoals.find(
        (g) => g.id === goalId && (g.isDeleted || g.status === 'DIARSIPKAN')
      );
      if (!goal) return false;

      const restoredStatus: SavingsGoalStatus =
        goal.previousStatus && goal.previousStatus !== 'DIARSIPKAN'
          ? goal.previousStatus
          : 'AKTIF';
      const needsActiveReservation =
        restoredStatus === 'AKTIF' ||
        restoredStatus === 'TERCAPAI' ||
        restoredStatus === 'DITUNDA';

      const validContribs = savingsContributions.filter(
        (c) => c.goalId === goalId && c.status === 'VALID'
      );
      const requiredByWallet = new Map<string, number>();
      if (needsActiveReservation) {
        validContribs.forEach((c) => {
          requiredByWallet.set(
            c.walletId,
            (requiredByWallet.get(c.walletId) ?? 0) + c.amount
          );
        });
      }

      // Validasi saldo tersedia & status aktif dompet sebelum memulihkan alokasi
      for (const [wid, requiredAmt] of requiredByWallet.entries()) {
        const wallet = wallets.find((w) => w.id === wid);
        if (!wallet || !wallet.isActive) {
          notify({
            type: 'error',
            title: 'Pemulihan Target Ditolak',
            message: `Dompet sumber "${wallet?.name ?? wid}" berstatus nonaktif sehingga alokasi ${formatRupiah(requiredAmt)} tidak dapat dicadangkan kembali.`,
          });
          return false;
        }
        const available = getWalletAvailableBalance(wid);
        if (available < requiredAmt) {
          notify({
            type: 'error',
            title: 'Saldo Tersedia Tidak Mencukupi untuk Pemulihan',
            message: `Target membutuhkan alokasi ulang ${formatRupiah(requiredAmt)} di ${wallet.name}, namun saldo tersedia hanya ${formatRupiah(available)}.`,
          });
          return false;
        }
      }

      const now = new Date().toISOString();

      if (needsActiveReservation && requiredByWallet.size > 0) {
        setSavingsAllocations((prev) => {
          const next = prev.map((a) => {
            if (a.goalId !== goalId) return a;
            const req = requiredByWallet.get(a.walletId) ?? 0;
            return { ...a, allocatedAmount: req, updatedAt: now };
          });
          requiredByWallet.forEach((req, wid) => {
            if (!next.some((a) => a.goalId === goalId && a.walletId === wid)) {
              next.push({
                id: `sga-${Date.now()}-${wid}`,
                goalId,
                walletId: wid,
                allocatedAmount: req,
                createdAt: now,
                updatedAt: now,
              });
            }
          });
          return next;
        });
      }

      setSavingsGoals((prev) =>
        prev.map((g) =>
          g.id === goalId
            ? {
                ...g,
                status: restoredStatus,
                isDeleted: false,
                deletedAt: undefined,
                deleteReason: undefined,
                previousStatus: undefined,
                updatedAt: now,
              }
            : g
        )
      );

      const totalReallocated = Array.from(requiredByWallet.values()).reduce(
        (s, n) => s + n,
        0
      );

      setSavingsAuditLogs((prev) => [
        {
          id: `sal-${Date.now()}`,
          goalId,
          action: 'TARGET_DIPULIHKAN',
          newAmount: totalReallocated,
          description: `Target "${goal.name}" dipulihkan dari arsip ke status ${restoredStatus}.${totalReallocated > 0 ? ` Alokasi ${formatRupiah(totalReallocated)} divalidasi dan dicadangkan kembali.` : ''}`,
          createdAt: now,
        },
        ...prev,
      ]);

      notify({
        type: 'success',
        title: 'Target Tabungan Dipulihkan',
        message:
          totalReallocated > 0
            ? `"${goal.name}" aktif kembali dan alokasi ${formatRupiah(totalReallocated)} dicadangkan.`
            : `"${goal.name}" berhasil dipulihkan dari Arsip.`,
      });
      return true;
    },
    [
      savingsGoals,
      savingsContributions,
      wallets,
      getWalletAvailableBalance,
      notify,
    ]
  );

  // --- Backup & Settings ---
  const runManualBackup = useCallback(
    (folderPath?: string) => {
      const now = new Date();
      const stamp = now.toISOString().slice(0, 16).replace(/[-:T]/g, '');
      const log: BackupRecord = {
        id: `bkp-${Date.now()}`,
        fileName: `fincop_manual_${stamp}.sql`,
        type: 'MANUAL',
        folderPath: folderPath || settings.autoBackupFolder,
        sizeLabel: '1,48 MB',
        createdAt: now.toISOString(),
        status: 'BERHASIL',
      };
      setBackupLogs((prev) => [log, ...prev]);
      notify({
        type: 'success',
        title: 'Simulasi Backup Berhasil',
        message: `File ${log.fileName} dibuat (simulasi UI).`,
      });
    },
    [settings.autoBackupFolder, notify]
  );

  const runSimulatedRestore = useCallback(
    (fileName: string) => {
      notify({
        type: 'success',
        title: 'Simulasi Restore Selesai',
        message: `Backup pengaman dibuat dan data dipulihkan dari ${fileName} (simulasi UI).`,
      });
    },
    [notify]
  );

  const updateSettings = useCallback(
    (next: Partial<AppSettingsState>) => {
      setSettings((prev) => ({ ...prev, ...next }));
      notify({
        type: 'success',
        title: 'Pengaturan Disimpan (Simulasi)',
        message: 'Preferensi aplikasi diperbarui pada state lokal.',
      });
    },
    [notify]
  );

  const resetPrototypeData = useCallback(() => {
    setWallets(INITIAL_WALLETS);
    setIncomes(INITIAL_INCOMES);
    setExpenses(INITIAL_EXPENSES);
    setTransfers(INITIAL_TRANSFERS);
    setDebts(INITIAL_DEBTS);
    setDonations(INITIAL_DONATIONS);
    setQueue(INITIAL_QUEUE);
    setMatchHistory(INITIAL_MATCH_HISTORY);
    setNotifications(INITIAL_NOTIFICATIONS);
    setBackupLogs(INITIAL_BACKUP_LOGS);
    setSettings(INITIAL_SETTINGS);
    setSavingsGoals(INITIAL_SAVINGS_GOALS);
    setSavingsAllocations(INITIAL_SAVINGS_ALLOCATIONS);
    setSavingsContributions(INITIAL_SAVINGS_CONTRIBUTIONS);
    setSavingsAuditLogs(INITIAL_SAVINGS_AUDIT_LOGS);
    setDebtAuditLogs(INITIAL_DEBT_AUDIT_LOGS);
    setCashLedger(INITIAL_CASH_LEDGER);
    notify({
      type: 'info',
      title: 'Data Dummy Direset',
      message: 'Seluruh data simulasi dikembalikan ke kondisi awal.',
    });
  }, [notify]);

  const sortedActiveQueue = useMemo(() => sortFifoQueue(queue), [queue]);

  const value: FincopContextValue = {
    wallets,
    incomes,
    expenses,
    transfers,
    debts,
    donations,
    queue,
    sortedActiveQueue,
    matchHistory,
    notifications,
    backupLogs,
    settings,
    savingsGoals,
    savingsAllocations,
    savingsContributions,
    savingsAuditLogs,
    debtAuditLogs,
    cashLedger,
    toasts,
    quickAddType,
    setQuickAddType,
    notify,
    dismissToast,
    getWalletName,
    getWalletAllocatedAmount,
    getWalletAvailableBalance,
    getGoalProgress,
    addWallet,
    updateWallet,
    addIncome,
    updateIncome,
    deleteIncome,
    addExpense,
    updateExpense,
    deleteExpense,
    markRecurringPaid,
    addTransfer,
    addDebt,
    addDebtPayment,
    cancelDebtPayment,
    getDebtDeletionImpact,
    deleteOrArchiveDebt,
    restoreDebt,
    addDonation,
    startQueueMatch,
    completeOneMatch,
    cancelQueueItem,
    toggleQueuePriority,
    moveQueueOrder,
    markNotificationRead,
    markAllNotificationsRead,
    addSavingsGoal,
    updateSavingsGoal,
    updateSavingsGoalStatus,
    addSavingsContribution,
    editSavingsContribution,
    cancelSavingsContribution,
    markGoalAsPurchased,
    getSavingsGoalDeletionImpact,
    deleteOrArchiveSavingsGoal,
    restoreSavingsGoal,
    runManualBackup,
    runSimulatedRestore,
    updateSettings,
    resetPrototypeData,
  };

  return <FincopContext.Provider value={value}>{children}</FincopContext.Provider>;
}

export function useFincopStore(): FincopContextValue {
  const ctx = useContext(FincopContext);
  if (!ctx) {
    throw new Error('useFincopStore harus dipanggil di dalam FincopStoreProvider');
  }
  return ctx;
}
