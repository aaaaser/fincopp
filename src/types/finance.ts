export type WalletType = 'BANK' | 'CASH' | 'EWALLET' | 'OTHER';

export interface Wallet {
  id: string;
  name: string;
  type: WalletType;
  initialBalance: number;
  currentBalance: number;
  isActive: boolean;
  description?: string;
}

export type IncomeCategory =
  | 'Gaji'
  | 'Freelance'
  | 'Pekerjaan sampingan'
  | 'Live streaming'
  | 'Pendapatan live streaming'
  | 'Bonus'
  | 'Hadiah'
  | 'Lainnya'
  | (string & {});

export interface IncomeCategoryOption {
  id: string;
  name: string;
  slug: string;
}

export interface IncomeRecord {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  category: IncomeCategory;
  categoryId?: string;
  source: string;
  amount: number;
  walletId: string;
  notes?: string;
  isCancelled?: boolean;
  cancelledAt?: string;
}

export type RecurringCategory =
  | 'WiFi'
  | 'Listrik'
  | 'BPJS'
  | 'Langganan aplikasi'
  | 'Hosting'
  | 'VPS'
  | 'Domain'
  | 'Lainnya'
  | (string & {});

export type NonRecurringCategory =
  | 'Makan'
  | 'Makanan'
  | 'Transportasi'
  | 'Belanja'
  | 'Hiburan'
  | 'Kebutuhan pribadi'
  | 'Lainnya'
  | (string & {});

export type ExpensePaymentStatus = 'LUNAS' | 'BELUM_DIBAYAR' | 'TERLAMBAT';

export interface ExpenseRecord {
  id: string;
  title: string;
  kind: 'RUTIN' | 'TIDAK_RUTIN';
  category: RecurringCategory | NonRecurringCategory;
  categoryId?: string;
  amount: number;
  date: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  period?: 'MINGGUAN' | 'BULANAN' | 'TAHUNAN';
  status: ExpensePaymentStatus;
  walletId: string;
  reminderDays?: number[];
  notes?: string;
  recordSource?: 'EXPENSE' | 'RECURRING_SCHEDULE' | 'RECURRING_PAYMENT';
  recurringExpenseId?: string;
  periodKey?: string;
  linkedSavingsGoalName?: string;
}

export interface WalletTransfer {
  id: string;
  fromWalletId: string;
  toWalletId: string;
  amount: number;
  fee: number;
  date: string; // YYYY-MM-DD
  notes?: string;
  status: 'SELESAI';
}

export type DebtKind = 'UTANG' | 'PIUTANG';
export type DebtStatus = 'BELUM_LUNAS' | 'SEBAGIAN' | 'LUNAS' | 'TERLAMBAT';
export type DebtPaymentStatus = 'VALID' | 'DIBATALKAN';

export interface DebtPaymentItem {
  id: string;
  date: string;
  amount: number;
  walletId: string;
  notes?: string;
  status?: DebtPaymentStatus;
  cancelledAt?: string;
  cancelReason?: string;
  ledgerTxId?: string;
}

export interface DebtRecord {
  id: string;
  kind: DebtKind;
  partyName: string;
  initialAmount: number;
  paidAmount: number;
  remainingAmount: number;
  loanDate: string;
  dueDate: string;
  status: DebtStatus;
  notes?: string;
  payments: DebtPaymentItem[];
  affectsCashNow?: boolean;
  isDeleted?: boolean;
  deletedAt?: string;
  deleteReason?: string;
}

export type DebtAuditAction =
  | 'UTANG_DIBUAT'
  | 'CICILAN_DIBAYAR'
  | 'CICILAN_DIBATALKAN'
  | 'DIARSIPKAN'
  | 'DIHAPUS_PERMANEN'
  | 'DIPULIHKAN';

export interface DebtAuditLog {
  id: string;
  debtId: string;
  action: DebtAuditAction;
  walletId?: string;
  previousAmount?: number;
  newAmount?: number;
  description: string;
  createdAt: string;
}

export interface CashLedgerEntry {
  id: string;
  date: string;
  walletId: string;
  direction: 'INFLOW' | 'OUTFLOW';
  classification:
    | 'INCOME'
    | 'EXPENSE'
    | 'RECURRING_PAYMENT'
    | 'BALANCE_ADJUSTMENT'
    | 'DEBT_REPAYMENT'
    | 'DEBT_REPAYMENT_REVERSAL'
    | 'RECEIVABLE_REPAYMENT'
    | 'RECEIVABLE_REPAYMENT_REVERSAL'
    | 'RUNNING_DEBT_PAYMENT'
    | 'RUNNING_DEBT_PAYMENT_REVERSAL'
    | 'SAVINGS_PURCHASE';
  amount: number;
  referenceType:
    | 'INCOME'
    | 'EXPENSE'
    | 'RECURRING_EXPENSE_PAYMENT'
    | 'DEBT_PAYMENT'
    | 'RUNNING_DEBT_ENTRY'
    | 'SAVINGS_PURCHASE';
  referenceId: string;
  reversalOfId?: string;
  description: string;
  createdAt: string;
}

export type StreamPlatform = 'TikTok' | 'YouTube' | 'Lainnya';

export interface DonationRecord {
  id: string;
  nickname: string;
  platform: StreamPlatform;
  date: string; // YYYY-MM-DD
  amount: number;
  walletId: string;
  pricePerMatch: number;
  matchCount: number;
  remainderAmount: number;
  notes?: string;
}

export type QueueStatus = 'MENUNGGU' | 'BERLANGSUNG' | 'SELESAI' | 'DIBATALKAN';

export interface MatchQueueItem {
  id: string;
  donationId: string;
  nickname: string;
  platform: StreamPlatform;
  totalMatches: number;
  completedMatches: number;
  remainingMatches: number;
  status: QueueStatus;
  queuedAt: string; // ISO datetime
  isPriority: boolean;
  priorityOrder: number;
}

export interface MatchHistoryRecord {
  id: string;
  queueId: string;
  nickname: string;
  platform: StreamPlatform;
  totalMatches: number;
  completedMatches: number;
  completedAt: string; // ISO datetime
  status: 'SELESAI' | 'DIBATALKAN';
}

export type NotificationCategory =
  | 'TAGIHAN_MENDEKATI'
  | 'TAGIHAN_TERLAMBAT'
  | 'UTANG_MENDEKATI'
  | 'PIUTANG_MENDEKATI'
  | 'TARGET_TERCAPAI';

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  date: string;
  isRead: boolean;
}

export interface BackupRecord {
  id: string;
  fileName: string;
  type: 'MANUAL' | 'OTOMATIS';
  folderPath: string;
  sizeLabel: string;
  createdAt: string;
  status: 'BERHASIL' | 'GAGAL';
}

export interface AppSettingsState {
  appName: string;
  subtitle: string;
  currency: 'IDR';
  notifyDueReminders: boolean;
  notifyDesktopPopup: boolean;
  reminderDaysBefore: number[];
  pricePerMatch: number;
  autoQueueFromDonation: boolean;
  fifoStrictMode: boolean;
  autoBackupEnabled: boolean;
  autoBackupFrequency: 'HARIAN' | 'MINGGUAN' | 'BULANAN';
  autoBackupTime: string;
  autoBackupFolder: string;
  backupRetentionDays: number;
}

export type SavingsCategory =
  | 'Elektronik'
  | 'Kendaraan'
  | 'Pendidikan'
  | 'Liburan'
  | 'Kebutuhan pribadi'
  | 'Peralatan kerja'
  | 'Lainnya';

export type SavingsPriority = 'RENDAH' | 'SEDANG' | 'TINGGI';

export type SavingsGoalStatus =
  | 'AKTIF'
  | 'TERCAPAI'
  | 'DITUNDA'
  | 'DIBATALKAN'
  | 'SELESAI'
  | 'SUDAH_DIBELI'
  | 'DIARSIPKAN';

export interface ExpenseCategoryOption {
  id: string;
  name: string;
  slug: string;
  isRecurringType?: boolean;
}

export interface SavingsGoal {
  id: string;
  name: string;
  imagePath?: string;
  category: SavingsCategory;
  description: string;
  targetAmount: number;
  startDate: string; // YYYY-MM-DD
  targetDate: string; // YYYY-MM-DD
  priority: SavingsPriority;
  notes?: string;
  status: SavingsGoalStatus;
  linkedWalletIds: string[];
  purchasedExpenseId?: string;
  purchasedExpense?: {
    id: string;
    title: string;
    amount: number;
    date: string;
  };
  isDeleted?: boolean;
  deletedAt?: string;
  deleteReason?: string;
  previousStatus?: SavingsGoalStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SavingsGoalAllocation {
  id: string;
  goalId: string;
  walletId: string;
  allocatedAmount: number;
  createdAt: string;
  updatedAt: string;
}

export type SavingsContributionStatus = 'VALID' | 'DIBATALKAN';

export interface SavingsContribution {
  id: string;
  goalId: string;
  walletId: string;
  amount: number;
  contributionDate: string; // YYYY-MM-DD
  note?: string;
  status: SavingsContributionStatus;
  createdAt: string;
  updatedAt: string;
}

export type SavingsAuditAction =
  | 'TARGET_DIBUAT'
  | 'TARGET_DIUBAH'
  | 'STATUS_DIUBAH'
  | 'SETORAN_DITAMBAH'
  | 'SETORAN_DIUBAH'
  | 'SETORAN_DIBATALKAN'
  | 'ALOKASI_DILEPAS'
  | 'BARANG_DIBELI'
  | 'TARGET_DIARSIPKAN'
  | 'TARGET_DIPULIHKAN'
  | 'TARGET_DIHAPUS';

export interface SavingsAuditLog {
  id: string;
  goalId: string;
  action: SavingsAuditAction;
  walletId?: string;
  previousAmount?: number;
  newAmount?: number;
  description: string;
  createdAt: string;
}

export type RunningDebtEntryType = 'CHARGE' | 'PAYMENT';
export type RunningDebtEntryStatus = 'VALID' | 'DIBATALKAN';
export type RunningDebtStatus = 'AKTIF' | 'LUNAS' | 'TERLAMBAT' | 'DIARSIPKAN';

export type RunningDebtAuditAction =
  | 'AKUN_DIBUAT'
  | 'AKUN_DIUBAH'
  | 'UTANG_DITAMBAH'
  | 'PEMBAYARAN_DITAMBAH'
  | 'TRANSAKSI_DIBATALKAN'
  | 'AKUN_DIARSIPKAN'
  | 'AKUN_DIHAPUS_PERMANEN'
  | 'AKUN_DIPULIHKAN';

export interface RunningDebtEntry {
  id: string;
  accountId: string;
  entryType: RunningDebtEntryType;
  status: RunningDebtEntryStatus;
  transactionDate: string; // YYYY-MM-DD
  description: string;
  amount: number;
  balanceAfter: number;
  walletId?: string;
  cashTransactionId?: string;
  notes?: string;
  cancelledAt?: string;
  cancelReason?: string;
  createdAt: string;
}

export interface RunningDebtAuditLog {
  id: string;
  accountId: string;
  entryId?: string;
  walletId?: string;
  action: RunningDebtAuditAction;
  previousAmount?: number;
  newAmount?: number;
  description: string;
  createdAt: string;
}

export interface RunningDebtAccount {
  id: string;
  storeName: string;
  ownerName?: string;
  phoneNumber?: string;
  address?: string;
  initialBalance: number;
  totalCharged: number;
  totalPaid: number;
  currentBalance: number;
  startDate: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  lastTransactionAt?: string;
  status: RunningDebtStatus;
  notes?: string;
  isDeleted: boolean;
  deletedAt?: string;
  deleteReason?: string;
  entries: RunningDebtEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface RunningDebtDashboardSummary {
  monthPrefix: string;
  totalRunningDebt: number;
  activeAccountCount: number;
  monthlyCharged: number;
  monthlyPaid: number;
  largestAccount: {
    id: string;
    storeName: string;
    currentBalance: number;
  } | null;
}

