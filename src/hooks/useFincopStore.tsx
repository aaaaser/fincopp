import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  INITIAL_BACKUP_LOGS,
  INITIAL_DONATIONS,
  INITIAL_MATCH_HISTORY,
  INITIAL_NOTIFICATIONS,
  INITIAL_QUEUE,
  INITIAL_SETTINGS,
  INITIAL_TRANSFERS,
} from '../mock/seedData';
import {
  addDebtPaymentApi,
  addRunningDebtChargeApi,
  addRunningDebtPaymentApi,
  addSavingsContributionApi,
  cancelSavingsContributionApi,
  createDebtApi,
  createExpenseApi,
  createIncomeApi,
  createRecurringExpenseApi,
  createRunningDebtAccountApi,
  createSavingsGoalApi,
  createWalletApi,
  deleteExpenseApi,
  deleteIncomeApi,
  deleteOrArchiveDebtApi,
  deleteOrArchiveRunningDebtAccountApi,
  deleteOrArchiveSavingsGoalApi,
  deleteRecurringExpenseApi,
  deleteRecurringPaymentApi,
  editSavingsContributionApi,
  fetchDebtsData,
  fetchExpensesData,
  fetchIncomesData,
  fetchRunningDebtsData,
  fetchSavingsGoalsData,
  fetchWalletsAndCategories,
  payRecurringExpenseApi,
  purchaseSavingsGoalApi,
  restoreDebtApi,
  restoreRunningDebtAccountApi,
  restoreSavingsGoalApi,
  reverseDebtPaymentApi,
  reverseRunningDebtEntryApi,
  updateExpenseApi,
  updateIncomeApi,
  updateRecurringExpenseApi,
  updateRunningDebtAccountApi,
  updateSavingsGoalApi,
  updateSavingsGoalStatusApi,
  updateWalletApi,
} from '../services/apiClient';
import type {
  AppSettingsState,
  BackupRecord,
  CashLedgerEntry,
  DebtAuditLog,
  DebtKind,
  DebtRecord,
  DonationRecord,
  ExpenseCategoryOption,
  ExpenseRecord,
  IncomeCategoryOption,
  IncomeRecord,
  MatchHistoryRecord,
  MatchQueueItem,
  NonRecurringCategory,
  NotificationItem,
  RunningDebtAccount,
  RunningDebtAuditLog,
  RunningDebtDashboardSummary,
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
  incomeCategories: IncomeCategoryOption[];
  expenseCategories: ExpenseCategoryOption[];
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
  financeLoading: boolean;
  financeError: string | null;
  refreshFinanceData: () => Promise<void>;
  toasts: ToastMessage[];
  quickAddType: QuickAddAction | null;
  setQuickAddType: (action: QuickAddAction | null) => void;
  notify: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  getWalletName: (walletId: string) => string;
  getWalletAllocatedAmount: (walletId: string) => number;
  getWalletAvailableBalance: (walletId: string) => number;
  getGoalProgress: (goalId: string) => SavingsProgressSummary | null;

  // Wallets (MySQL)
  addWallet: (payload: Omit<Wallet, 'id' | 'currentBalance'>) => Promise<boolean>;
  updateWallet: (
    id: string,
    payload: Partial<Omit<Wallet, 'id' | 'initialBalance'>>
  ) => Promise<boolean>;

  // Incomes (MySQL)
  addIncome: (
    payload: Omit<IncomeRecord, 'id'> & { idempotencyKey?: string }
  ) => Promise<boolean>;
  updateIncome: (id: string, payload: Omit<IncomeRecord, 'id'>) => Promise<boolean>;
  deleteIncome: (id: string, reason?: string) => Promise<boolean>;

  // Expenses (MySQL)
  addExpense: (
    payload: Omit<ExpenseRecord, 'id'> & { idempotencyKey?: string }
  ) => Promise<boolean>;
  updateExpense: (id: string, payload: Omit<ExpenseRecord, 'id'>) => Promise<boolean>;
  deleteExpense: (id: string, reason?: string) => Promise<boolean>;
  markRecurringPaid: (
    expenseId: string,
    walletId: string,
    options?: { paidAt?: string; notes?: string; idempotencyKey?: string }
  ) => Promise<boolean>;

  // Transfers
  addTransfer: (payload: Omit<WalletTransfer, 'id' | 'status'>) => boolean;

  // Debts & Receivables (MySQL)
  addDebt: (payload: {
    kind: DebtKind;
    partyName: string;
    initialAmount: number;
    loanDate: string;
    dueDate: string;
    notes?: string;
  }) => Promise<boolean>;
  addDebtPayment: (
    debtId: string,
    payment: { date: string; amount: number; walletId: string; notes?: string }
  ) => Promise<boolean>;
  cancelDebtPayment: (
    debtId: string,
    paymentId: string,
    reason: string
  ) => Promise<boolean>;
  getDebtDeletionImpact: (debtId: string) => {
    canPermanentDelete: boolean;
    paymentCount: number;
    validPaymentCount: number;
    totalPaidValid: number;
    hasFinancialHistory: boolean;
    balanceImpactMessage: string;
  } | null;
  deleteOrArchiveDebt: (debtId: string, reason: string) => Promise<boolean>;
  restoreDebt: (debtId: string) => Promise<boolean>;

  // Running Debts / Utang Warung Berjalan (MySQL)
  runningDebtAccounts: RunningDebtAccount[];
  runningDebtAuditLogs: RunningDebtAuditLog[];
  runningDebtSummary: RunningDebtDashboardSummary;
  addRunningDebtAccount: (payload: {
    storeName: string;
    ownerName?: string;
    phoneNumber?: string;
    address?: string;
    initialBalance: number;
    startDate: string;
    dueDate?: string;
    notes?: string;
  }) => Promise<boolean>;
  updateRunningDebtAccount: (
    accountId: string,
    payload: {
      storeName?: string;
      ownerName?: string;
      phoneNumber?: string;
      address?: string;
      initialBalance?: number;
      startDate?: string;
      dueDate?: string | null;
      notes?: string;
    }
  ) => Promise<boolean>;
  addRunningDebtCharge: (
    accountId: string,
    payload: {
      transactionDate: string;
      description: string;
      amount: number;
      notes?: string;
      idempotencyKey?: string;
    }
  ) => Promise<boolean>;
  addRunningDebtPayment: (
    accountId: string,
    payload: {
      transactionDate: string;
      amount: number;
      walletId: string;
      notes?: string;
      idempotencyKey?: string;
    }
  ) => Promise<boolean>;
  reverseRunningDebtEntry: (entryId: string, reason: string) => Promise<boolean>;
  getRunningDebtDeletionImpact: (accountId: string) => {
    canPermanentDelete: boolean;
    entryCount: number;
    validEntryCount: number;
    currentBalance: number;
    balanceImpactMessage: string;
  } | null;
  deleteOrArchiveRunningDebtAccount: (accountId: string, reason: string) => Promise<boolean>;
  restoreRunningDebtAccount: (accountId: string) => Promise<boolean>;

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

  // Savings Goals (Target Tabungan / Wishlist — MySQL)
  addSavingsGoal: (
    payload: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<string | null>;
  updateSavingsGoal: (
    goalId: string,
    payload: Partial<Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'>>
  ) => Promise<boolean>;
  updateSavingsGoalStatus: (
    goalId: string,
    nextStatus: SavingsGoalStatus
  ) => Promise<boolean>;
  addSavingsContribution: (payload: {
    goalId: string;
    walletId: string;
    amount: number;
    contributionDate: string;
    note?: string;
  }) => Promise<boolean>;
  editSavingsContribution: (
    contributionId: string,
    payload: {
      walletId: string;
      amount: number;
      contributionDate: string;
      note?: string;
    }
  ) => Promise<boolean>;
  cancelSavingsContribution: (contributionId: string) => Promise<boolean>;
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
  ) => Promise<boolean>;
  getSavingsGoalDeletionImpact: (goalId: string) => {
    canPermanentDelete: boolean;
    contributionCount: number;
    validContributionCount: number;
    allocatedTotal: number;
    hasPurchaseTransaction: boolean;
    balanceImpactMessage: string;
  } | null;
  deleteOrArchiveSavingsGoal: (goalId: string, reason: string) => Promise<boolean>;
  restoreSavingsGoal: (goalId: string) => Promise<boolean>;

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

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function FincopStoreProvider({ children }: { children: ReactNode }) {
  // State persisten dari MySQL (TIDAK pernah di-seed ulang dengan mock data)
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [incomeCategories, setIncomeCategories] = useState<IncomeCategoryOption[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategoryOption[]>([]);
  const [incomes, setIncomes] = useState<IncomeRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [debts, setDebts] = useState<DebtRecord[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [savingsAllocations, setSavingsAllocations] = useState<SavingsGoalAllocation[]>([]);
  const [savingsContributions, setSavingsContributions] = useState<SavingsContribution[]>([]);
  const [savingsAuditLogs, setSavingsAuditLogs] = useState<SavingsAuditLog[]>([]);
  const [debtAuditLogs, setDebtAuditLogs] = useState<DebtAuditLog[]>([]);
  const [runningDebtAccounts, setRunningDebtAccounts] = useState<RunningDebtAccount[]>([]);
  const [runningDebtAuditLogs, setRunningDebtAuditLogs] = useState<RunningDebtAuditLog[]>([]);
  const [runningDebtSummary, setRunningDebtSummary] = useState<RunningDebtDashboardSummary>({
    monthPrefix: new Date().toISOString().slice(0, 7),
    totalRunningDebt: 0,
    activeAccountCount: 0,
    monthlyCharged: 0,
    monthlyPaid: 0,
    largestAccount: null,
  });
  const [cashLedger, setCashLedger] = useState<CashLedgerEntry[]>([]);
  const [financeLoading, setFinanceLoading] = useState<boolean>(true);
  const [financeError, setFinanceError] = useState<string | null>(null);

  // State modul lain (tidak diubah untuk menjaga cakupan)
  const [transfers, setTransfers] = useState<WalletTransfer[]>(INITIAL_TRANSFERS);
  const [donations, setDonations] = useState<DonationRecord[]>(INITIAL_DONATIONS);
  const [queue, setQueue] = useState<MatchQueueItem[]>(INITIAL_QUEUE);
  const [matchHistory, setMatchHistory] = useState<MatchHistoryRecord[]>(INITIAL_MATCH_HISTORY);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [backupLogs, setBackupLogs] = useState<BackupRecord[]>(INITIAL_BACKUP_LOGS);
  const [settings, setSettings] = useState<AppSettingsState>(INITIAL_SETTINGS);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [quickAddType, setQuickAddType] = useState<QuickAddAction | null>(null);

  const notify = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, ...toast }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const refreshFinanceData = useCallback(async () => {
    setFinanceLoading(true);
    try {
      const currentMonth = new Date().toISOString().slice(0, 7);
      const [
        walletsRes,
        incomesRes,
        expensesRes,
        savingsRes,
        debtsRes,
        runningDebtsRes,
      ] = await Promise.allSettled([
        fetchWalletsAndCategories(),
        fetchIncomesData(),
        fetchExpensesData(),
        fetchSavingsGoalsData(true),
        fetchDebtsData(true),
        fetchRunningDebtsData(true, currentMonth),
      ]);

      const errors: string[] = [];
      const collectedLedger: CashLedgerEntry[] = [];

      if (walletsRes.status === 'fulfilled') {
        setWallets(walletsRes.value.wallets);
        if (expensesRes.status !== 'fulfilled') {
          setExpenseCategories(walletsRes.value.expenseCategories);
        }
      } else {
        errors.push(getErrorMessage(walletsRes.reason, 'Gagal memuat dompet.'));
      }

      if (incomesRes.status === 'fulfilled') {
        setIncomes(incomesRes.value.incomes);
        setIncomeCategories(incomesRes.value.incomeCategories);
        collectedLedger.push(...incomesRes.value.cashLedger);
      } else {
        setIncomes([]);
        errors.push(getErrorMessage(incomesRes.reason, 'Gagal memuat data pemasukan dari MySQL.'));
      }

      if (expensesRes.status === 'fulfilled') {
        setExpenses(expensesRes.value.expenses);
        setExpenseCategories(expensesRes.value.expenseCategories);
        collectedLedger.push(...expensesRes.value.cashLedger);
      } else {
        setExpenses([]);
        errors.push(
          getErrorMessage(expensesRes.reason, 'Gagal memuat data pengeluaran dari MySQL.')
        );
      }

      if (savingsRes.status === 'fulfilled') {
        setSavingsGoals(savingsRes.value.goals);
        setSavingsAllocations(savingsRes.value.allocations);
        setSavingsContributions(savingsRes.value.contributions);
        setSavingsAuditLogs(savingsRes.value.auditLogs);
      } else {
        errors.push(getErrorMessage(savingsRes.reason, 'Gagal memuat target tabungan.'));
      }

      if (debtsRes.status === 'fulfilled') {
        setDebts(debtsRes.value.debts);
        setDebtAuditLogs(debtsRes.value.auditLogs);
        collectedLedger.push(...debtsRes.value.cashLedger);
      } else {
        errors.push(getErrorMessage(debtsRes.reason, 'Gagal memuat utang/piutang.'));
      }

      if (runningDebtsRes.status === 'fulfilled') {
        setRunningDebtAccounts(runningDebtsRes.value.accounts);
        setRunningDebtAuditLogs(runningDebtsRes.value.auditLogs);
        setRunningDebtSummary(runningDebtsRes.value.summary);
        collectedLedger.push(...runningDebtsRes.value.cashLedger);
      } else {
        errors.push(getErrorMessage(runningDebtsRes.reason, 'Gagal memuat utang berjalan.'));
      }

      setCashLedger(collectedLedger);
      setFinanceError(errors.length > 0 ? errors[0] : null);
    } finally {
      setFinanceLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshFinanceData();
  }, [refreshFinanceData]);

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

  // --- Wallets (MySQL) ---
  const addWallet = useCallback(
    async (payload: Omit<Wallet, 'id' | 'currentBalance'>): Promise<boolean> => {
      try {
        await createWalletApi({
          name: payload.name,
          type: payload.type,
          initialBalance: payload.initialBalance,
          description: payload.description,
          isActive: payload.isActive,
        });
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Dompet Ditambahkan',
          message: `Dompet ${payload.name} berhasil disimpan ke MySQL.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Menambah Dompet',
          message: getErrorMessage(error, 'Tidak dapat menyimpan dompet ke database.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
  );

  const updateWallet = useCallback(
    async (
      id: string,
      payload: Partial<Omit<Wallet, 'id' | 'initialBalance'>>
    ): Promise<boolean> => {
      try {
        await updateWalletApi(id, {
          name: payload.name,
          type: payload.type,
          description: payload.description,
          isActive: payload.isActive,
        });
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Dompet Diperbarui',
          message: 'Perubahan dompet berhasil disimpan ke MySQL.',
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Memperbarui Dompet',
          message: getErrorMessage(error, 'Tidak dapat memperbarui dompet di database.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
  );

  // --- Incomes (MySQL) ---
  const addIncome = useCallback(
    async (payload: Omit<IncomeRecord, 'id'> & { idempotencyKey?: string }): Promise<boolean> => {
      try {
        await createIncomeApi({
          transactionDate: payload.date,
          title: payload.title,
          categoryId: payload.categoryId,
          categoryName: payload.category,
          walletId: payload.walletId,
          amount: payload.amount,
          source: payload.source,
          notes: payload.notes,
          idempotencyKey: payload.idempotencyKey,
        });
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Pemasukan Dicatat',
          message: `${payload.title} berhasil disimpan ke MySQL dan saldo ${getWalletName(payload.walletId)} diperbarui.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Menyimpan Pemasukan',
          message: getErrorMessage(error, 'Tidak dapat menyimpan pemasukan ke database MySQL.'),
        });
        return false;
      }
    },
    [getWalletName, notify, refreshFinanceData]
  );

  const updateIncome = useCallback(
    async (id: string, payload: Omit<IncomeRecord, 'id'>): Promise<boolean> => {
      try {
        await updateIncomeApi(id, {
          transactionDate: payload.date,
          title: payload.title,
          categoryId: payload.categoryId,
          categoryName: payload.category,
          walletId: payload.walletId,
          amount: payload.amount,
          source: payload.source,
          notes: payload.notes,
        });
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Pemasukan Diperbarui',
          message: `Perubahan pada "${payload.title}" disimpan ke MySQL dan saldo dompet disinkronkan.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Memperbarui Pemasukan',
          message: getErrorMessage(error, 'Perubahan pemasukan gagal disimpan ke MySQL.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
  );

  const deleteIncome = useCallback(
    async (id: string, reason?: string): Promise<boolean> => {
      const existing = incomes.find((i) => i.id === id);
      try {
        const result = await deleteIncomeApi(id, reason);
        await refreshFinanceData();
        notify({
          type: 'info',
          title: 'Pemasukan Dibatalkan',
          message: result.message || `Catatan "${existing?.title ?? id}" dibatalkan di MySQL.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Menghapus Pemasukan',
          message: getErrorMessage(error, 'Penghapusan pemasukan gagal diproses di MySQL.'),
        });
        return false;
      }
    },
    [incomes, notify, refreshFinanceData]
  );

  // --- Expenses (MySQL) ---
  const addExpense = useCallback(
    async (payload: Omit<ExpenseRecord, 'id'> & { idempotencyKey?: string }): Promise<boolean> => {
      try {
        if (payload.kind === 'RUTIN') {
          await createRecurringExpenseApi({
            title: payload.title,
            categoryId: payload.categoryId,
            categoryName: payload.category,
            defaultWalletId: payload.walletId,
            amount: payload.amount,
            startDate: payload.date,
            nextDueDate: payload.dueDate ?? payload.date,
            period: payload.period ?? 'BULANAN',
            notes: payload.notes,
            idempotencyKey: payload.idempotencyKey,
          });
        } else {
          await createExpenseApi({
            transactionDate: payload.date,
            title: payload.title,
            categoryId: payload.categoryId,
            categoryName: payload.category,
            walletId: payload.walletId,
            amount: payload.amount,
            notes: payload.notes,
            idempotencyKey: payload.idempotencyKey,
          });
        }
        await refreshFinanceData();
        notify({
          type: 'success',
          title:
            payload.kind === 'RUTIN'
              ? 'Jadwal Tagihan Rutin Disimpan'
              : 'Pengeluaran Dicatat',
          message:
            payload.kind === 'RUTIN'
              ? `Jadwal "${payload.title}" disimpan ke MySQL. Saldo belum berkurang sampai dibayar.`
              : `${payload.title} disimpan ke MySQL dan saldo ${getWalletName(payload.walletId)} dikurangi.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Menyimpan Pengeluaran',
          message: getErrorMessage(error, 'Pengeluaran gagal disimpan ke database MySQL.'),
        });
        return false;
      }
    },
    [getWalletName, notify, refreshFinanceData]
  );

  const updateExpense = useCallback(
    async (id: string, payload: Omit<ExpenseRecord, 'id'>): Promise<boolean> => {
      const existing = expenses.find((e) => e.id === id);
      try {
        if (existing?.recordSource === 'RECURRING_PAYMENT') {
          notify({
            type: 'error',
            title: 'Tidak Dapat Diedit Langsung',
            message:
              'Riwayat pembayaran tagihan rutin yang sudah Lunas tidak dapat diedit langsung. Hapus/batalkan pembayaran bila perlu koreksi.',
          });
          return false;
        }

        if (existing?.recordSource === 'RECURRING_SCHEDULE' || id.startsWith('rec-')) {
          const recurringId = existing?.recurringExpenseId ?? id.replace(/^rec-/, '');
          await updateRecurringExpenseApi(recurringId, {
            title: payload.title,
            categoryId: payload.categoryId,
            categoryName: payload.category,
            defaultWalletId: payload.walletId,
            amount: payload.amount,
            startDate: payload.date,
            nextDueDate: payload.dueDate ?? payload.date,
            period: payload.period,
            notes: payload.notes,
          });
        } else {
          await updateExpenseApi(id, {
            transactionDate: payload.date,
            title: payload.title,
            categoryId: payload.categoryId,
            categoryName: payload.category,
            walletId: payload.walletId,
            amount: payload.amount,
            notes: payload.notes,
          });
        }

        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Pengeluaran Diperbarui',
          message: `Perubahan "${payload.title}" berhasil disimpan ke MySQL.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Memperbarui Pengeluaran',
          message: getErrorMessage(error, 'Perubahan pengeluaran gagal disimpan ke MySQL.'),
        });
        return false;
      }
    },
    [expenses, notify, refreshFinanceData]
  );

  const deleteExpense = useCallback(
    async (id: string, reason?: string): Promise<boolean> => {
      const existing = expenses.find((e) => e.id === id);
      try {
        let message = '';
        if (existing?.recordSource === 'RECURRING_PAYMENT' || id.startsWith('recpay-')) {
          const paymentId = id.replace(/^recpay-/, '');
          const res = await deleteRecurringPaymentApi(paymentId, reason);
          message = res.message;
        } else if (existing?.recordSource === 'RECURRING_SCHEDULE' || id.startsWith('rec-')) {
          const recurringId = existing?.recurringExpenseId ?? id.replace(/^rec-/, '');
          const res = await deleteRecurringExpenseApi(recurringId);
          message = res.message;
        } else {
          const res = await deleteExpenseApi(id, reason);
          message = res.message;
        }

        await refreshFinanceData();
        notify({
          type: 'info',
          title: 'Pengeluaran Dibatalkan',
          message: message || `Catatan "${existing?.title ?? id}" diproses di MySQL.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Menghapus Pengeluaran',
          message: getErrorMessage(error, 'Penghapusan pengeluaran gagal diproses di MySQL.'),
        });
        return false;
      }
    },
    [expenses, notify, refreshFinanceData]
  );

  const markRecurringPaid = useCallback(
    async (
      expenseId: string,
      walletId: string,
      options?: { paidAt?: string; notes?: string; idempotencyKey?: string }
    ): Promise<boolean> => {
      const target = expenses.find((e) => e.id === expenseId);
      if (target && target.status === 'LUNAS') {
        notify({
          type: 'error',
          title: 'Pembayaran Ganda Dicegah',
          message: 'Tagihan periode ini sudah berstatus Lunas.',
        });
        return false;
      }

      const recurringId = target?.recurringExpenseId ?? expenseId.replace(/^rec-/, '');
      try {
        await payRecurringExpenseApi(recurringId, {
          walletId,
          paidAt: options?.paidAt,
          notes: options?.notes,
          idempotencyKey: options?.idempotencyKey,
        });
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Tagihan Dibayar & Jadwal Baru Dibuat',
          message: `${target?.title ?? 'Tagihan rutin'} dibayar dari ${getWalletName(walletId)} dan tersimpan di MySQL.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Membayar Tagihan',
          message: getErrorMessage(error, 'Pembayaran tagihan rutin gagal disimpan ke MySQL.'),
        });
        return false;
      }
    },
    [expenses, getWalletName, notify, refreshFinanceData]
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

  // --- Debts & Receivables (MySQL) ---
  const addDebt = useCallback(
    async (payload: {
      kind: DebtKind;
      partyName: string;
      initialAmount: number;
      loanDate: string;
      dueDate: string;
      notes?: string;
    }): Promise<boolean> => {
      try {
        await createDebtApi(payload);
        await refreshFinanceData();
        notify({
          type: 'success',
          title: payload.kind === 'UTANG' ? 'Utang Dicatat' : 'Piutang Dicatat',
          message: `${payload.partyName} berhasil disimpan permanen ke MySQL.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Menyimpan Catatan',
          message: getErrorMessage(error, 'Gagal menyimpan data utang/piutang ke database.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
  );

  const addDebtPayment = useCallback(
    async (
      debtId: string,
      payment: { date: string; amount: number; walletId: string; notes?: string }
    ): Promise<boolean> => {
      const target = debts.find((d) => d.id === debtId && !d.isDeleted);
      if (!target) return false;
      try {
        await addDebtPaymentApi(debtId, target.kind, payment);
        await refreshFinanceData();
        notify({
          type: 'success',
          title:
            target.kind === 'UTANG'
              ? 'Cicilan Utang Dibayar'
              : 'Pembayaran Piutang Diterima',
          message: 'Saldo dompet, buku kas, dan sisa tagihan tersimpan di MySQL.',
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Mencatat Pembayaran',
          message: getErrorMessage(error, 'Pembayaran cicilan gagal disimpan ke MySQL.'),
        });
        return false;
      }
    },
    [debts, notify, refreshFinanceData]
  );

  const cancelDebtPayment = useCallback(
    async (debtId: string, paymentId: string, reason: string): Promise<boolean> => {
      const target = debts.find((d) => d.id === debtId && !d.isDeleted);
      if (!target) return false;
      try {
        await reverseDebtPaymentApi(paymentId, target.kind, reason);
        await refreshFinanceData();
        notify({
          type: 'info',
          title: 'Transaksi Pembalik Dibuat',
          message: 'Pembayaran dibatalkan via reversal di MySQL tanpa menghapus histori kas.',
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Membatalkan Pembayaran',
          message: getErrorMessage(error, 'Reversal cicilan gagal diproses di server.'),
        });
        return false;
      }
    },
    [debts, notify, refreshFinanceData]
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
        ? 'Tidak ada dampak terhadap saldo dompet. Catatan belum memiliki pembayaran dan akan dihapus permanen dari MySQL.'
        : 'Saldo dompet tidak berubah. Data akan diarsipkan (soft delete) di MySQL agar seluruh riwayat cicilan dan entri buku kas (cash_transactions) tetap utuh.';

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
    async (debtId: string, reason: string): Promise<boolean> => {
      const debt = debts.find((d) => d.id === debtId && !d.isDeleted);
      if (!debt) {
        const msg = 'Catatan utang/piutang tidak ditemukan atau sudah diarsipkan.';
        notify({ type: 'error', title: 'Gagal Menghapus Data', message: msg });
        throw new Error(msg);
      }

      try {
        const result = await deleteOrArchiveDebtApi(debtId, debt.kind, reason);
        await refreshFinanceData();
        notify({
          type: 'info',
          title:
            result.mode === 'PERMANENT_DELETE'
              ? 'Catatan Dihapus Permanen'
              : 'Catatan Diarsipkan',
          message: result.message,
        });
        return true;
      } catch (error) {
        const msg = getErrorMessage(
          error,
          'Gagal menghapus data utang/piutang dari database MySQL.'
        );
        notify({
          type: 'error',
          title: 'Penghapusan Gagal',
          message: msg,
        });
        throw new Error(msg);
      }
    },
    [debts, notify, refreshFinanceData]
  );

  const restoreDebt = useCallback(
    async (debtId: string): Promise<boolean> => {
      const debt = debts.find((d) => d.id === debtId && d.isDeleted);
      if (!debt) return false;
      try {
        await restoreDebtApi(debtId, debt.kind);
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Catatan Dipulihkan',
          message: `${debt.kind} "${debt.partyName}" berhasil dipulihkan dari Arsip.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Memulihkan Data',
          message: getErrorMessage(error, 'Tidak dapat memulihkan catatan dari arsip.'),
        });
        return false;
      }
    },
    [debts, notify, refreshFinanceData]
  );

  // --- Running Debts / Utang Warung Berjalan (MySQL) ---
  const addRunningDebtAccount = useCallback(
    async (payload: {
      storeName: string;
      ownerName?: string;
      phoneNumber?: string;
      address?: string;
      initialBalance: number;
      startDate: string;
      dueDate?: string;
      notes?: string;
    }): Promise<boolean> => {
      try {
        await createRunningDebtAccountApi(payload);
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Akun Warung Ditambahkan',
          message: `Akun "${payload.storeName}" siap digunakan untuk pencatatan utang berjalan.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Membuat Akun Warung',
          message: getErrorMessage(error, 'Gagal menyimpan akun warung ke MySQL.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
  );

  const updateRunningDebtAccount = useCallback(
    async (
      accountId: string,
      payload: {
        storeName?: string;
        ownerName?: string;
        phoneNumber?: string;
        address?: string;
        initialBalance?: number;
        startDate?: string;
        dueDate?: string | null;
        notes?: string;
      }
    ): Promise<boolean> => {
      try {
        await updateRunningDebtAccountApi(accountId, payload);
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Akun Warung Diperbarui',
          message: 'Perubahan informasi warung dan saldo berjalan tersimpan di MySQL.',
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Memperbarui Akun Warung',
          message: getErrorMessage(error, 'Tidak dapat memperbarui akun warung.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
  );

  const addRunningDebtCharge = useCallback(
    async (
      accountId: string,
      payload: {
        transactionDate: string;
        description: string;
        amount: number;
        notes?: string;
        idempotencyKey?: string;
      }
    ): Promise<boolean> => {
      try {
        await addRunningDebtChargeApi(accountId, payload);
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Penambahan Utang Warung Dicatat',
          message: `${payload.description} (+${formatRupiah(payload.amount)}) tersimpan tanpa mengurangi saldo dompet.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Menambah Utang Warung',
          message: getErrorMessage(error, 'Penambahan utang warung gagal disimpan ke MySQL.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
  );

  const addRunningDebtPayment = useCallback(
    async (
      accountId: string,
      payload: {
        transactionDate: string;
        amount: number;
        walletId: string;
        notes?: string;
        idempotencyKey?: string;
      }
    ): Promise<boolean> => {
      try {
        await addRunningDebtPaymentApi(accountId, payload);
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Pembayaran Utang Warung Dicatat',
          message: `${formatRupiah(payload.amount)} dibayar dari ${getWalletName(payload.walletId)} dan tersimpan di buku kas.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Membayar Utang Warung',
          message: getErrorMessage(error, 'Pembayaran utang warung gagal disimpan ke MySQL.'),
        });
        return false;
      }
    },
    [getWalletName, notify, refreshFinanceData]
  );

  const reverseRunningDebtEntry = useCallback(
    async (entryId: string, reason: string): Promise<boolean> => {
      try {
        await reverseRunningDebtEntryApi(entryId, reason);
        await refreshFinanceData();
        notify({
          type: 'info',
          title: 'Transaksi Dibatalkan (Reversal)',
          message: 'Saldo warung dan buku kas disesuaikan ulang tanpa menghapus histori.',
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Membatalkan Transaksi',
          message: getErrorMessage(error, 'Pembatalan transaksi utang berjalan gagal diproses.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
  );

  const getRunningDebtDeletionImpact = useCallback(
    (accountId: string) => {
      const account = runningDebtAccounts.find((a) => a.id === accountId);
      if (!account) return null;
      const entryCount = account.entries.length;
      const validEntryCount = account.entries.filter((e) => e.status === 'VALID').length;
      const canPermanentDelete = entryCount === 0;
      const balanceImpactMessage = canPermanentDelete
        ? 'Tidak ada dampak terhadap saldo dompet. Akun warung belum memiliki riwayat transaksi dan akan dihapus permanen dari MySQL.'
        : 'Saldo dompet tidak berubah. Akun warung akan diarsipkan (soft delete) di MySQL agar seluruh riwayat belanja, pembayaran, dan buku kas tetap utuh.';
      return {
        canPermanentDelete,
        entryCount,
        validEntryCount,
        currentBalance: account.currentBalance,
        balanceImpactMessage,
      };
    },
    [runningDebtAccounts]
  );

  const deleteOrArchiveRunningDebtAccount = useCallback(
    async (accountId: string, reason: string): Promise<boolean> => {
      const account = runningDebtAccounts.find((a) => a.id === accountId && !a.isDeleted);
      if (!account) {
        const msg = 'Akun warung tidak ditemukan atau sudah diarsipkan.';
        notify({ type: 'error', title: 'Gagal Mengarsipkan Akun', message: msg });
        throw new Error(msg);
      }

      try {
        const result = await deleteOrArchiveRunningDebtAccountApi(accountId, reason);
        await refreshFinanceData();
        notify({
          type: 'info',
          title:
            result.mode === 'PERMANENT_DELETE'
              ? 'Akun Warung Dihapus Permanen'
              : 'Akun Warung Diarsipkan',
          message: result.message,
        });
        return true;
      } catch (error) {
        const msg = getErrorMessage(
          error,
          'Gagal mengarsipkan/menghapus akun warung di database MySQL.'
        );
        notify({
          type: 'error',
          title: 'Proses Gagal',
          message: msg,
        });
        throw new Error(msg);
      }
    },
    [runningDebtAccounts, notify, refreshFinanceData]
  );

  const restoreRunningDebtAccount = useCallback(
    async (accountId: string): Promise<boolean> => {
      const account = runningDebtAccounts.find((a) => a.id === accountId && a.isDeleted);
      if (!account) return false;
      try {
        await restoreRunningDebtAccountApi(accountId);
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Akun Warung Dipulihkan',
          message: `Akun "${account.storeName}" berhasil dipulihkan dari Arsip.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Memulihkan Akun Warung',
          message: getErrorMessage(error, 'Tidak dapat memulihkan akun warung dari arsip.'),
        });
        return false;
      }
    },
    [runningDebtAccounts, notify, refreshFinanceData]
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

  const moveQueueOrder = useCallback((queueId: string, direction: 'up' | 'down') => {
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
  }, []);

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

  // --- Savings Goals (Target Tabungan / Wishlist — MySQL) ---
  const addSavingsGoal = useCallback(
    async (
      payload: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'>
    ): Promise<string | null> => {
      try {
        const createdId = await createSavingsGoalApi(payload);
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Target Tabungan Ditambahkan',
          message: `"${payload.name}" berhasil disimpan permanen ke MySQL.`,
        });
        return createdId;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Membuat Target Tabungan',
          message: getErrorMessage(error, 'Tidak dapat menyimpan target tabungan ke database.'),
        });
        return null;
      }
    },
    [notify, refreshFinanceData]
  );

  const updateSavingsGoal = useCallback(
    async (
      goalId: string,
      payload: Partial<Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt'>>
    ): Promise<boolean> => {
      try {
        await updateSavingsGoalApi(goalId, payload);
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Target Tabungan Diperbarui',
          message: 'Perubahan target disimpan permanen ke MySQL.',
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Memperbarui Target',
          message: getErrorMessage(error, 'Tidak dapat menyimpan perubahan target tabungan.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
  );

  const updateSavingsGoalStatus = useCallback(
    async (goalId: string, nextStatus: SavingsGoalStatus): Promise<boolean> => {
      try {
        await updateSavingsGoalStatusApi(goalId, nextStatus);
        await refreshFinanceData();
        notify({
          type: 'info',
          title: `Status Target: ${nextStatus.replace('_', ' ')}`,
          message: 'Status target berhasil diperbarui di MySQL.',
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Mengubah Status Target',
          message: getErrorMessage(error, 'Status target tidak dapat diperbarui.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
  );

  const addSavingsContribution = useCallback(
    async (payload: {
      goalId: string;
      walletId: string;
      amount: number;
      contributionDate: string;
      note?: string;
    }): Promise<boolean> => {
      try {
        await addSavingsContributionApi(payload);
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Setoran Tabungan Dialokasikan',
          message: `${formatRupiah(payload.amount)} dari ${getWalletName(payload.walletId)} tersimpan di MySQL.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Mencatat Setoran',
          message: getErrorMessage(error, 'Setoran alokasi gagal disimpan ke MySQL.'),
        });
        return false;
      }
    },
    [getWalletName, notify, refreshFinanceData]
  );

  const editSavingsContribution = useCallback(
    async (
      contributionId: string,
      payload: {
        walletId: string;
        amount: number;
        contributionDate: string;
        note?: string;
      }
    ): Promise<boolean> => {
      try {
        await editSavingsContributionApi(contributionId, payload);
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Setoran Diperbarui & Diaudit',
          message: 'Perubahan alokasi dana dompet disimpan di MySQL.',
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Mengubah Setoran',
          message: getErrorMessage(error, 'Setoran tidak dapat diubah di database.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
  );

  const cancelSavingsContribution = useCallback(
    async (contributionId: string): Promise<boolean> => {
      try {
        await cancelSavingsContributionApi(contributionId);
        await refreshFinanceData();
        notify({
          type: 'info',
          title: 'Setoran Dibatalkan',
          message: 'Alokasi dana dikembalikan ke saldo tersedia tanpa menghapus riwayat.',
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Membatalkan Setoran',
          message: getErrorMessage(error, 'Pembatalan setoran gagal diproses di server.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
  );

  const markGoalAsPurchased = useCallback(
    async (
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
    ): Promise<boolean> => {
      try {
        const normalized = payload.category.toLowerCase();
        const nonRecurringCats = expenseCategories.filter((c) => !c.isRecurringType);
        const catPool = nonRecurringCats.length > 0 ? nonRecurringCats : expenseCategories;
        const matchedCat =
          catPool.find(
            (c) =>
              c.name.toLowerCase() === normalized ||
              c.slug.toLowerCase() === normalized ||
              (normalized === 'makanan' && c.slug === 'makan')
          ) ?? catPool[0];

        if (!matchedCat) {
          notify({
            type: 'error',
            title: 'Kategori Pengeluaran Tidak Tersedia',
            message:
              'Kategori pengeluaran di database belum tersedia. Jalankan seed database terlebih dahulu.',
          });
          return false;
        }

        await purchaseSavingsGoalApi(goalId, {
          title: payload.title,
          expenseCategoryId: matchedCat.id,
          purchaseDate: payload.purchaseDate,
          actualAmount: payload.actualAmount,
          paymentMode: payload.paymentMode,
          walletId: payload.walletId,
          topUpWalletId: payload.topUpWalletId,
          notes: payload.notes,
        });
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Pembelian Dicatat & Target Selesai',
          message: `Pengeluaran ${formatRupiah(payload.actualAmount)} dicatat di MySQL tanpa pengurangan ganda.`,
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Gagal Mencatat Pembelian',
          message: getErrorMessage(error, 'Konversi pembelian target tabungan gagal.'),
        });
        return false;
      }
    },
    [expenseCategories, notify, refreshFinanceData]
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
          'Tidak ada dampak terhadap saldo aktual maupun saldo tersedia dompet. Target belum memiliki setoran atau transaksi pembelian dan akan dihapus permanen dari MySQL.';
      } else if (hasPurchaseTransaction) {
        balanceImpactMessage =
          'Target akan diarsipkan di MySQL. Saldo dompet tidak berubah dan hubungan dengan transaksi pengeluaran pembelian tetap dipertahankan.';
      } else if (allocatedTotal > 0) {
        balanceImpactMessage = `Alokasi dana aktif sebesar ${formatRupiah(allocatedTotal)} akan dilepaskan dan kembali ke saldo tersedia dompet. Saldo aktual dompet tidak berubah dan riwayat setoran tetap tersimpan.`;
      } else {
        balanceImpactMessage =
          'Target akan diarsipkan (soft delete) di MySQL. Seluruh riwayat setoran tetap dipertahankan dan saldo dompet tidak berubah.';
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
    async (goalId: string, reason: string): Promise<boolean> => {
      try {
        const result = await deleteOrArchiveSavingsGoalApi(goalId, reason);
        await refreshFinanceData();
        notify({
          type: 'info',
          title:
            result.mode === 'PERMANENT_DELETE'
              ? 'Target Dihapus Permanen'
              : 'Target Tabungan Diarsipkan',
          message: result.message,
        });
        return true;
      } catch (error) {
        const msg = getErrorMessage(
          error,
          'Gagal menghapus target tabungan dari database MySQL.'
        );
        notify({
          type: 'error',
          title: 'Penghapusan Target Gagal',
          message: msg,
        });
        throw new Error(msg);
      }
    },
    [notify, refreshFinanceData]
  );

  const restoreSavingsGoal = useCallback(
    async (goalId: string): Promise<boolean> => {
      try {
        await restoreSavingsGoalApi(goalId);
        await refreshFinanceData();
        notify({
          type: 'success',
          title: 'Target Tabungan Dipulihkan',
          message: 'Target berhasil dipulihkan dari Arsip di MySQL.',
        });
        return true;
      } catch (error) {
        notify({
          type: 'error',
          title: 'Pemulihan Target Ditolak',
          message: getErrorMessage(error, 'Tidak dapat memulihkan target tabungan.'),
        });
        return false;
      }
    },
    [notify, refreshFinanceData]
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
        message: `File ${log.fileName} dibuat.`,
      });
    },
    [settings.autoBackupFolder, notify]
  );

  const runSimulatedRestore = useCallback(
    (fileName: string) => {
      notify({
        type: 'success',
        title: 'Simulasi Restore Selesai',
        message: `Backup pengaman dibuat dan data dipulihkan dari ${fileName}.`,
      });
    },
    [notify]
  );

  const updateSettings = useCallback(
    (next: Partial<AppSettingsState>) => {
      setSettings((prev) => ({ ...prev, ...next }));
      notify({
        type: 'success',
        title: 'Pengaturan Disimpan',
        message: 'Preferensi aplikasi diperbarui.',
      });
    },
    [notify]
  );

  const resetPrototypeData = useCallback(() => {
    setTransfers(INITIAL_TRANSFERS);
    setDonations(INITIAL_DONATIONS);
    setQueue(INITIAL_QUEUE);
    setMatchHistory(INITIAL_MATCH_HISTORY);
    setNotifications(INITIAL_NOTIFICATIONS);
    setBackupLogs(INITIAL_BACKUP_LOGS);
    setSettings(INITIAL_SETTINGS);
    void refreshFinanceData();
    notify({
      type: 'info',
      title: 'Data Disegarkan',
      message: 'Data MySQL disinkronkan ulang dan state modul simulasi direset.',
    });
  }, [notify, refreshFinanceData]);

  const sortedActiveQueue = useMemo(() => sortFifoQueue(queue), [queue]);

  const value: FincopContextValue = {
    wallets,
    incomeCategories,
    expenseCategories,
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
    runningDebtAccounts,
    runningDebtAuditLogs,
    runningDebtSummary,
    cashLedger,
    financeLoading,
    financeError,
    refreshFinanceData,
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
    addRunningDebtAccount,
    updateRunningDebtAccount,
    addRunningDebtCharge,
    addRunningDebtPayment,
    reverseRunningDebtEntry,
    getRunningDebtDeletionImpact,
    deleteOrArchiveRunningDebtAccount,
    restoreRunningDebtAccount,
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
