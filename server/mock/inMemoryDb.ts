import {
  CashFlowDirection,
  CashReferenceType,
  DebtAuditAction,
  DebtPaymentStatus,
  DebtStatus,
  DebtType,
  LedgerClassification,
  RunningDebtAuditAction,
  RunningDebtEntryStatus,
  RunningDebtEntryType,
  RunningDebtStatus,
  SavingsAuditAction,
  SavingsContributionStatus,
  SavingsGoalCategory,
  SavingsGoalPriority,
  SavingsGoalStatus,
  WalletType,
} from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { centsToDecimalString, decimalToCents } from '../utils/decimal';

// In-memory store used when DATABASE_URL is not configured (e.g., AI Studio preview).
// Data resets on server restart/container sleep.

interface MockWallet {
  id: number;
  name: string;
  type: WalletType;
  initialBalance: string;
  currentBalance: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface MockExpenseCategory {
  id: number;
  name: string;
  slug: string;
}

interface MockSavingsAllocation {
  id: number;
  goalId: number;
  walletId: number;
  allocatedAmount: string;
  createdAt: string;
  updatedAt: string;
}

interface MockSavingsContribution {
  id: number;
  goalId: number;
  walletId: number;
  amount: string;
  contributionDate: string;
  note: string | null;
  status: SavingsContributionStatus;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface MockSavingsAuditLog {
  id: number;
  goalId: number | null;
  walletId: number | null;
  contributionId: number | null;
  action: SavingsAuditAction;
  previousAmount: string | null;
  newAmount: string | null;
  description: string;
  createdAt: string;
}

interface MockSavingsGoal {
  id: number;
  name: string;
  imageUrl: string | null;
  category: SavingsGoalCategory;
  description: string | null;
  targetAmount: string;
  startDate: string;
  targetDate: string | null;
  priority: SavingsGoalPriority;
  notes: string | null;
  status: SavingsGoalStatus;
  previousStatus: SavingsGoalStatus | null;
  purchasedExpenseId: number | null;
  purchasedExpense: {
    id: number;
    title: string;
    amount: string;
    transactionDate: string;
  } | null;
  isDeleted: boolean;
  deletedAt: string | null;
  deleteReason: string | null;
  createdAt: string;
  updatedAt: string;
}

interface MockDebtPayment {
  id: number;
  debtId: number;
  walletId: number;
  paymentDate: string;
  amount: string;
  notes: string | null;
  status: DebtPaymentStatus;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
}

interface MockDebtAuditLog {
  id: number;
  debtId: number | null;
  walletId: number | null;
  paymentId: number | null;
  action: DebtAuditAction;
  previousAmount: string | null;
  newAmount: string | null;
  description: string;
  createdAt: string;
}

interface MockDebt {
  id: number;
  partyName: string;
  type: DebtType;
  walletId: number | null;
  initialAmount: string;
  paidAmount: string;
  remainingAmount: string;
  loanDate: string;
  dueDate: string;
  status: DebtStatus;
  affectsCashNow: boolean;
  notes: string | null;
  isDeleted: boolean;
  deletedAt: string | null;
  deleteReason: string | null;
  createdAt: string;
  updatedAt: string;
}

interface MockRunningDebtEntry {
  id: number;
  accountId: number;
  entryType: RunningDebtEntryType;
  status: RunningDebtEntryStatus;
  transactionDate: string;
  description: string;
  amount: string;
  balanceAfter: string;
  walletId: number | null;
  cashTransactionId: number | null;
  idempotencyKey: string | null;
  notes: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
}

interface MockRunningDebtAuditLog {
  id: number;
  accountId: number | null;
  entryId: number | null;
  walletId: number | null;
  action: RunningDebtAuditAction;
  previousAmount: string | null;
  newAmount: string | null;
  description: string;
  createdAt: string;
}

interface MockRunningDebtAccount {
  id: number;
  storeName: string;
  ownerName: string | null;
  phoneNumber: string | null;
  address: string | null;
  initialBalance: string;
  totalCharged: string;
  totalPaid: string;
  currentBalance: string;
  startDate: string;
  dueDate: string | null;
  lastTransactionAt: string | null;
  status: RunningDebtStatus;
  notes: string | null;
  isDeleted: boolean;
  deletedAt: string | null;
  deleteReason: string | null;
  createdAt: string;
  updatedAt: string;
}

interface MockCashTransaction {
  id: number;
  walletId: number;
  transactionDate: string;
  direction: CashFlowDirection;
  classification: LedgerClassification;
  amount: string;
  balanceAfter: string;
  referenceType: CashReferenceType;
  referenceId: number;
  reversalOfId: number | null;
  description: string;
  isVoided: boolean;
  voidedAt: string | null;
  createdAt: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

function toIsoDate(d: Date): string {
  return d.toISOString();
}

function toDateOnly(d: Date | string): string {
  return (typeof d === 'string' ? d : d.toISOString()).slice(0, 10);
}

class InMemoryFincopDb {
  private nextId = 1000;

  wallets: MockWallet[] = [
    {
      id: 1,
      name: 'BCA',
      type: WalletType.BANK,
      initialBalance: '8500000.00',
      currentBalance: '12450000.00',
      description: 'Rekening utama gaji dan transfer klien freelance.',
      isActive: true,
      createdAt: '2026-10-01T08:00:00.000Z',
      updatedAt: '2026-11-18T10:00:00.000Z',
    },
    {
      id: 2,
      name: 'DANA',
      type: WalletType.EWALLET,
      initialBalance: '650000.00',
      currentBalance: '1840500.00',
      description: 'Dompet penerimaan donasi live streaming & jajan harian.',
      isActive: true,
      createdAt: '2026-10-01T08:00:00.000Z',
      updatedAt: '2026-11-18T10:00:00.000Z',
    },
    {
      id: 3,
      name: 'GoPay',
      type: WalletType.EWALLET,
      initialBalance: '400000.00',
      currentBalance: '925000.00',
      description: 'Pembayaran transportasi, makanan, dan langganan aplikasi.',
      isActive: true,
      createdAt: '2026-10-01T08:00:00.000Z',
      updatedAt: '2026-11-18T10:00:00.000Z',
    },
    {
      id: 4,
      name: 'Tunai',
      type: WalletType.CASH,
      initialBalance: '500000.00',
      currentBalance: '785000.00',
      description: 'Uang tunai di dompet fisik untuk kebutuhan harian.',
      isActive: true,
      createdAt: '2026-10-01T08:00:00.000Z',
      updatedAt: '2026-11-18T10:00:00.000Z',
    },
  ];

  expenseCategories: MockExpenseCategory[] = [
    { id: 1, name: 'Makan', slug: 'makan' },
    { id: 2, name: 'Transportasi', slug: 'transportasi' },
    { id: 3, name: 'Belanja', slug: 'belanja' },
    { id: 4, name: 'Hiburan', slug: 'hiburan' },
    { id: 5, name: 'Kebutuhan pribadi', slug: 'kebutuhan-pribadi' },
    { id: 6, name: 'Lainnya', slug: 'pengeluaran-lainnya' },
  ];

  savingsGoals: MockSavingsGoal[] = [
    {
      id: 1,
      name: 'MacBook Air M3 16GB',
      imageUrl: null,
      category: SavingsGoalCategory.PERALATAN_KERJA,
      description: 'Upgrade laptop utama untuk pengembangan aplikasi desktop & editing konten.',
      targetAmount: '18500000.00',
      startDate: '2026-10-01T00:00:00.000Z',
      targetDate: '2027-04-01T00:00:00.000Z',
      priority: SavingsGoalPriority.HIGH,
      notes: 'Dialokasikan dari gaji bulanan dan sebagian pendapatan live streaming.',
      status: SavingsGoalStatus.ACTIVE,
      previousStatus: null,
      purchasedExpenseId: null,
      purchasedExpense: null,
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: '2026-10-01T09:00:00.000Z',
      updatedAt: '2026-11-15T20:00:00.000Z',
    },
    {
      id: 2,
      name: 'Liburan Akhir Tahun ke Bali',
      imageUrl: null,
      category: SavingsGoalCategory.LIBURAN,
      description: 'Dana tiket pesawat PP, penginapan 4 malam, dan akomodasi lokal.',
      targetAmount: '4500000.00',
      startDate: '2026-10-15T00:00:00.000Z',
      targetDate: '2026-12-24T00:00:00.000Z',
      priority: SavingsGoalPriority.MEDIUM,
      notes: 'Jika dana belum cukup di Desember, jadwal dapat digeser ke awal tahun.',
      status: SavingsGoalStatus.ACTIVE,
      previousStatus: null,
      purchasedExpenseId: null,
      purchasedExpense: null,
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: '2026-10-15T10:30:00.000Z',
      updatedAt: '2026-11-12T14:20:00.000Z',
    },
    {
      id: 3,
      name: 'Keyboard Mechanical Keychron Q1',
      imageUrl: null,
      category: SavingsGoalCategory.ELEKTRONIK,
      description: 'Keyboard mechanical custom aluminium untuk setup meja kerja.',
      targetAmount: '1800000.00',
      startDate: '2026-10-10T00:00:00.000Z',
      targetDate: '2026-11-30T00:00:00.000Z',
      priority: SavingsGoalPriority.HIGH,
      notes: 'Dana sudah genap 100%, siap dibeli atau dipertahankan.',
      status: SavingsGoalStatus.ACHIEVED,
      previousStatus: null,
      purchasedExpenseId: null,
      purchasedExpense: null,
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: '2026-10-10T11:00:00.000Z',
      updatedAt: '2026-11-08T19:00:00.000Z',
    },
    {
      id: 4,
      name: 'Kursus Arsitektur Cloud & Keamanan',
      imageUrl: null,
      category: SavingsGoalCategory.PENDIDIKAN,
      description: 'Pelatihan intensif arsitektur sistem lokal, jaringan, dan keamanan database.',
      targetAmount: '2400000.00',
      startDate: '2026-10-14T00:00:00.000Z',
      targetDate: '2027-03-01T00:00:00.000Z',
      priority: SavingsGoalPriority.LOW,
      notes: 'Ditunda sementara fokus ke target peralatan kerja.',
      status: SavingsGoalStatus.PAUSED,
      previousStatus: null,
      purchasedExpenseId: null,
      purchasedExpense: null,
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: '2026-10-14T16:00:00.000Z',
      updatedAt: '2026-10-15T09:15:00.000Z',
    },
    {
      id: 5,
      name: 'Microphone Condenser Rode NT1',
      imageUrl: null,
      category: SavingsGoalCategory.PERALATAN_KERJA,
      description: 'Rencana upgrade mikrofon studio live streaming.',
      targetAmount: '3200000.00',
      startDate: '2026-09-10T00:00:00.000Z',
      targetDate: '2026-12-15T00:00:00.000Z',
      priority: SavingsGoalPriority.LOW,
      notes: 'Rencana ditangguhkan sementara waktu.',
      status: SavingsGoalStatus.ARCHIVED,
      previousStatus: SavingsGoalStatus.ACTIVE,
      purchasedExpenseId: null,
      purchasedExpense: null,
      isDeleted: true,
      deletedAt: '2026-11-14T11:00:00.000Z',
      deleteReason: 'Mikrofon lama masih layak pakai; alokasi Rp300.000 dilepas ke DANA.',
      createdAt: '2026-09-10T09:00:00.000Z',
      updatedAt: '2026-11-14T11:00:00.000Z',
    },
    {
      id: 6,
      name: 'Stand Laptop Aluminium Portable',
      imageUrl: null,
      category: SavingsGoalCategory.KEBUTUHAN_PRIBADI,
      description: 'Stand lipat ergonomis untuk kerja mobile.',
      targetAmount: '350000.00',
      startDate: '2026-11-18T00:00:00.000Z',
      targetDate: '2026-12-30T00:00:00.000Z',
      priority: SavingsGoalPriority.LOW,
      notes: 'Target baru tanpa setoran (dapat dihapus permanen).',
      status: SavingsGoalStatus.ACTIVE,
      previousStatus: null,
      purchasedExpenseId: null,
      purchasedExpense: null,
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: '2026-11-18T08:00:00.000Z',
      updatedAt: '2026-11-18T08:00:00.000Z',
    },
  ];

  savingsAllocations: MockSavingsAllocation[] = [
    { id: 1, goalId: 1, walletId: 1, allocatedAmount: '5500000.00', createdAt: '2026-10-05T08:00:00.000Z', updatedAt: '2026-11-02T08:30:00.000Z' },
    { id: 2, goalId: 1, walletId: 2, allocatedAmount: '500000.00', createdAt: '2026-11-15T20:00:00.000Z', updatedAt: '2026-11-15T20:00:00.000Z' },
    { id: 3, goalId: 2, walletId: 1, allocatedAmount: '1200000.00', createdAt: '2026-10-20T12:00:00.000Z', updatedAt: '2026-10-20T12:00:00.000Z' },
    { id: 4, goalId: 2, walletId: 3, allocatedAmount: '300000.00', createdAt: '2026-11-10T18:00:00.000Z', updatedAt: '2026-11-12T14:20:00.000Z' },
    { id: 5, goalId: 3, walletId: 1, allocatedAmount: '1000000.00', createdAt: '2026-10-12T10:00:00.000Z', updatedAt: '2026-10-12T10:00:00.000Z' },
    { id: 6, goalId: 3, walletId: 2, allocatedAmount: '800000.00', createdAt: '2026-11-08T19:00:00.000Z', updatedAt: '2026-11-08T19:00:00.000Z' },
    { id: 7, goalId: 4, walletId: 4, allocatedAmount: '300000.00', createdAt: '2026-10-15T09:15:00.000Z', updatedAt: '2026-10-15T09:15:00.000Z' },
  ];

  savingsContributions: MockSavingsContribution[] = [
    { id: 1, goalId: 1, walletId: 1, amount: '3000000.00', contributionDate: '2026-10-05T00:00:00.000Z', note: 'Setoran gaji bulan Oktober', status: SavingsContributionStatus.VALID, cancelledAt: null, createdAt: '2026-10-05T08:00:00.000Z', updatedAt: '2026-10-05T08:00:00.000Z' },
    { id: 2, goalId: 1, walletId: 1, amount: '2500000.00', contributionDate: '2026-11-02T00:00:00.000Z', note: 'Setoran gaji bulan November', status: SavingsContributionStatus.VALID, cancelledAt: null, createdAt: '2026-11-02T08:30:00.000Z', updatedAt: '2026-11-02T08:30:00.000Z' },
    { id: 3, goalId: 1, walletId: 2, amount: '500000.00', contributionDate: '2026-11-15T00:00:00.000Z', note: 'Alokasi dana hasil live streaming', status: SavingsContributionStatus.VALID, cancelledAt: null, createdAt: '2026-11-15T20:00:00.000Z', updatedAt: '2026-11-15T20:00:00.000Z' },
    { id: 4, goalId: 2, walletId: 1, amount: '1200000.00', contributionDate: '2026-10-20T00:00:00.000Z', note: 'Alokasi tiket pesawat awal', status: SavingsContributionStatus.VALID, cancelledAt: null, createdAt: '2026-10-20T12:00:00.000Z', updatedAt: '2026-10-20T12:00:00.000Z' },
    { id: 5, goalId: 2, walletId: 3, amount: '300000.00', contributionDate: '2026-11-10T00:00:00.000Z', note: 'Sisihan jajan mingguan', status: SavingsContributionStatus.VALID, cancelledAt: null, createdAt: '2026-11-10T18:00:00.000Z', updatedAt: '2026-11-10T18:00:00.000Z' },
    { id: 6, goalId: 2, walletId: 3, amount: '200000.00', contributionDate: '2026-11-11T00:00:00.000Z', note: 'Alokasi dibatalkan karena kebutuhan servis kendaraan', status: SavingsContributionStatus.CANCELLED, cancelledAt: '2026-11-12T14:20:00.000Z', createdAt: '2026-11-11T10:00:00.000Z', updatedAt: '2026-11-12T14:20:00.000Z' },
    { id: 7, goalId: 3, walletId: 1, amount: '1000000.00', contributionDate: '2026-10-12T00:00:00.000Z', note: 'Setoran tahap 1', status: SavingsContributionStatus.VALID, cancelledAt: null, createdAt: '2026-10-12T10:00:00.000Z', updatedAt: '2026-10-12T10:00:00.000Z' },
    { id: 8, goalId: 3, walletId: 2, amount: '800000.00', contributionDate: '2026-11-08T00:00:00.000Z', note: 'Pelunasan target keyboard', status: SavingsContributionStatus.VALID, cancelledAt: null, createdAt: '2026-11-08T19:00:00.000Z', updatedAt: '2026-11-08T19:00:00.000Z' },
    { id: 9, goalId: 4, walletId: 4, amount: '300000.00', contributionDate: '2026-10-15T00:00:00.000Z', note: 'Setoran awal uang tunai', status: SavingsContributionStatus.VALID, cancelledAt: null, createdAt: '2026-10-15T09:15:00.000Z', updatedAt: '2026-10-15T09:15:00.000Z' },
    { id: 10, goalId: 5, walletId: 2, amount: '300000.00', contributionDate: '2026-09-20T00:00:00.000Z', note: 'Setoran awal mikrofon studio', status: SavingsContributionStatus.VALID, cancelledAt: null, createdAt: '2026-09-20T10:00:00.000Z', updatedAt: '2026-09-20T10:00:00.000Z' },
  ];

  savingsAuditLogs: MockSavingsAuditLog[] = [
    { id: 1, goalId: 1, walletId: null, contributionId: null, action: SavingsAuditAction.GOAL_CREATED, previousAmount: null, newAmount: '18500000.00', description: 'Target "MacBook Air M3 16GB" dibuat dengan target Rp18.500.000.', createdAt: '2026-10-01T09:00:00.000Z' },
    { id: 2, goalId: 1, walletId: 1, contributionId: 1, action: SavingsAuditAction.CONTRIBUTION_ADDED, previousAmount: null, newAmount: '3000000.00', description: 'Setoran alokasi Rp3.000.000 dari dompet BCA.', createdAt: '2026-10-05T08:00:00.000Z' },
    { id: 3, goalId: 2, walletId: 3, contributionId: 6, action: SavingsAuditAction.CONTRIBUTION_CANCELLED, previousAmount: '200000.00', newAmount: '0.00', description: 'Setoran Rp200.000 pada GoPay dibatalkan; alokasi dikembalikan ke saldo tersedia.', createdAt: '2026-11-12T14:20:00.000Z' },
    { id: 4, goalId: 3, walletId: null, contributionId: null, action: SavingsAuditAction.STATUS_CHANGED, previousAmount: null, newAmount: null, description: 'Target "Keyboard Mechanical Keychron Q1" mencapai 100% dan berstatus Tercapai.', createdAt: '2026-11-08T19:00:00.000Z' },
    { id: 5, goalId: 5, walletId: 2, contributionId: null, action: SavingsAuditAction.GOAL_ARCHIVED, previousAmount: '300000.00', newAmount: '0.00', description: 'Target "Microphone Condenser Rode NT1" diarsipkan (alokasi Rp300.000 dilepas ke DANA).', createdAt: '2026-11-14T11:00:00.000Z' },
  ];

  debts: MockDebt[] = [
    {
      id: 1,
      partyName: 'Rizky Pratama',
      type: DebtType.DEBT,
      walletId: null,
      initialAmount: '1500000.00',
      paidAmount: '500000.00',
      remainingAmount: '1000000.00',
      loanDate: '2026-10-20T00:00:00.000Z',
      dueDate: '2026-11-22T00:00:00.000Z',
      status: DebtStatus.PARTIAL,
      affectsCashNow: false,
      notes: 'Pinjaman talangan beli mic condenser',
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: '2026-10-20T08:00:00.000Z',
      updatedAt: '2026-11-05T14:00:00.000Z',
    },
    {
      id: 2,
      partyName: 'Toko Komputer Jaya',
      type: DebtType.DEBT,
      walletId: null,
      initialAmount: '800000.00',
      paidAmount: '0.00',
      remainingAmount: '800000.00',
      loanDate: '2026-11-01T00:00:00.000Z',
      dueDate: '2026-11-16T00:00:00.000Z',
      status: DebtStatus.OVERDUE,
      affectsCashNow: false,
      notes: 'Sisa pembayaran upgrade RAM DDR5',
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: '2026-11-01T08:00:00.000Z',
      updatedAt: '2026-11-01T08:00:00.000Z',
    },
    {
      id: 3,
      partyName: 'Dimas Wijaya',
      type: DebtType.RECEIVABLE,
      walletId: null,
      initialAmount: '1200000.00',
      paidAmount: '600000.00',
      remainingAmount: '600000.00',
      loanDate: '2026-10-28T00:00:00.000Z',
      dueDate: '2026-11-21T00:00:00.000Z',
      status: DebtStatus.PARTIAL,
      affectsCashNow: false,
      notes: 'Pinjaman keperluan mendadak',
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: '2026-10-28T08:00:00.000Z',
      updatedAt: '2026-11-10T16:15:00.000Z',
    },
    {
      id: 4,
      partyName: 'Fajar Ramadhan',
      type: DebtType.RECEIVABLE,
      walletId: null,
      initialAmount: '450000.00',
      paidAmount: '0.00',
      remainingAmount: '450000.00',
      loanDate: '2026-11-12T00:00:00.000Z',
      dueDate: '2026-11-29T00:00:00.000Z',
      status: DebtStatus.UNPAID,
      affectsCashNow: false,
      notes: 'Talangan bayar patungan turnamen',
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: '2026-11-12T08:00:00.000Z',
      updatedAt: '2026-11-12T08:00:00.000Z',
    },
    {
      id: 5,
      partyName: 'Koperasi Kantor Lama',
      type: DebtType.DEBT,
      walletId: null,
      initialAmount: '500000.00',
      paidAmount: '500000.00',
      remainingAmount: '0.00',
      loanDate: '2026-09-01T00:00:00.000Z',
      dueDate: '2026-10-15T00:00:00.000Z',
      status: DebtStatus.PAID,
      affectsCashNow: false,
      notes: 'Sudah lunas dan diarsipkan dari daftar aktif',
      isDeleted: true,
      deletedAt: '2026-11-01T10:30:00.000Z',
      deleteReason: 'Pinjaman sudah lunas dan dipindahkan ke arsip riwayat',
      createdAt: '2026-09-01T08:00:00.000Z',
      updatedAt: '2026-11-01T10:30:00.000Z',
    },
  ];

  debtPayments: MockDebtPayment[] = [
    {
      id: 1,
      debtId: 1,
      walletId: 1,
      paymentDate: '2026-11-05T00:00:00.000Z',
      amount: '500000.00',
      notes: 'Cicilan pertama',
      status: DebtPaymentStatus.VALID,
      cancelledAt: null,
      cancelReason: null,
      createdAt: '2026-11-05T14:00:00.000Z',
    },
    {
      id: 2,
      debtId: 3,
      walletId: 2,
      paymentDate: '2026-11-10T00:00:00.000Z',
      amount: '600000.00',
      notes: 'Transfer cicilan pertama dari Dimas',
      status: DebtPaymentStatus.VALID,
      cancelledAt: null,
      cancelReason: null,
      createdAt: '2026-11-10T16:15:00.000Z',
    },
    {
      id: 3,
      debtId: 5,
      walletId: 1,
      paymentDate: '2026-10-10T00:00:00.000Z',
      amount: '500000.00',
      notes: 'Pelunasan penuh via BCA',
      status: DebtPaymentStatus.VALID,
      cancelledAt: null,
      cancelReason: null,
      createdAt: '2026-10-10T11:20:00.000Z',
    },
  ];

  debtAuditLogs: MockDebtAuditLog[] = [
    {
      id: 1,
      debtId: 1,
      walletId: 1,
      paymentId: 1,
      action: DebtAuditAction.PAYMENT_ADDED,
      previousAmount: null,
      newAmount: '500000.00',
      description: 'Cicilan utang Rp500.000 kepada Rizky Pratama dibayar melalui BCA.',
      createdAt: '2026-11-05T14:00:00.000Z',
    },
    {
      id: 2,
      debtId: 3,
      walletId: 2,
      paymentId: 2,
      action: DebtAuditAction.PAYMENT_ADDED,
      previousAmount: null,
      newAmount: '600000.00',
      description: 'Pembayaran piutang Rp600.000 dari Dimas Wijaya masuk ke DANA.',
      createdAt: '2026-11-10T16:15:00.000Z',
    },
    {
      id: 3,
      debtId: 5,
      walletId: null,
      paymentId: null,
      action: DebtAuditAction.DEBT_ARCHIVED,
      previousAmount: '500000.00',
      newAmount: '0.00',
      description: 'Catatan utang Koperasi Kantor Lama diarsipkan.',
      createdAt: '2026-11-01T10:30:00.000Z',
    },
  ];

  runningDebtAccounts: MockRunningDebtAccount[] = [
    {
      id: 1,
      storeName: 'Warung Mbak Sari',
      ownerName: 'Mbak Sari',
      phoneNumber: '0812-3456-7890',
      address: 'Jl. Melati No. 12',
      initialBalance: '50000.00',
      totalCharged: '135000.00',
      totalPaid: '100000.00',
      currentBalance: '85000.00',
      startDate: '2026-11-01T00:00:00.000Z',
      dueDate: '2026-12-05T00:00:00.000Z',
      lastTransactionAt: '2026-11-28T00:00:00.000Z',
      status: RunningDebtStatus.ACTIVE,
      notes: 'Belanja kebutuhan dapur & galon air harian',
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: '2026-11-01T08:00:00.000Z',
      updatedAt: '2026-11-28T10:00:00.000Z',
    },
    {
      id: 2,
      storeName: 'Warung Kopi Pak Budi',
      ownerName: 'Pak Budi',
      phoneNumber: '0813-9876-5432',
      address: 'Dekat pos ronda RW 03',
      initialBalance: '0.00',
      totalCharged: '75000.00',
      totalPaid: '75000.00',
      currentBalance: '0.00',
      startDate: '2026-10-15T00:00:00.000Z',
      dueDate: null,
      lastTransactionAt: '2026-11-15T00:00:00.000Z',
      status: RunningDebtStatus.SETTLED,
      notes: 'Jajan kopi & gorengan malam saat live stream',
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: '2026-10-15T08:00:00.000Z',
      updatedAt: '2026-11-15T21:00:00.000Z',
    },
  ];

  runningDebtEntries: MockRunningDebtEntry[] = [
    {
      id: 1,
      accountId: 1,
      entryType: RunningDebtEntryType.CHARGE,
      status: RunningDebtEntryStatus.VALID,
      transactionDate: '2026-11-10T00:00:00.000Z',
      description: 'Beras 5kg + Minyak Goreng 2L',
      amount: '95000.00',
      balanceAfter: '145000.00',
      walletId: null,
      cashTransactionId: null,
      idempotencyKey: null,
      notes: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: '2026-11-10T09:00:00.000Z',
    },
    {
      id: 2,
      accountId: 1,
      entryType: RunningDebtEntryType.PAYMENT,
      status: RunningDebtEntryStatus.VALID,
      transactionDate: '2026-11-15T00:00:00.000Z',
      description: 'Pembayaran utang warung (Tunai)',
      amount: '100000.00',
      balanceAfter: '45000.00',
      walletId: 4,
      cashTransactionId: 4,
      idempotencyKey: null,
      notes: 'Cicil sebagian pakai uang tunai',
      cancelledAt: null,
      cancelReason: null,
      createdAt: '2026-11-15T18:00:00.000Z',
    },
    {
      id: 3,
      accountId: 1,
      entryType: RunningDebtEntryType.CHARGE,
      status: RunningDebtEntryStatus.VALID,
      transactionDate: '2026-11-28T00:00:00.000Z',
      description: 'Telur 1kg + Galon Aqua',
      amount: '40000.00',
      balanceAfter: '85000.00',
      walletId: null,
      cashTransactionId: null,
      idempotencyKey: null,
      notes: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: '2026-11-28T10:00:00.000Z',
    },
    {
      id: 4,
      accountId: 2,
      entryType: RunningDebtEntryType.CHARGE,
      status: RunningDebtEntryStatus.VALID,
      transactionDate: '2026-11-05T00:00:00.000Z',
      description: 'Kopi hitam & gorengan 1 minggu',
      amount: '75000.00',
      balanceAfter: '75000.00',
      walletId: null,
      cashTransactionId: null,
      idempotencyKey: null,
      notes: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: '2026-11-05T22:00:00.000Z',
    },
    {
      id: 5,
      accountId: 2,
      entryType: RunningDebtEntryType.PAYMENT,
      status: RunningDebtEntryStatus.VALID,
      transactionDate: '2026-11-15T00:00:00.000Z',
      description: 'Pelunasan utang warung (DANA)',
      amount: '75000.00',
      balanceAfter: '0.00',
      walletId: 2,
      cashTransactionId: 5,
      idempotencyKey: null,
      notes: 'Lunas via QRIS DANA',
      cancelledAt: null,
      cancelReason: null,
      createdAt: '2026-11-15T21:00:00.000Z',
    },
  ];

  runningDebtAuditLogs: MockRunningDebtAuditLog[] = [
    {
      id: 1,
      accountId: 1,
      entryId: null,
      walletId: null,
      action: RunningDebtAuditAction.ACCOUNT_CREATED,
      previousAmount: '0.00',
      newAmount: '50000.00',
      description: 'Akun utang berjalan "Warung Mbak Sari" dibuat dengan saldo awal Rp50.000,00.',
      createdAt: '2026-11-01T08:00:00.000Z',
    },
    {
      id: 2,
      accountId: 1,
      entryId: 2,
      walletId: 4,
      action: RunningDebtAuditAction.PAYMENT_ADDED,
      previousAmount: '145000.00',
      newAmount: '45000.00',
      description: 'Pembayaran Rp100.000,00 untuk Warung Mbak Sari melalui Tunai.',
      createdAt: '2026-11-15T18:00:00.000Z',
    },
  ];

  cashTransactions: MockCashTransaction[] = [
    {
      id: 1,
      walletId: 1,
      transactionDate: '2026-11-05T00:00:00.000Z',
      direction: CashFlowDirection.OUTFLOW,
      classification: LedgerClassification.DEBT_REPAYMENT,
      amount: '500000.00',
      balanceAfter: '12450000.00',
      referenceType: CashReferenceType.DEBT_PAYMENT,
      referenceId: 1,
      reversalOfId: null,
      description: 'Pembayaran utang ke Rizky Pratama',
      isVoided: false,
      voidedAt: null,
      createdAt: '2026-11-05T14:00:00.000Z',
    },
    {
      id: 2,
      walletId: 2,
      transactionDate: '2026-11-10T00:00:00.000Z',
      direction: CashFlowDirection.INFLOW,
      classification: LedgerClassification.RECEIVABLE_REPAYMENT,
      amount: '600000.00',
      balanceAfter: '1840500.00',
      referenceType: CashReferenceType.DEBT_PAYMENT,
      referenceId: 2,
      reversalOfId: null,
      description: 'Penerimaan piutang dari Dimas Wijaya',
      isVoided: false,
      voidedAt: null,
      createdAt: '2026-11-10T16:15:00.000Z',
    },
    {
      id: 3,
      walletId: 1,
      transactionDate: '2026-10-10T00:00:00.000Z',
      direction: CashFlowDirection.OUTFLOW,
      classification: LedgerClassification.DEBT_REPAYMENT,
      amount: '500000.00',
      balanceAfter: '12950000.00',
      referenceType: CashReferenceType.DEBT_PAYMENT,
      referenceId: 3,
      reversalOfId: null,
      description: 'Pelunasan utang Koperasi Kantor Lama',
      isVoided: false,
      voidedAt: null,
      createdAt: '2026-10-10T11:20:00.000Z',
    },
    {
      id: 4,
      walletId: 4,
      transactionDate: '2026-11-15T00:00:00.000Z',
      direction: CashFlowDirection.OUTFLOW,
      classification: LedgerClassification.RUNNING_DEBT_PAYMENT,
      amount: '100000.00',
      balanceAfter: '785000.00',
      referenceType: CashReferenceType.RUNNING_DEBT_ENTRY,
      referenceId: 2,
      reversalOfId: null,
      description: 'Pembayaran utang warung Warung Mbak Sari',
      isVoided: false,
      voidedAt: null,
      createdAt: '2026-11-15T18:00:00.000Z',
    },
    {
      id: 5,
      walletId: 2,
      transactionDate: '2026-11-15T00:00:00.000Z',
      direction: CashFlowDirection.OUTFLOW,
      classification: LedgerClassification.RUNNING_DEBT_PAYMENT,
      amount: '75000.00',
      balanceAfter: '1840500.00',
      referenceType: CashReferenceType.RUNNING_DEBT_ENTRY,
      referenceId: 5,
      reversalOfId: null,
      description: 'Pelunasan utang warung Warung Kopi Pak Budi',
      isVoided: false,
      voidedAt: null,
      createdAt: '2026-11-15T21:00:00.000Z',
    },
  ];

  private genId(): number {
    this.nextId += 1;
    return this.nextId;
  }

  private getWalletAllocatedCents(walletId: number, excludeGoalId?: number): bigint {
    const reservedStatuses = new Set<SavingsGoalStatus>([
      SavingsGoalStatus.ACTIVE,
      SavingsGoalStatus.ACHIEVED,
      SavingsGoalStatus.PAUSED,
    ]);
    let total = 0n;
    for (const alloc of this.savingsAllocations) {
      if (alloc.walletId !== walletId) continue;
      if (excludeGoalId !== undefined && alloc.goalId === excludeGoalId) continue;
      const goal = this.savingsGoals.find((g) => g.id === alloc.goalId);
      if (!goal || goal.isDeleted || !reservedStatuses.has(goal.status)) continue;
      const cents = decimalToCents(alloc.allocatedAmount);
      if (cents > 0n) total += cents;
    }
    return total;
  }

  private getWalletAvailableCents(walletId: number): bigint {
    const wallet = this.wallets.find((w) => w.id === walletId);
    if (!wallet) {
      throw new AppError(`Dompet dengan ID ${walletId} tidak ditemukan.`, 404, 'WALLET_NOT_FOUND');
    }
    const currentCents = decimalToCents(wallet.currentBalance);
    const allocatedCents = this.getWalletAllocatedCents(walletId);
    return currentCents > allocatedCents ? currentCents - allocatedCents : 0n;
  }

  private recordCashTx(input: {
    walletId: number;
    transactionDate: Date;
    direction: CashFlowDirection;
    classification: LedgerClassification;
    amount: string | number;
    referenceType: CashReferenceType;
    referenceId: number;
    reversalOfId?: number | null;
    description: string;
  }): MockCashTransaction {
    const wallet = this.wallets.find((w) => w.id === input.walletId);
    if (!wallet) {
      throw new AppError(`Dompet dengan ID ${input.walletId} tidak ditemukan.`, 404, 'WALLET_NOT_FOUND');
    }
    if (!wallet.isActive) {
      throw new AppError(`Dompet "${wallet.name}" berstatus nonaktif.`, 400, 'WALLET_INACTIVE');
    }
    const amountCents = decimalToCents(input.amount);
    const currentCents = decimalToCents(wallet.currentBalance);
    const nextCents =
      input.direction === CashFlowDirection.INFLOW
        ? currentCents + amountCents
        : currentCents - amountCents;
    if (nextCents < 0n) {
      throw new AppError(
        `Saldo dompet "${wallet.name}" tidak mencukupi untuk transaksi keluar sebesar Rp${centsToDecimalString(amountCents)}.`,
        400,
        'INSUFFICIENT_WALLET_BALANCE'
      );
    }
    const balanceAfter = centsToDecimalString(nextCents);
    wallet.currentBalance = balanceAfter;
    wallet.updatedAt = nowIso();

    const entry: MockCashTransaction = {
      id: this.genId(),
      walletId: input.walletId,
      transactionDate: toIsoDate(input.transactionDate),
      direction: input.direction,
      classification: input.classification,
      amount: centsToDecimalString(amountCents),
      balanceAfter,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      reversalOfId: input.reversalOfId ?? null,
      description: input.description.slice(0, 255),
      isVoided: false,
      voidedAt: null,
      createdAt: nowIso(),
    };
    this.cashTransactions.unshift(entry);
    return entry;
  }

  // --- WALLETS ---
  listWalletsWithAllocations() {
    return this.wallets.map((w) => {
      const currentCents = decimalToCents(w.currentBalance);
      const allocatedCents = this.getWalletAllocatedCents(w.id);
      const availableCents = currentCents > allocatedCents ? currentCents - allocatedCents : 0n;
      return {
        ...w,
        allocatedAmount: centsToDecimalString(allocatedCents),
        availableBalance: centsToDecimalString(availableCents),
      };
    });
  }

  listExpenseCategories() {
    return this.expenseCategories;
  }

  createWallet(input: {
    name: string;
    type: WalletType;
    initialBalance: string | number;
    description?: string;
    isActive: boolean;
  }) {
    const trimmedName = input.name.trim();
    if (this.wallets.some((w) => w.name.toLowerCase() === trimmedName.toLowerCase())) {
      throw new AppError(`Dompet dengan nama "${trimmedName}" sudah terdaftar.`, 409, 'DUPLICATE_WALLET');
    }
    const initialCents = decimalToCents(input.initialBalance);
    const initialStr = centsToDecimalString(initialCents);
    const ts = nowIso();
    const wallet: MockWallet = {
      id: this.genId(),
      name: trimmedName,
      type: input.type,
      initialBalance: initialStr,
      currentBalance: '0.00',
      description: input.description?.trim() || null,
      isActive: input.isActive,
      createdAt: ts,
      updatedAt: ts,
    };
    this.wallets.push(wallet);
    if (initialCents > 0n) {
      this.recordCashTx({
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
    return wallet;
  }

  updateWallet(
    walletId: number,
    input: { name?: string; type?: WalletType; description?: string | null; isActive?: boolean }
  ) {
    const wallet = this.wallets.find((w) => w.id === walletId);
    if (!wallet) {
      throw new AppError(`Dompet dengan ID ${walletId} tidak ditemukan.`, 404, 'WALLET_NOT_FOUND');
    }
    const nextName = input.name?.trim();
    if (nextName && nextName !== wallet.name) {
      if (this.wallets.some((w) => w.id !== walletId && w.name.toLowerCase() === nextName.toLowerCase())) {
        throw new AppError(`Dompet dengan nama "${nextName}" sudah terdaftar.`, 409, 'DUPLICATE_WALLET');
      }
      wallet.name = nextName;
    }
    if (input.type) wallet.type = input.type;
    if (input.description !== undefined) wallet.description = input.description?.trim() || null;
    if (input.isActive !== undefined) wallet.isActive = input.isActive;
    wallet.updatedAt = nowIso();
    return wallet;
  }

  // --- SAVINGS GOALS ---
  private buildGoalDto(goal: MockSavingsGoal) {
    return {
      ...goal,
      allocations: this.savingsAllocations.filter((a) => a.goalId === goal.id),
      contributions: this.savingsContributions
        .filter((c) => c.goalId === goal.id)
        .sort((a, b) => b.contributionDate.localeCompare(a.contributionDate) || b.id - a.id),
      auditLogs: this.savingsAuditLogs
        .filter((l) => l.goalId === goal.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  }

  listSavingsGoals(includeArchived = true) {
    return this.savingsGoals
      .filter((g) => (includeArchived ? true : !g.isDeleted && g.status !== SavingsGoalStatus.ARCHIVED))
      .sort((a, b) => Number(a.isDeleted) - Number(b.isDeleted) || b.createdAt.localeCompare(a.createdAt))
      .map((g) => this.buildGoalDto(g));
  }

  getSavingsGoalDetail(goalId: number) {
    const goal = this.savingsGoals.find((g) => g.id === goalId);
    if (!goal) {
      throw new AppError('Target tabungan tidak ditemukan.', 404, 'GOAL_NOT_FOUND');
    }
    return this.buildGoalDto(goal);
  }

  createSavingsGoal(input: {
    name: string;
    imageUrl?: string | null;
    category: SavingsGoalCategory;
    description?: string | null;
    targetAmount: string | number;
    startDate: Date;
    targetDate?: Date | null;
    priority: SavingsGoalPriority;
    notes?: string | null;
    status: SavingsGoalStatus;
    linkedWalletIds?: number[];
  }) {
    const targetCents = decimalToCents(input.targetAmount);
    if (targetCents <= 0n) {
      throw new AppError('Target nominal harus lebih besar dari Rp0.', 400, 'INVALID_AMOUNT');
    }
    const targetStr = centsToDecimalString(targetCents);
    const ts = nowIso();
    const goal: MockSavingsGoal = {
      id: this.genId(),
      name: input.name.trim(),
      imageUrl: input.imageUrl?.trim() || null,
      category: input.category,
      description: input.description?.trim() || null,
      targetAmount: targetStr,
      startDate: toIsoDate(input.startDate),
      targetDate: input.targetDate ? toIsoDate(input.targetDate) : null,
      priority: input.priority,
      notes: input.notes?.trim() || null,
      status: input.status,
      previousStatus: null,
      purchasedExpenseId: null,
      purchasedExpense: null,
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: ts,
      updatedAt: ts,
    };
    this.savingsGoals.push(goal);

    for (const wid of Array.from(new Set(input.linkedWalletIds ?? []))) {
      this.savingsAllocations.push({
        id: this.genId(),
        goalId: goal.id,
        walletId: wid,
        allocatedAmount: '0.00',
        createdAt: ts,
        updatedAt: ts,
      });
    }

    this.savingsAuditLogs.unshift({
      id: this.genId(),
      goalId: goal.id,
      walletId: null,
      contributionId: null,
      action: SavingsAuditAction.GOAL_CREATED,
      previousAmount: null,
      newAmount: targetStr,
      description: `Target "${goal.name}" dibuat dengan target Rp${targetStr}.`,
      createdAt: ts,
    });

    return this.buildGoalDto(goal);
  }

  updateSavingsGoal(
    goalId: number,
    input: {
      name?: string;
      imageUrl?: string | null;
      category?: SavingsGoalCategory;
      description?: string | null;
      targetAmount?: string | number;
      startDate?: Date;
      targetDate?: Date | null;
      priority?: SavingsGoalPriority;
      notes?: string | null;
      status?: SavingsGoalStatus;
      linkedWalletIds?: number[];
    }
  ) {
    const goal = this.savingsGoals.find((g) => g.id === goalId);
    if (!goal || goal.isDeleted || goal.status === SavingsGoalStatus.ARCHIVED) {
      throw new AppError('Target tabungan tidak ditemukan atau sedang diarsipkan.', 404, 'GOAL_NOT_FOUND');
    }
    const prevTarget = goal.targetAmount;
    if (input.name !== undefined) goal.name = input.name.trim();
    if (input.imageUrl !== undefined) goal.imageUrl = input.imageUrl?.trim() || null;
    if (input.category !== undefined) goal.category = input.category;
    if (input.description !== undefined) goal.description = input.description?.trim() || null;
    if (input.targetAmount !== undefined) {
      goal.targetAmount = centsToDecimalString(decimalToCents(input.targetAmount));
    }
    if (input.startDate !== undefined) goal.startDate = toIsoDate(input.startDate);
    if (input.targetDate !== undefined) {
      goal.targetDate = input.targetDate ? toIsoDate(input.targetDate) : null;
    }
    if (input.priority !== undefined) goal.priority = input.priority;
    if (input.notes !== undefined) goal.notes = input.notes?.trim() || null;
    if (input.status !== undefined) goal.status = input.status;
    goal.updatedAt = nowIso();

    if (input.linkedWalletIds) {
      const uniqueIds = Array.from(new Set(input.linkedWalletIds));
      for (const wid of uniqueIds) {
        if (!this.savingsAllocations.some((a) => a.goalId === goalId && a.walletId === wid)) {
          this.savingsAllocations.push({
            id: this.genId(),
            goalId,
            walletId: wid,
            allocatedAmount: '0.00',
            createdAt: nowIso(),
            updatedAt: nowIso(),
          });
        }
      }
      this.savingsAllocations = this.savingsAllocations.filter(
        (a) =>
          a.goalId !== goalId ||
          uniqueIds.includes(a.walletId) ||
          decimalToCents(a.allocatedAmount) > 0n
      );
    }

    this.savingsAuditLogs.unshift({
      id: this.genId(),
      goalId,
      walletId: null,
      contributionId: null,
      action: SavingsAuditAction.GOAL_UPDATED,
      previousAmount: prevTarget,
      newAmount: goal.targetAmount,
      description: `Informasi target "${goal.name}" diperbarui.`,
      createdAt: nowIso(),
    });

    return this.buildGoalDto(goal);
  }

  updateSavingsGoalStatus(goalId: number, nextStatus: SavingsGoalStatus) {
    const goal = this.savingsGoals.find((g) => g.id === goalId);
    if (!goal || goal.isDeleted || goal.status === SavingsGoalStatus.ARCHIVED) {
      throw new AppError('Target tabungan tidak ditemukan atau sedang diarsipkan.', 404, 'GOAL_NOT_FOUND');
    }
    const prevStatus = goal.status;
    if (nextStatus === SavingsGoalStatus.CANCELLED || nextStatus === SavingsGoalStatus.COMPLETED) {
      let released = 0n;
      for (const a of this.savingsAllocations) {
        if (a.goalId === goalId) {
          released += decimalToCents(a.allocatedAmount);
          a.allocatedAmount = '0.00';
          a.updatedAt = nowIso();
        }
      }
      if (released > 0n) {
        this.savingsAuditLogs.unshift({
          id: this.genId(),
          goalId,
          walletId: null,
          contributionId: null,
          action: SavingsAuditAction.ALLOCATION_RELEASED,
          previousAmount: centsToDecimalString(released),
          newAmount: '0.00',
          description: `Alokasi dana Rp${centsToDecimalString(released)} dilepaskan kembali ke saldo tersedia dompet.`,
          createdAt: nowIso(),
        });
      }
    }
    goal.status = nextStatus;
    goal.updatedAt = nowIso();
    this.savingsAuditLogs.unshift({
      id: this.genId(),
      goalId,
      walletId: null,
      contributionId: null,
      action: SavingsAuditAction.STATUS_CHANGED,
      previousAmount: null,
      newAmount: null,
      description: `Status target "${goal.name}" diubah dari ${prevStatus} menjadi ${nextStatus}.`,
      createdAt: nowIso(),
    });
    return this.buildGoalDto(goal);
  }

  addSavingsContribution(input: {
    goalId: number;
    walletId: number;
    amount: string | number;
    contributionDate: Date;
    note?: string;
  }) {
    const goal = this.savingsGoals.find((g) => g.id === input.goalId);
    if (!goal || goal.isDeleted || goal.status === SavingsGoalStatus.ARCHIVED) {
      throw new AppError('Target tabungan tidak ditemukan atau sedang diarsipkan.', 404, 'GOAL_NOT_FOUND');
    }
    const wallet = this.wallets.find((w) => w.id === input.walletId);
    if (!wallet || !wallet.isActive) {
      throw new AppError('Dompet sumber tidak ditemukan atau nonaktif.', 400, 'WALLET_INACTIVE');
    }
    const amountCents = decimalToCents(input.amount);
    const availableCents = this.getWalletAvailableCents(input.walletId);
    if (amountCents > availableCents) {
      throw new AppError(
        `Saldo tersedia ${wallet.name} (Rp${centsToDecimalString(availableCents)}) tidak mencukupi.`,
        400,
        'INSUFFICIENT_AVAILABLE_BALANCE'
      );
    }
    const amountStr = centsToDecimalString(amountCents);
    const ts = nowIso();
    const contribution: MockSavingsContribution = {
      id: this.genId(),
      goalId: input.goalId,
      walletId: input.walletId,
      amount: amountStr,
      contributionDate: toIsoDate(input.contributionDate),
      note: input.note?.trim() || null,
      status: SavingsContributionStatus.VALID,
      cancelledAt: null,
      createdAt: ts,
      updatedAt: ts,
    };
    this.savingsContributions.unshift(contribution);

    const existingAlloc = this.savingsAllocations.find(
      (a) => a.goalId === input.goalId && a.walletId === input.walletId
    );
    if (existingAlloc) {
      existingAlloc.allocatedAmount = centsToDecimalString(
        decimalToCents(existingAlloc.allocatedAmount) + amountCents
      );
      existingAlloc.updatedAt = ts;
    } else {
      this.savingsAllocations.push({
        id: this.genId(),
        goalId: input.goalId,
        walletId: input.walletId,
        allocatedAmount: amountStr,
        createdAt: ts,
        updatedAt: ts,
      });
    }

    this.savingsAuditLogs.unshift({
      id: this.genId(),
      goalId: input.goalId,
      walletId: input.walletId,
      contributionId: contribution.id,
      action: SavingsAuditAction.CONTRIBUTION_ADDED,
      previousAmount: null,
      newAmount: amountStr,
      description: `Setoran alokasi Rp${amountStr} dari dompet ${wallet.name}.`,
      createdAt: ts,
    });

    const totalCollected = this.savingsContributions
      .filter((c) => c.goalId === input.goalId && c.status === SavingsContributionStatus.VALID)
      .reduce((s, c) => s + decimalToCents(c.amount), 0n);
    if (goal.status === SavingsGoalStatus.ACTIVE && totalCollected >= decimalToCents(goal.targetAmount)) {
      goal.status = SavingsGoalStatus.ACHIEVED;
      goal.updatedAt = ts;
    }

    return contribution;
  }

  editSavingsContribution(
    contributionId: number,
    input: { walletId: number; amount: string | number; contributionDate: Date; note?: string }
  ) {
    const existing = this.savingsContributions.find((c) => c.id === contributionId);
    if (!existing || existing.status !== SavingsContributionStatus.VALID) {
      throw new AppError('Setoran tidak ditemukan atau sudah dibatalkan.', 400, 'INVALID_CONTRIBUTION');
    }
    const prevAmountCents = decimalToCents(existing.amount);
    const nextAmountCents = decimalToCents(input.amount);
    const availableCents = this.getWalletAvailableCents(input.walletId);
    const maxAllowed =
      input.walletId === existing.walletId ? availableCents + prevAmountCents : availableCents;
    if (nextAmountCents > maxAllowed) {
      throw new AppError('Saldo tersedia dompet tidak mencukupi perubahan setoran.', 400, 'INSUFFICIENT_AVAILABLE_BALANCE');
    }

    const prevAlloc = this.savingsAllocations.find(
      (a) => a.goalId === existing.goalId && a.walletId === existing.walletId
    );
    if (prevAlloc) {
      const rem = decimalToCents(prevAlloc.allocatedAmount) - prevAmountCents;
      prevAlloc.allocatedAmount = centsToDecimalString(rem > 0n ? rem : 0n);
      prevAlloc.updatedAt = nowIso();
    }

    const nextAlloc = this.savingsAllocations.find(
      (a) => a.goalId === existing.goalId && a.walletId === input.walletId
    );
    if (nextAlloc) {
      nextAlloc.allocatedAmount = centsToDecimalString(
        decimalToCents(nextAlloc.allocatedAmount) + nextAmountCents
      );
      nextAlloc.updatedAt = nowIso();
    } else {
      this.savingsAllocations.push({
        id: this.genId(),
        goalId: existing.goalId,
        walletId: input.walletId,
        allocatedAmount: centsToDecimalString(nextAmountCents),
        createdAt: nowIso(),
        updatedAt: nowIso(),
      });
    }

    existing.walletId = input.walletId;
    existing.amount = centsToDecimalString(nextAmountCents);
    existing.contributionDate = toIsoDate(input.contributionDate);
    existing.note = input.note?.trim() || null;
    existing.updatedAt = nowIso();

    return existing;
  }

  cancelSavingsContribution(contributionId: number) {
    const existing = this.savingsContributions.find((c) => c.id === contributionId);
    if (!existing || existing.status === SavingsContributionStatus.CANCELLED) {
      throw new AppError('Setoran sudah dibatalkan atau tidak ditemukan.', 400, 'INVALID_CONTRIBUTION');
    }
    const amountCents = decimalToCents(existing.amount);
    existing.status = SavingsContributionStatus.CANCELLED;
    existing.cancelledAt = nowIso();
    existing.updatedAt = nowIso();

    const alloc = this.savingsAllocations.find(
      (a) => a.goalId === existing.goalId && a.walletId === existing.walletId
    );
    if (alloc) {
      const rem = decimalToCents(alloc.allocatedAmount) - amountCents;
      alloc.allocatedAmount = centsToDecimalString(rem > 0n ? rem : 0n);
      alloc.updatedAt = nowIso();
    }

    return existing;
  }

  purchaseSavingsGoal(input: {
    goalId: number;
    title: string;
    purchaseDate: Date;
    actualAmount: string | number;
    paymentMode: 'ALLOCATED' | 'SINGLE_WALLET';
    singleWalletId?: number;
    topUpWalletId?: number;
  }) {
    const goal = this.savingsGoals.find((g) => g.id === input.goalId);
    if (!goal) {
      throw new AppError('Target tabungan tidak ditemukan.', 404, 'GOAL_NOT_FOUND');
    }
    const actualCents = decimalToCents(input.actualAmount);
    const goalAllocs = this.savingsAllocations.filter(
      (a) => a.goalId === goal.id && decimalToCents(a.allocatedAmount) > 0n
    );
    const totalAllocated = goalAllocs.reduce((s, a) => s + decimalToCents(a.allocatedAmount), 0n);

    const allocSnapshot = goalAllocs.map((a) => ({
      walletId: a.walletId,
      allocatedCents: decimalToCents(a.allocatedAmount),
    }));

    // Release allocations first
    for (const a of goalAllocs) {
      a.allocatedAmount = '0.00';
      a.updatedAt = nowIso();
    }

    const expenseId = this.genId();
    if (input.paymentMode === 'SINGLE_WALLET') {
      const wid = input.singleWalletId ?? this.wallets[0]?.id;
      if (!wid) throw new AppError('Dompet pembayaran wajib dipilih.', 400, 'WALLET_REQUIRED');
      this.recordCashTx({
        walletId: wid,
        transactionDate: input.purchaseDate,
        direction: CashFlowDirection.OUTFLOW,
        classification: LedgerClassification.EXPENSE,
        amount: centsToDecimalString(actualCents),
        referenceType: CashReferenceType.EXPENSE,
        referenceId: expenseId,
        description: `Pembelian target "${goal.name}": ${input.title}`,
      });
    } else {
      let remaining = actualCents;
      for (const item of allocSnapshot) {
        if (remaining <= 0n) break;
        const take = item.allocatedCents < remaining ? item.allocatedCents : remaining;
        if (take > 0n) {
          this.recordCashTx({
            walletId: item.walletId,
            transactionDate: input.purchaseDate,
            direction: CashFlowDirection.OUTFLOW,
            classification: LedgerClassification.EXPENSE,
            amount: centsToDecimalString(take),
            referenceType: CashReferenceType.EXPENSE,
            referenceId: expenseId,
            description: `Pembelian target "${goal.name}": ${input.title}`,
          });
          remaining -= take;
        }
      }
      if (remaining > 0n) {
        const wid = input.topUpWalletId ?? this.wallets[0]?.id;
        if (!wid) throw new AppError('Dompet penutup kekurangan dana wajib dipilih.', 400, 'WALLET_REQUIRED');
        this.recordCashTx({
          walletId: wid,
          transactionDate: input.purchaseDate,
          direction: CashFlowDirection.OUTFLOW,
          classification: LedgerClassification.EXPENSE,
          amount: centsToDecimalString(remaining),
          referenceType: CashReferenceType.EXPENSE,
          referenceId: expenseId,
          description: `Pembelian target "${goal.name}": ${input.title}`,
        });
      }
    }

    goal.status = SavingsGoalStatus.PURCHASED;
    goal.purchasedExpenseId = expenseId;
    goal.purchasedExpense = {
      id: expenseId,
      title: input.title,
      amount: centsToDecimalString(actualCents),
      transactionDate: toIsoDate(input.purchaseDate),
    };
    goal.updatedAt = nowIso();

    const releasedSurplusCents = totalAllocated > actualCents ? totalAllocated - actualCents : 0n;
    return {
      goal: this.buildGoalDto(goal),
      releasedSurplus: centsToDecimalString(releasedSurplusCents),
    };
  }

  deleteOrArchiveSavingsGoal(goalId: number, reason: string) {
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3) {
      throw new AppError('Alasan penghapusan wajib diisi minimal 3 karakter.', 400, 'INVALID_REASON');
    }
    const goal = this.savingsGoals.find((g) => g.id === goalId);
    if (!goal || goal.isDeleted || goal.status === SavingsGoalStatus.ARCHIVED) {
      throw new AppError('Target tabungan tidak ditemukan atau sudah diarsipkan.', 404, 'GOAL_NOT_FOUND');
    }
    const contribCount = this.savingsContributions.filter((c) => c.goalId === goalId).length;
    const hasPurchase = Boolean(goal.purchasedExpenseId) || goal.status === SavingsGoalStatus.PURCHASED;

    if (contribCount === 0 && !hasPurchase) {
      this.savingsAllocations = this.savingsAllocations.filter((a) => a.goalId !== goalId);
      this.savingsGoals = this.savingsGoals.filter((g) => g.id !== goalId);
      return { mode: 'PERMANENT_DELETE' as const, deletedId: goalId, releasedAmount: '0.00' };
    }

    let releasedCents = 0n;
    for (const a of this.savingsAllocations) {
      if (a.goalId === goalId) {
        releasedCents += decimalToCents(a.allocatedAmount);
        a.allocatedAmount = '0.00';
        a.updatedAt = nowIso();
      }
    }
    goal.previousStatus = goal.status;
    goal.status = SavingsGoalStatus.ARCHIVED;
    goal.isDeleted = true;
    goal.deletedAt = nowIso();
    goal.deleteReason = trimmedReason;
    goal.updatedAt = nowIso();

    return {
      mode: 'ARCHIVE' as const,
      deletedId: goalId,
      releasedAmount: centsToDecimalString(releasedCents),
    };
  }

  restoreSavingsGoal(goalId: number) {
    const goal = this.savingsGoals.find((g) => g.id === goalId);
    if (!goal || (!goal.isDeleted && goal.status !== SavingsGoalStatus.ARCHIVED)) {
      throw new AppError('Target arsip tidak ditemukan.', 404, 'ARCHIVED_GOAL_NOT_FOUND');
    }
    goal.status =
      goal.previousStatus && goal.previousStatus !== SavingsGoalStatus.ARCHIVED
        ? goal.previousStatus
        : SavingsGoalStatus.ACTIVE;
    goal.previousStatus = null;
    goal.isDeleted = false;
    goal.deletedAt = null;
    goal.deleteReason = null;
    goal.updatedAt = nowIso();

    // Restore allocations from valid contributions
    for (const c of this.savingsContributions) {
      if (c.goalId === goalId && c.status === SavingsContributionStatus.VALID) {
        const alloc = this.savingsAllocations.find(
          (a) => a.goalId === goalId && a.walletId === c.walletId
        );
        if (alloc) {
          alloc.allocatedAmount = centsToDecimalString(
            decimalToCents(alloc.allocatedAmount) + decimalToCents(c.amount)
          );
        } else {
          this.savingsAllocations.push({
            id: this.genId(),
            goalId,
            walletId: c.walletId,
            allocatedAmount: c.amount,
            createdAt: nowIso(),
            updatedAt: nowIso(),
          });
        }
      }
    }
    return this.buildGoalDto(goal);
  }

  // --- DEBTS & RECEIVABLES ---
  private recomputeDebt(debt: MockDebt) {
    const validPayments = this.debtPayments.filter(
      (p) => p.debtId === debt.id && p.status === DebtPaymentStatus.VALID
    );
    const paidCents = validPayments.reduce((s, p) => s + decimalToCents(p.amount), 0n);
    const initialCents = decimalToCents(debt.initialAmount);
    const remCents = initialCents > paidCents ? initialCents - paidCents : 0n;
    debt.paidAmount = centsToDecimalString(paidCents);
    debt.remainingAmount = centsToDecimalString(remCents);
    if (remCents === 0n) debt.status = DebtStatus.PAID;
    else if (paidCents > 0n) debt.status = DebtStatus.PARTIAL;
    else if (toDateOnly(debt.dueDate) < toDateOnly(new Date())) debt.status = DebtStatus.OVERDUE;
    else debt.status = DebtStatus.UNPAID;
    debt.updatedAt = nowIso();
  }

  listDebts(options: { type?: DebtType; includeArchived?: boolean } = {}) {
    const debts = this.debts
      .filter((d) => {
        if (options.type && d.type !== options.type) return false;
        if (!options.includeArchived && d.isDeleted) return false;
        return true;
      })
      .map((d) => ({
        ...d,
        payments: this.debtPayments
          .filter((p) => p.debtId === d.id)
          .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)),
        auditLogs: this.debtAuditLogs
          .filter((l) => l.debtId === d.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      }));

    const paymentIds = new Set(debts.flatMap((d) => d.payments.map((p) => p.id)));
    const cashTransactions = this.cashTransactions.filter(
      (tx) => tx.referenceType === CashReferenceType.DEBT_PAYMENT && paymentIds.has(tx.referenceId)
    );

    return { debts, cashTransactions };
  }

  createDebt(input: {
    type: DebtType;
    partyName: string;
    initialAmount: string | number;
    loanDate: Date;
    dueDate: Date;
    walletId?: number | null;
    affectsCashNow?: boolean;
    notes?: string | null;
  }) {
    const amountCents = decimalToCents(input.initialAmount);
    if (amountCents <= 0n) {
      throw new AppError('Nominal awal harus lebih besar dari Rp0.', 400, 'INVALID_AMOUNT');
    }
    const amountStr = centsToDecimalString(amountCents);
    const ts = nowIso();
    const debt: MockDebt = {
      id: this.genId(),
      partyName: input.partyName.trim(),
      type: input.type,
      walletId: input.affectsCashNow && input.walletId ? input.walletId : null,
      initialAmount: amountStr,
      paidAmount: '0.00',
      remainingAmount: amountStr,
      loanDate: toIsoDate(input.loanDate),
      dueDate: toIsoDate(input.dueDate),
      status:
        toDateOnly(input.dueDate) < toDateOnly(new Date())
          ? DebtStatus.OVERDUE
          : DebtStatus.UNPAID,
      affectsCashNow: Boolean(input.affectsCashNow && input.walletId),
      notes: input.notes?.trim() || null,
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: ts,
      updatedAt: ts,
    };
    this.debts.push(debt);
    this.debtAuditLogs.unshift({
      id: this.genId(),
      debtId: debt.id,
      walletId: debt.walletId,
      paymentId: null,
      action: DebtAuditAction.DEBT_CREATED,
      previousAmount: null,
      newAmount: amountStr,
      description: `${debt.type === DebtType.DEBT ? 'Utang kepada' : 'Piutang kepada'} ${debt.partyName} sebesar Rp${amountStr} dicatat.`,
      createdAt: ts,
    });
    return { ...debt, payments: [], auditLogs: this.debtAuditLogs.filter((l) => l.debtId === debt.id) };
  }

  addDebtPayment(input: {
    debtId: number;
    paymentDate: Date;
    amount: string | number;
    walletId: number;
    notes?: string | null;
    expectedType?: DebtType;
  }) {
    const debt = this.debts.find((d) => d.id === input.debtId);
    if (!debt || debt.isDeleted || (input.expectedType && debt.type !== input.expectedType)) {
      throw new AppError('Catatan utang/piutang tidak ditemukan atau sedang diarsipkan.', 404, 'DEBT_NOT_FOUND');
    }
    const amountCents = decimalToCents(input.amount);
    const remCents = decimalToCents(debt.remainingAmount);
    if (amountCents <= 0n || amountCents > remCents) {
      throw new AppError(
        'Nominal cicilan harus lebih besar dari Rp0 dan tidak boleh melebihi sisa tagihan.',
        400,
        'INVALID_PAYMENT_AMOUNT'
      );
    }
    const wallet = this.wallets.find((w) => w.id === input.walletId);
    if (!wallet || !wallet.isActive) {
      throw new AppError('Dompet tidak ditemukan atau berstatus nonaktif.', 400, 'WALLET_INACTIVE');
    }
    if (debt.type === DebtType.DEBT) {
      const avail = this.getWalletAvailableCents(input.walletId);
      if (amountCents > avail) {
        throw new AppError(
          `Saldo tersedia ${wallet.name} (Rp${centsToDecimalString(avail)}) tidak mencukupi.`,
          400,
          'INSUFFICIENT_AVAILABLE_BALANCE'
        );
      }
    }

    const amountStr = centsToDecimalString(amountCents);
    const payment: MockDebtPayment = {
      id: this.genId(),
      debtId: debt.id,
      walletId: input.walletId,
      paymentDate: toIsoDate(input.paymentDate),
      amount: amountStr,
      notes: input.notes?.trim() || null,
      status: DebtPaymentStatus.VALID,
      cancelledAt: null,
      cancelReason: null,
      createdAt: nowIso(),
    };
    this.debtPayments.unshift(payment);

    const ledger = this.recordCashTx({
      walletId: input.walletId,
      transactionDate: input.paymentDate,
      direction:
        debt.type === DebtType.DEBT ? CashFlowDirection.OUTFLOW : CashFlowDirection.INFLOW,
      classification:
        debt.type === DebtType.DEBT
          ? LedgerClassification.DEBT_REPAYMENT
          : LedgerClassification.RECEIVABLE_REPAYMENT,
      amount: amountStr,
      referenceType: CashReferenceType.DEBT_PAYMENT,
      referenceId: payment.id,
      description: `${debt.type === DebtType.DEBT ? 'Pembayaran utang ke' : 'Penerimaan piutang dari'} ${debt.partyName}`,
    });

    this.recomputeDebt(debt);
    this.debtAuditLogs.unshift({
      id: this.genId(),
      debtId: debt.id,
      walletId: input.walletId,
      paymentId: payment.id,
      action: DebtAuditAction.PAYMENT_ADDED,
      previousAmount: null,
      newAmount: amountStr,
      description: `Pembayaran Rp${amountStr} (${debt.partyName}) melalui ${wallet.name}.`,
      createdAt: nowIso(),
    });

    return { debt, payment, ledger };
  }

  reverseDebtPayment(input: { paymentId: number; reason: string; expectedType?: DebtType }) {
    const trimmedReason = input.reason.trim();
    const payment = this.debtPayments.find((p) => p.id === input.paymentId);
    if (!payment || payment.status === DebtPaymentStatus.CANCELLED) {
      throw new AppError('Cicilan tidak ditemukan atau sudah dibatalkan.', 400, 'INVALID_PAYMENT');
    }
    const debt = this.debts.find((d) => d.id === payment.debtId);
    if (!debt || (input.expectedType && debt.type !== input.expectedType)) {
      throw new AppError('Catatan utang/piutang tidak ditemukan.', 404, 'DEBT_NOT_FOUND');
    }
    const origLedger = this.cashTransactions.find(
      (tx) =>
        tx.referenceType === CashReferenceType.DEBT_PAYMENT &&
        tx.referenceId === payment.id &&
        tx.reversalOfId === null &&
        !tx.isVoided
    );
    if (!origLedger) {
      throw new AppError('Entri cash_transactions asli untuk cicilan ini tidak ditemukan.', 404, 'LEDGER_ENTRY_NOT_FOUND');
    }

    const reversalLedger = this.recordCashTx({
      walletId: origLedger.walletId,
      transactionDate: new Date(),
      direction:
        origLedger.direction === CashFlowDirection.INFLOW
          ? CashFlowDirection.OUTFLOW
          : CashFlowDirection.INFLOW,
      classification:
        debt.type === DebtType.DEBT
          ? LedgerClassification.DEBT_REPAYMENT_REVERSAL
          : LedgerClassification.RECEIVABLE_REPAYMENT_REVERSAL,
      amount: origLedger.amount,
      referenceType: CashReferenceType.DEBT_PAYMENT,
      referenceId: payment.id,
      reversalOfId: origLedger.id,
      description: `Reversal #${origLedger.id}: ${trimmedReason}`,
    });

    payment.status = DebtPaymentStatus.CANCELLED;
    payment.cancelledAt = nowIso();
    payment.cancelReason = trimmedReason;
    this.recomputeDebt(debt);

    this.debtAuditLogs.unshift({
      id: this.genId(),
      debtId: debt.id,
      walletId: payment.walletId,
      paymentId: payment.id,
      action: DebtAuditAction.PAYMENT_REVERSED,
      previousAmount: payment.amount,
      newAmount: '0.00',
      description: `Cicilan #${payment.id} dibatalkan via reversal. Alasan: ${trimmedReason}`,
      createdAt: nowIso(),
    });

    return { payment, debt, reversalLedger };
  }

  deleteOrArchiveDebt(input: { debtId: number; reason: string; expectedType?: DebtType }) {
    const trimmedReason = input.reason.trim();
    if (trimmedReason.length < 3) {
      throw new AppError('Alasan penghapusan wajib diisi minimal 3 karakter.', 400, 'INVALID_REASON');
    }
    const debt = this.debts.find((d) => d.id === input.debtId);
    if (!debt || debt.isDeleted || (input.expectedType && debt.type !== input.expectedType)) {
      throw new AppError('Catatan utang/piutang tidak ditemukan atau sudah diarsipkan.', 404, 'DEBT_NOT_FOUND');
    }
    const hasPayments = this.debtPayments.some((p) => p.debtId === debt.id);
    if (!hasPayments && !debt.affectsCashNow) {
      this.debts = this.debts.filter((d) => d.id !== debt.id);
      return { mode: 'PERMANENT_DELETE' as const };
    }
    debt.isDeleted = true;
    debt.deletedAt = nowIso();
    debt.deleteReason = trimmedReason;
    debt.updatedAt = nowIso();
    return { mode: 'ARCHIVE' as const, debt };
  }

  restoreDebt(input: { debtId: number; expectedType?: DebtType }) {
    const debt = this.debts.find((d) => d.id === input.debtId);
    if (!debt || !debt.isDeleted || (input.expectedType && debt.type !== input.expectedType)) {
      throw new AppError('Catatan arsip utang/piutang tidak ditemukan.', 404, 'ARCHIVED_DEBT_NOT_FOUND');
    }
    debt.isDeleted = false;
    debt.deletedAt = null;
    debt.deleteReason = null;
    this.recomputeDebt(debt);
    return debt;
  }

  // --- RUNNING DEBTS (UTANG WARUNG BERJALAN) ---
  private syncRunningDebtAccount(account: MockRunningDebtAccount) {
    const entries = this.runningDebtEntries
      .filter((e) => e.accountId === account.id)
      .sort(
        (a, b) =>
          a.transactionDate.slice(0, 10).localeCompare(b.transactionDate.slice(0, 10)) ||
          a.createdAt.localeCompare(b.createdAt) ||
          a.id - b.id
      );

    let running = decimalToCents(account.initialBalance);
    let charged = 0n;
    let paid = 0n;
    let lastTx: string | null = null;

    for (const e of entries) {
      const amt = decimalToCents(e.amount);
      if (e.status === RunningDebtEntryStatus.VALID) {
        if (e.entryType === RunningDebtEntryType.CHARGE) {
          charged += amt;
          running += amt;
        } else {
          paid += amt;
          running -= amt;
        }
        lastTx = e.transactionDate;
      }
      e.balanceAfter = centsToDecimalString(running);
    }

    account.totalCharged = centsToDecimalString(charged);
    account.totalPaid = centsToDecimalString(paid);
    account.currentBalance = centsToDecimalString(running);
    account.lastTransactionAt = lastTx;
    if (account.isDeleted) {
      account.status = RunningDebtStatus.ARCHIVED;
    } else if (running <= 0n) {
      account.status = RunningDebtStatus.SETTLED;
    } else if (account.dueDate && toDateOnly(account.dueDate) < toDateOnly(new Date())) {
      account.status = RunningDebtStatus.OVERDUE;
    } else {
      account.status = RunningDebtStatus.ACTIVE;
    }
    account.updatedAt = nowIso();
  }

  private buildRunningDebtAccountDto(account: MockRunningDebtAccount) {
    return {
      ...account,
      entries: this.runningDebtEntries
        .filter((e) => e.accountId === account.id)
        .sort(
          (a, b) =>
            a.transactionDate.slice(0, 10).localeCompare(b.transactionDate.slice(0, 10)) ||
            a.createdAt.localeCompare(b.createdAt) ||
            a.id - b.id
        ),
      auditLogs: this.runningDebtAuditLogs
        .filter((l) => l.accountId === account.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  }

  getRunningDebtsSummary(monthPrefix?: string) {
    const effectiveMonth = monthPrefix ?? new Date().toISOString().slice(0, 7);
    const activeAccounts = this.runningDebtAccounts.filter(
      (a) => !a.isDeleted && a.status !== RunningDebtStatus.ARCHIVED
    );
    let totalRunningDebtCents = 0n;
    let monthlyChargedCents = 0n;
    let monthlyPaidCents = 0n;
    let largestAccount: { id: number; storeName: string; currentBalance: string } | null = null;
    let largestCents = 0n;

    for (const acc of activeAccounts) {
      const bal = decimalToCents(acc.currentBalance);
      if (bal > 0n) {
        totalRunningDebtCents += bal;
        if (!largestAccount || bal > largestCents) {
          largestCents = bal;
          largestAccount = {
            id: acc.id,
            storeName: acc.storeName,
            currentBalance: centsToDecimalString(bal),
          };
        }
      }
      for (const e of this.runningDebtEntries.filter((x) => x.accountId === acc.id)) {
        if (e.status !== RunningDebtEntryStatus.VALID) continue;
        if (!e.transactionDate.startsWith(effectiveMonth)) continue;
        const amt = decimalToCents(e.amount);
        if (e.entryType === RunningDebtEntryType.CHARGE) monthlyChargedCents += amt;
        else monthlyPaidCents += amt;
      }
    }

    return {
      monthPrefix: effectiveMonth,
      totalRunningDebt: centsToDecimalString(totalRunningDebtCents),
      activeAccountCount: activeAccounts.length,
      monthlyCharged: centsToDecimalString(monthlyChargedCents),
      monthlyPaid: centsToDecimalString(monthlyPaidCents),
      largestAccount,
    };
  }

  listRunningDebts(options: { includeArchived?: boolean; month?: string } = {}) {
    const accounts = this.runningDebtAccounts
      .filter((a) => (options.includeArchived ? true : !a.isDeleted))
      .map((a) => this.buildRunningDebtAccountDto(a));
    const entryIds = new Set(accounts.flatMap((a) => a.entries.map((e) => e.id)));
    const cashTransactions = this.cashTransactions.filter(
      (tx) =>
        tx.referenceType === CashReferenceType.RUNNING_DEBT_ENTRY && entryIds.has(tx.referenceId)
    );
    const summary = this.getRunningDebtsSummary(options.month);
    return { accounts, cashTransactions, summary };
  }

  getRunningDebtDetail(accountId: number) {
    const account = this.runningDebtAccounts.find((a) => a.id === accountId);
    if (!account) {
      throw new AppError('Akun utang berjalan tidak ditemukan.', 404, 'RUNNING_DEBT_NOT_FOUND');
    }
    const dto = this.buildRunningDebtAccountDto(account);
    const entryIds = new Set(dto.entries.map((e) => e.id));
    const cashTransactions = this.cashTransactions.filter(
      (tx) =>
        tx.referenceType === CashReferenceType.RUNNING_DEBT_ENTRY && entryIds.has(tx.referenceId)
    );
    return { account: dto, cashTransactions };
  }

  createRunningDebtAccount(input: {
    storeName: string;
    ownerName?: string | null;
    phoneNumber?: string | null;
    address?: string | null;
    initialBalance?: string | number;
    startDate: Date;
    dueDate?: Date | null;
    notes?: string | null;
  }) {
    const initialStr = centsToDecimalString(decimalToCents(input.initialBalance ?? '0.00'));
    const ts = nowIso();
    const account: MockRunningDebtAccount = {
      id: this.genId(),
      storeName: input.storeName.trim(),
      ownerName: input.ownerName?.trim() || null,
      phoneNumber: input.phoneNumber?.trim() || null,
      address: input.address?.trim() || null,
      initialBalance: initialStr,
      totalCharged: '0.00',
      totalPaid: '0.00',
      currentBalance: initialStr,
      startDate: toIsoDate(input.startDate),
      dueDate: input.dueDate ? toIsoDate(input.dueDate) : null,
      lastTransactionAt: null,
      status: RunningDebtStatus.ACTIVE,
      notes: input.notes?.trim() || null,
      isDeleted: false,
      deletedAt: null,
      deleteReason: null,
      createdAt: ts,
      updatedAt: ts,
    };
    this.syncRunningDebtAccount(account);
    this.runningDebtAccounts.unshift(account);
    this.runningDebtAuditLogs.unshift({
      id: this.genId(),
      accountId: account.id,
      entryId: null,
      walletId: null,
      action: RunningDebtAuditAction.ACCOUNT_CREATED,
      previousAmount: '0.00',
      newAmount: initialStr,
      description: `Akun utang berjalan "${account.storeName}" dibuat dengan saldo awal Rp${initialStr}.`,
      createdAt: ts,
    });
    return this.buildRunningDebtAccountDto(account);
  }

  updateRunningDebtAccount(input: {
    accountId: number;
    storeName?: string;
    ownerName?: string | null;
    phoneNumber?: string | null;
    address?: string | null;
    initialBalance?: string | number;
    startDate?: Date;
    dueDate?: Date | null;
    notes?: string | null;
  }) {
    const account = this.runningDebtAccounts.find((a) => a.id === input.accountId);
    if (!account || account.isDeleted) {
      throw new AppError('Akun utang berjalan tidak ditemukan atau sedang diarsipkan.', 404, 'RUNNING_DEBT_NOT_FOUND');
    }
    if (input.storeName !== undefined) account.storeName = input.storeName.trim();
    if (input.ownerName !== undefined) account.ownerName = input.ownerName?.trim() || null;
    if (input.phoneNumber !== undefined) account.phoneNumber = input.phoneNumber?.trim() || null;
    if (input.address !== undefined) account.address = input.address?.trim() || null;
    if (input.initialBalance !== undefined) {
      account.initialBalance = centsToDecimalString(decimalToCents(input.initialBalance));
    }
    if (input.startDate !== undefined) account.startDate = toIsoDate(input.startDate);
    if (input.dueDate !== undefined) {
      account.dueDate = input.dueDate ? toIsoDate(input.dueDate) : null;
    }
    if (input.notes !== undefined) account.notes = input.notes?.trim() || null;
    this.syncRunningDebtAccount(account);
    return this.buildRunningDebtAccountDto(account);
  }

  addRunningDebtCharge(input: {
    accountId: number;
    transactionDate: Date;
    description: string;
    amount: string | number;
    notes?: string | null;
    idempotencyKey?: string | null;
  }) {
    const account = this.runningDebtAccounts.find((a) => a.id === input.accountId);
    if (!account || account.isDeleted) {
      throw new AppError('Akun warung tidak ditemukan atau sedang diarsipkan.', 404, 'RUNNING_DEBT_NOT_FOUND');
    }
    const amountCents = decimalToCents(input.amount);
    if (amountCents <= 0n) {
      throw new AppError('Nominal penambahan utang harus lebih besar dari Rp0.', 400, 'INVALID_AMOUNT');
    }
    const entry: MockRunningDebtEntry = {
      id: this.genId(),
      accountId: account.id,
      entryType: RunningDebtEntryType.CHARGE,
      status: RunningDebtEntryStatus.VALID,
      transactionDate: toIsoDate(input.transactionDate),
      description: input.description.trim(),
      amount: centsToDecimalString(amountCents),
      balanceAfter: '0.00',
      walletId: null,
      cashTransactionId: null,
      idempotencyKey: input.idempotencyKey?.trim() || null,
      notes: input.notes?.trim() || null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: nowIso(),
    };
    this.runningDebtEntries.push(entry);
    this.syncRunningDebtAccount(account);
    return { account: this.buildRunningDebtAccountDto(account), entry };
  }

  addRunningDebtPayment(input: {
    accountId: number;
    transactionDate: Date;
    amount: string | number;
    walletId: number;
    notes?: string | null;
    idempotencyKey?: string | null;
  }) {
    const account = this.runningDebtAccounts.find((a) => a.id === input.accountId);
    if (!account || account.isDeleted) {
      throw new AppError('Akun warung tidak ditemukan atau sedang diarsipkan.', 404, 'RUNNING_DEBT_NOT_FOUND');
    }
    const currentCents = decimalToCents(account.currentBalance);
    const amountCents = decimalToCents(input.amount);
    if (amountCents <= 0n || amountCents > currentCents) {
      throw new AppError(
        'Nominal pembayaran tidak valid atau melebihi sisa utang berjalan.',
        400,
        'OVERPAYMENT_NOT_ALLOWED'
      );
    }
    const wallet = this.wallets.find((w) => w.id === input.walletId);
    if (!wallet || !wallet.isActive) {
      throw new AppError('Dompet pembayaran tidak ditemukan atau nonaktif.', 400, 'WALLET_INACTIVE');
    }
    const avail = this.getWalletAvailableCents(input.walletId);
    if (amountCents > avail) {
      throw new AppError(
        `Saldo tersedia ${wallet.name} (Rp${centsToDecimalString(avail)}) tidak mencukupi.`,
        400,
        'INSUFFICIENT_AVAILABLE_BALANCE'
      );
    }

    const amountStr = centsToDecimalString(amountCents);
    const entryId = this.genId();
    const ledger = this.recordCashTx({
      walletId: input.walletId,
      transactionDate: input.transactionDate,
      direction: CashFlowDirection.OUTFLOW,
      classification: LedgerClassification.RUNNING_DEBT_PAYMENT,
      amount: amountStr,
      referenceType: CashReferenceType.RUNNING_DEBT_ENTRY,
      referenceId: entryId,
      description: `Pembayaran utang warung ${account.storeName}`,
    });

    const entry: MockRunningDebtEntry = {
      id: entryId,
      accountId: account.id,
      entryType: RunningDebtEntryType.PAYMENT,
      status: RunningDebtEntryStatus.VALID,
      transactionDate: toIsoDate(input.transactionDate),
      description:
        amountCents === currentCents
          ? `Pelunasan utang warung (${wallet.name})`
          : `Pembayaran utang warung (${wallet.name})`,
      amount: amountStr,
      balanceAfter: '0.00',
      walletId: input.walletId,
      cashTransactionId: ledger.id,
      idempotencyKey: input.idempotencyKey?.trim() || null,
      notes: input.notes?.trim() || null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: nowIso(),
    };
    this.runningDebtEntries.push(entry);
    this.syncRunningDebtAccount(account);

    return { account: this.buildRunningDebtAccountDto(account), entry, ledger };
  }

  reverseRunningDebtEntry(input: { entryId: number; reason: string }) {
    const trimmedReason = input.reason.trim();
    const entry = this.runningDebtEntries.find((e) => e.id === input.entryId);
    if (!entry || entry.status === RunningDebtEntryStatus.CANCELLED) {
      throw new AppError('Transaksi utang berjalan tidak ditemukan atau sudah dibatalkan.', 400, 'INVALID_RUNNING_DEBT_ENTRY');
    }
    const account = this.runningDebtAccounts.find((a) => a.id === entry.accountId);
    if (!account) {
      throw new AppError('Akun warung tidak ditemukan.', 404, 'RUNNING_DEBT_NOT_FOUND');
    }

    let reversalLedger = null;
    if (entry.entryType === RunningDebtEntryType.PAYMENT) {
      const origLedger = this.cashTransactions.find((tx) => tx.id === entry.cashTransactionId);
      if (origLedger) {
        reversalLedger = this.recordCashTx({
          walletId: origLedger.walletId,
          transactionDate: new Date(),
          direction: CashFlowDirection.INFLOW,
          classification: LedgerClassification.RUNNING_DEBT_PAYMENT_REVERSAL,
          amount: origLedger.amount,
          referenceType: CashReferenceType.RUNNING_DEBT_ENTRY,
          referenceId: entry.id,
          reversalOfId: origLedger.id,
          description: `Reversal #${origLedger.id}: ${trimmedReason}`,
        });
      }
    } else {
      const currentBalCents = decimalToCents(account.currentBalance);
      const chargeCents = decimalToCents(entry.amount);
      if (currentBalCents - chargeCents < 0n) {
        throw new AppError(
          'Penambahan utang ini tidak dapat dibatalkan karena sebagian dananya sudah dibayar. Batalkan pembayaran terkait terlebih dahulu.',
          400,
          'CHARGE_ALREADY_PAID'
        );
      }
    }

    entry.status = RunningDebtEntryStatus.CANCELLED;
    entry.cancelledAt = nowIso();
    entry.cancelReason = trimmedReason;
    this.syncRunningDebtAccount(account);

    return { account: this.buildRunningDebtAccountDto(account), entry, reversalLedger };
  }

  deleteOrArchiveRunningDebtAccount(input: { accountId: number; reason: string }) {
    const trimmedReason = input.reason.trim();
    const account = this.runningDebtAccounts.find((a) => a.id === input.accountId);
    if (!account || account.isDeleted) {
      throw new AppError('Akun warung tidak ditemukan atau sudah diarsipkan.', 404, 'RUNNING_DEBT_NOT_FOUND');
    }
    const hasEntries = this.runningDebtEntries.some((e) => e.accountId === account.id);
    if (!hasEntries) {
      this.runningDebtAccounts = this.runningDebtAccounts.filter((a) => a.id !== account.id);
      return { mode: 'PERMANENT_DELETE' as const };
    }
    account.isDeleted = true;
    account.deletedAt = nowIso();
    account.deleteReason = trimmedReason;
    account.status = RunningDebtStatus.ARCHIVED;
    account.updatedAt = nowIso();
    return { mode: 'ARCHIVE' as const, account };
  }

  restoreRunningDebtAccount(accountId: number) {
    const account = this.runningDebtAccounts.find((a) => a.id === accountId);
    if (!account || !account.isDeleted) {
      throw new AppError('Arsip akun warung tidak ditemukan.', 404, 'ARCHIVED_RUNNING_DEBT_NOT_FOUND');
    }
    account.isDeleted = false;
    account.deletedAt = null;
    account.deleteReason = null;
    this.syncRunningDebtAccount(account);
    return this.buildRunningDebtAccountDto(account);
  }

  // --- LEDGER ---
  listLedgerEntries(limit = 50) {
    return this.cashTransactions.slice(0, limit).map((tx) => {
      const wallet = this.wallets.find((w) => w.id === tx.walletId);
      return {
        ...tx,
        wallet: wallet ? { id: wallet.id, name: wallet.name, type: wallet.type } : null,
      };
    });
  }
}

export const inMemoryDb = new InMemoryFincopDb();
