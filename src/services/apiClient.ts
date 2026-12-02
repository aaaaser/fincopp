import type {
  CashLedgerEntry,
  DebtAuditAction,
  DebtAuditLog,
  DebtKind,
  DebtPaymentStatus,
  DebtRecord,
  DebtStatus,
  ExpenseCategoryOption,
  SavingsAuditAction,
  SavingsAuditLog,
  SavingsCategory,
  SavingsContribution,
  SavingsContributionStatus,
  SavingsGoal,
  SavingsGoalAllocation,
  SavingsGoalStatus,
  SavingsPriority,
  Wallet,
  WalletType,
} from '../types/finance';
import type { LedgerSummaryData, SystemHealthData } from '../types/system';

interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const rawText = await response.text();
  let payload: ApiResponse<T>;
  try {
    payload = JSON.parse(rawText) as ApiResponse<T>;
  } catch {
    throw new Error(
      response.ok
        ? 'Respons server tidak valid (bukan JSON).'
        : `Permintaan gagal (${response.status}): server mengembalikan respons non-JSON.`
    );
  }

  if (!response.ok || !payload.success || payload.data === undefined) {
    throw new Error(payload.error?.message ?? `Permintaan gagal (${response.status}).`);
  }
  return payload.data;
}

export function fetchSystemHealth(): Promise<SystemHealthData> {
  return apiRequest<SystemHealthData>('/api/health');
}

export function fetchLedgerSummary(): Promise<LedgerSummaryData> {
  return apiRequest<LedgerSummaryData>('/api/ledger/summary');
}

// ============================================================================
// DTO TYPES & MAPPERS (MySQL Prisma -> Frontend Domain Types)
// ============================================================================

interface DbWalletDto {
  id: number;
  name: string;
  type: WalletType;
  initialBalance: string | number;
  currentBalance: string | number;
  description: string | null;
  isActive: boolean;
}

interface DbExpenseCategoryDto {
  id: number;
  name: string;
  slug: string;
}

interface DbSavingsAllocationDto {
  id: number;
  goalId: number;
  walletId: number;
  allocatedAmount: string | number;
  createdAt: string;
  updatedAt: string;
}

interface DbSavingsContributionDto {
  id: number;
  goalId: number;
  walletId: number;
  amount: string | number;
  contributionDate: string;
  note: string | null;
  status: 'VALID' | 'CANCELLED';
  createdAt: string;
  updatedAt: string;
}

interface DbSavingsAuditLogDto {
  id: number;
  goalId: number | null;
  walletId: number | null;
  contributionId: number | null;
  action: string;
  previousAmount: string | number | null;
  newAmount: string | number | null;
  description: string;
  createdAt: string;
}

interface DbSavingsGoalDto {
  id: number;
  name: string;
  imageUrl: string | null;
  category: string;
  description: string | null;
  targetAmount: string | number;
  startDate: string;
  targetDate: string | null;
  priority: string;
  notes: string | null;
  status: string;
  previousStatus: string | null;
  purchasedExpenseId: number | null;
  purchasedExpense?: {
    id: number;
    title: string;
    amount: string | number;
    transactionDate: string;
  } | null;
  isDeleted: boolean;
  deletedAt: string | null;
  deleteReason: string | null;
  createdAt: string;
  updatedAt: string;
  allocations: DbSavingsAllocationDto[];
  contributions: DbSavingsContributionDto[];
  auditLogs: DbSavingsAuditLogDto[];
}

interface DbDebtPaymentDto {
  id: number;
  debtId: number;
  walletId: number;
  paymentDate: string;
  amount: string | number;
  notes: string | null;
  status: 'VALID' | 'CANCELLED';
  cancelledAt: string | null;
  cancelReason: string | null;
}

interface DbDebtAuditLogDto {
  id: number;
  debtId: number | null;
  walletId: number | null;
  paymentId: number | null;
  action: string;
  previousAmount: string | number | null;
  newAmount: string | number | null;
  description: string;
  createdAt: string;
}

interface DbDebtDto {
  id: number;
  partyName: string;
  type: 'DEBT' | 'RECEIVABLE';
  walletId: number | null;
  initialAmount: string | number;
  paidAmount: string | number;
  remainingAmount: string | number;
  loanDate: string;
  dueDate: string;
  status: 'UNPAID' | 'PARTIAL' | 'PAID' | 'OVERDUE';
  affectsCashNow: boolean;
  notes: string | null;
  isDeleted: boolean;
  deletedAt: string | null;
  deleteReason: string | null;
  payments: DbDebtPaymentDto[];
  auditLogs: DbDebtAuditLogDto[];
}

interface DbCashTransactionDto {
  id: number;
  walletId: number;
  transactionDate: string;
  direction: 'INFLOW' | 'OUTFLOW';
  classification: string;
  amount: string | number;
  referenceType: string;
  referenceId: number;
  reversalOfId: number | null;
  description: string;
  createdAt: string;
}

const DB_TO_UI_SAVINGS_CATEGORY: Record<string, SavingsCategory> = {
  ELEKTRONIK: 'Elektronik',
  KENDARAAN: 'Kendaraan',
  PENDIDIKAN: 'Pendidikan',
  LIBURAN: 'Liburan',
  KEBUTUHAN_PRIBADI: 'Kebutuhan pribadi',
  PERALATAN_KERJA: 'Peralatan kerja',
  LAINNYA: 'Lainnya',
};

const UI_TO_DB_SAVINGS_CATEGORY: Record<SavingsCategory, string> = {
  Elektronik: 'ELEKTRONIK',
  Kendaraan: 'KENDARAAN',
  Pendidikan: 'PENDIDIKAN',
  Liburan: 'LIBURAN',
  'Kebutuhan pribadi': 'KEBUTUHAN_PRIBADI',
  'Peralatan kerja': 'PERALATAN_KERJA',
  Lainnya: 'LAINNYA',
};

const DB_TO_UI_PRIORITY: Record<string, SavingsPriority> = {
  LOW: 'RENDAH',
  MEDIUM: 'SEDANG',
  HIGH: 'TINGGI',
};

const UI_TO_DB_PRIORITY: Record<SavingsPriority, string> = {
  RENDAH: 'LOW',
  SEDANG: 'MEDIUM',
  TINGGI: 'HIGH',
};

const DB_TO_UI_SAVINGS_STATUS: Record<string, SavingsGoalStatus> = {
  ACTIVE: 'AKTIF',
  ACHIEVED: 'TERCAPAI',
  PAUSED: 'DITUNDA',
  CANCELLED: 'DIBATALKAN',
  COMPLETED: 'SELESAI',
  PURCHASED: 'SUDAH_DIBELI',
  ARCHIVED: 'DIARSIPKAN',
};

const UI_TO_DB_SAVINGS_STATUS: Record<SavingsGoalStatus, string> = {
  AKTIF: 'ACTIVE',
  TERCAPAI: 'ACHIEVED',
  DITUNDA: 'PAUSED',
  DIBATALKAN: 'CANCELLED',
  SELESAI: 'COMPLETED',
  SUDAH_DIBELI: 'PURCHASED',
  DIARSIPKAN: 'ARCHIVED',
};

const DB_TO_UI_SAVINGS_AUDIT: Record<string, SavingsAuditAction> = {
  GOAL_CREATED: 'TARGET_DIBUAT',
  GOAL_UPDATED: 'TARGET_DIUBAH',
  STATUS_CHANGED: 'STATUS_DIUBAH',
  CONTRIBUTION_ADDED: 'SETORAN_DITAMBAH',
  CONTRIBUTION_UPDATED: 'SETORAN_DIUBAH',
  CONTRIBUTION_CANCELLED: 'SETORAN_DIBATALKAN',
  ALLOCATION_RELEASED: 'ALOKASI_DILEPAS',
  GOAL_PURCHASED: 'BARANG_DIBELI',
  GOAL_ARCHIVED: 'TARGET_DIARSIPKAN',
  GOAL_RESTORED: 'TARGET_DIPULIHKAN',
  GOAL_DELETED_PERMANENT: 'TARGET_DIHAPUS',
};

const DB_TO_UI_DEBT_STATUS: Record<string, DebtStatus> = {
  UNPAID: 'BELUM_LUNAS',
  PARTIAL: 'SEBAGIAN',
  PAID: 'LUNAS',
  OVERDUE: 'TERLAMBAT',
};

const DB_TO_UI_DEBT_AUDIT: Record<string, DebtAuditAction> = {
  DEBT_CREATED: 'UTANG_DIBUAT',
  PAYMENT_ADDED: 'CICILAN_DIBAYAR',
  PAYMENT_REVERSED: 'CICILAN_DIBATALKAN',
  DEBT_ARCHIVED: 'DIARSIPKAN',
  DEBT_DELETED_PERMANENT: 'DIHAPUS_PERMANEN',
  DEBT_RESTORED: 'DIPULIHKAN',
};

function toDateOnly(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '';
  return isoOrDate.slice(0, 10);
}

// ============================================================================
// WALLETS API
// ============================================================================

export async function fetchWalletsAndCategories(): Promise<{
  wallets: Wallet[];
  expenseCategories: ExpenseCategoryOption[];
}> {
  const res = await apiRequest<{
    wallets: DbWalletDto[];
    expenseCategories: DbExpenseCategoryDto[];
  }>('/api/wallets');

  return {
    wallets: res.wallets.map((w) => ({
      id: String(w.id),
      name: w.name,
      type: w.type,
      initialBalance: Number(w.initialBalance),
      currentBalance: Number(w.currentBalance),
      isActive: w.isActive,
      description: w.description ?? undefined,
    })),
    expenseCategories: res.expenseCategories.map((c) => ({
      id: String(c.id),
      name: c.name,
      slug: c.slug,
    })),
  };
}

export function createWalletApi(payload: {
  name: string;
  type: WalletType;
  initialBalance: number;
  description?: string;
  isActive: boolean;
}): Promise<DbWalletDto> {
  return apiRequest<DbWalletDto>('/api/wallets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateWalletApi(
  id: string,
  payload: {
    name?: string;
    type?: WalletType;
    description?: string;
    isActive?: boolean;
  }
): Promise<DbWalletDto> {
  return apiRequest<DbWalletDto>(`/api/wallets/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// SAVINGS GOALS API (TARGET TABUNGAN)
// ============================================================================

export async function fetchSavingsGoalsData(includeArchived = true): Promise<{
  goals: SavingsGoal[];
  allocations: SavingsGoalAllocation[];
  contributions: SavingsContribution[];
  auditLogs: SavingsAuditLog[];
}> {
  const res = await apiRequest<{ goals: DbSavingsGoalDto[] }>(
    `/api/savings-goals?includeArchived=${includeArchived ? 'true' : 'false'}`
  );

  const goals: SavingsGoal[] = [];
  const allocations: SavingsGoalAllocation[] = [];
  const contributions: SavingsContribution[] = [];
  const auditLogs: SavingsAuditLog[] = [];

  for (const g of res.goals) {
    const goalId = String(g.id);
    const linkedWalletIds = Array.from(
      new Set([
        ...g.allocations.map((a) => String(a.walletId)),
        ...g.contributions.map((c) => String(c.walletId)),
      ])
    );

    goals.push({
      id: goalId,
      name: g.name,
      imagePath: g.imageUrl ?? undefined,
      category: DB_TO_UI_SAVINGS_CATEGORY[g.category] ?? 'Lainnya',
      description: g.description ?? '',
      targetAmount: Number(g.targetAmount),
      startDate: toDateOnly(g.startDate),
      targetDate: toDateOnly(g.targetDate) || toDateOnly(g.startDate),
      priority: DB_TO_UI_PRIORITY[g.priority] ?? 'SEDANG',
      notes: g.notes ?? undefined,
      status: DB_TO_UI_SAVINGS_STATUS[g.status] ?? 'AKTIF',
      previousStatus: g.previousStatus
        ? DB_TO_UI_SAVINGS_STATUS[g.previousStatus]
        : undefined,
      linkedWalletIds,
      purchasedExpenseId: g.purchasedExpenseId ? String(g.purchasedExpenseId) : undefined,
      purchasedExpense: g.purchasedExpense
        ? {
            id: String(g.purchasedExpense.id),
            title: g.purchasedExpense.title,
            amount: Number(g.purchasedExpense.amount),
            date: toDateOnly(g.purchasedExpense.transactionDate),
          }
        : undefined,
      isDeleted: g.isDeleted,
      deletedAt: g.deletedAt ?? undefined,
      deleteReason: g.deleteReason ?? undefined,
      createdAt: g.createdAt,
      updatedAt: g.updatedAt,
    });

    for (const a of g.allocations) {
      allocations.push({
        id: String(a.id),
        goalId,
        walletId: String(a.walletId),
        allocatedAmount: Number(a.allocatedAmount),
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
      });
    }

    for (const c of g.contributions) {
      const status: SavingsContributionStatus =
        c.status === 'CANCELLED' ? 'DIBATALKAN' : 'VALID';
      contributions.push({
        id: String(c.id),
        goalId,
        walletId: String(c.walletId),
        amount: Number(c.amount),
        contributionDate: toDateOnly(c.contributionDate),
        note: c.note ?? undefined,
        status,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      });
    }

    for (const log of g.auditLogs) {
      auditLogs.push({
        id: String(log.id),
        goalId: log.goalId ? String(log.goalId) : goalId,
        action: DB_TO_UI_SAVINGS_AUDIT[log.action] ?? 'TARGET_DIUBAH',
        walletId: log.walletId ? String(log.walletId) : undefined,
        previousAmount:
          log.previousAmount !== null ? Number(log.previousAmount) : undefined,
        newAmount: log.newAmount !== null ? Number(log.newAmount) : undefined,
        description: log.description,
        createdAt: log.createdAt,
      });
    }
  }

  return { goals, allocations, contributions, auditLogs };
}

export async function createSavingsGoalApi(payload: {
  name: string;
  imagePath?: string;
  category: SavingsCategory;
  description: string;
  targetAmount: number;
  startDate: string;
  targetDate: string;
  priority: SavingsPriority;
  notes?: string;
  status: SavingsGoalStatus;
  linkedWalletIds: string[];
}): Promise<string> {
  const res = await apiRequest<{ goal: { id: number } }>('/api/savings-goals', {
    method: 'POST',
    body: JSON.stringify({
      name: payload.name,
      imageUrl: payload.imagePath || null,
      category: UI_TO_DB_SAVINGS_CATEGORY[payload.category],
      description: payload.description || null,
      targetAmount: payload.targetAmount,
      startDate: payload.startDate,
      targetDate: payload.targetDate || null,
      priority: UI_TO_DB_PRIORITY[payload.priority],
      notes: payload.notes || null,
      status: UI_TO_DB_SAVINGS_STATUS[payload.status] ?? 'ACTIVE',
      linkedWalletIds: payload.linkedWalletIds.map((id) => Number(id)).filter((n) => n > 0),
    }),
  });
  return String(res.goal.id);
}

export async function updateSavingsGoalApi(
  goalId: string,
  payload: Partial<{
    name: string;
    imagePath?: string;
    category: SavingsCategory;
    description: string;
    targetAmount: number;
    startDate: string;
    targetDate: string;
    priority: SavingsPriority;
    notes?: string;
    status: SavingsGoalStatus;
    linkedWalletIds: string[];
  }>
): Promise<void> {
  await apiRequest<{ goal: { id: number } }>(`/api/savings-goals/${goalId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...(payload.name !== undefined ? { name: payload.name } : {}),
      ...(payload.imagePath !== undefined ? { imageUrl: payload.imagePath || null } : {}),
      ...(payload.category !== undefined
        ? { category: UI_TO_DB_SAVINGS_CATEGORY[payload.category] }
        : {}),
      ...(payload.description !== undefined
        ? { description: payload.description || null }
        : {}),
      ...(payload.targetAmount !== undefined ? { targetAmount: payload.targetAmount } : {}),
      ...(payload.startDate !== undefined ? { startDate: payload.startDate } : {}),
      ...(payload.targetDate !== undefined ? { targetDate: payload.targetDate || null } : {}),
      ...(payload.priority !== undefined
        ? { priority: UI_TO_DB_PRIORITY[payload.priority] }
        : {}),
      ...(payload.notes !== undefined ? { notes: payload.notes || null } : {}),
      ...(payload.status !== undefined
        ? { status: UI_TO_DB_SAVINGS_STATUS[payload.status] }
        : {}),
      ...(payload.linkedWalletIds !== undefined
        ? {
            linkedWalletIds: payload.linkedWalletIds
              .map((id) => Number(id))
              .filter((n) => n > 0),
          }
        : {}),
    }),
  });
}

export async function updateSavingsGoalStatusApi(
  goalId: string,
  nextStatus: SavingsGoalStatus
): Promise<void> {
  await apiRequest(`/api/savings-goals/${goalId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({
      status: UI_TO_DB_SAVINGS_STATUS[nextStatus],
    }),
  });
}

export async function addSavingsContributionApi(payload: {
  goalId: string;
  walletId: string;
  amount: number;
  contributionDate: string;
  note?: string;
}): Promise<void> {
  await apiRequest(`/api/savings-goals/${payload.goalId}/contributions`, {
    method: 'POST',
    body: JSON.stringify({
      walletId: Number(payload.walletId),
      amount: payload.amount,
      contributionDate: payload.contributionDate,
      note: payload.note || null,
    }),
  });
}

export async function editSavingsContributionApi(
  contributionId: string,
  payload: {
    walletId: string;
    amount: number;
    contributionDate: string;
    note?: string;
  }
): Promise<void> {
  await apiRequest(`/api/savings-goals/contributions/${contributionId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      walletId: Number(payload.walletId),
      amount: payload.amount,
      contributionDate: payload.contributionDate,
      note: payload.note || null,
    }),
  });
}

export async function cancelSavingsContributionApi(contributionId: string): Promise<void> {
  await apiRequest(`/api/savings-goals/contributions/${contributionId}/cancel`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function purchaseSavingsGoalApi(
  goalId: string,
  payload: {
    title: string;
    expenseCategoryId: string;
    purchaseDate: string;
    actualAmount: number;
    paymentMode: 'ALLOCATED' | 'SINGLE_WALLET';
    walletId?: string;
    topUpWalletId?: string;
    notes?: string;
  }
): Promise<void> {
  await apiRequest(`/api/savings-goals/${goalId}/purchase`, {
    method: 'POST',
    body: JSON.stringify({
      title: payload.title,
      expenseCategoryId: Number(payload.expenseCategoryId),
      purchaseDate: payload.purchaseDate,
      actualAmount: payload.actualAmount,
      paymentMode: payload.paymentMode,
      singleWalletId: payload.walletId ? Number(payload.walletId) : undefined,
      topUpWalletId: payload.topUpWalletId ? Number(payload.topUpWalletId) : undefined,
      notes: payload.notes || null,
    }),
  });
}

export async function deleteOrArchiveSavingsGoalApi(
  goalId: string,
  reason: string
): Promise<{
  mode: 'PERMANENT_DELETE' | 'ARCHIVE';
  deletedId: number;
  releasedAmount: string;
  message: string;
}> {
  return apiRequest(`/api/savings-goals/${goalId}`, {
    method: 'DELETE',
    body: JSON.stringify({ reason }),
  });
}

export async function restoreSavingsGoalApi(goalId: string): Promise<void> {
  await apiRequest(`/api/savings-goals/${goalId}/restore`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// ============================================================================
// DEBTS & RECEIVABLES API (UTANG & PIUTANG)
// ============================================================================

export async function fetchDebtsData(includeArchived = true): Promise<{
  debts: DebtRecord[];
  auditLogs: DebtAuditLog[];
  cashLedger: CashLedgerEntry[];
}> {
  const res = await apiRequest<{
    debts: DbDebtDto[];
    cashTransactions: DbCashTransactionDto[];
  }>(`/api/debts?includeArchived=${includeArchived ? 'true' : 'false'}`);

  const ledgerByPaymentId = new Map<string, string>();
  for (const tx of res.cashTransactions) {
    if (tx.referenceType === 'DEBT_PAYMENT' && !tx.reversalOfId) {
      ledgerByPaymentId.set(String(tx.referenceId), String(tx.id));
    }
  }

  const debts: DebtRecord[] = [];
  const auditLogs: DebtAuditLog[] = [];

  for (const d of res.debts) {
    const debtId = String(d.id);
    debts.push({
      id: debtId,
      kind: d.type === 'RECEIVABLE' ? 'PIUTANG' : 'UTANG',
      partyName: d.partyName,
      initialAmount: Number(d.initialAmount),
      paidAmount: Number(d.paidAmount),
      remainingAmount: Number(d.remainingAmount),
      loanDate: toDateOnly(d.loanDate),
      dueDate: toDateOnly(d.dueDate),
      status: DB_TO_UI_DEBT_STATUS[d.status] ?? 'BELUM_LUNAS',
      notes: d.notes ?? undefined,
      affectsCashNow: d.affectsCashNow,
      isDeleted: d.isDeleted,
      deletedAt: d.deletedAt ?? undefined,
      deleteReason: d.deleteReason ?? undefined,
      payments: d.payments.map((p) => {
        const pStatus: DebtPaymentStatus =
          p.status === 'CANCELLED' ? 'DIBATALKAN' : 'VALID';
        return {
          id: String(p.id),
          date: toDateOnly(p.paymentDate),
          amount: Number(p.amount),
          walletId: String(p.walletId),
          notes: p.notes ?? undefined,
          status: pStatus,
          cancelledAt: p.cancelledAt ?? undefined,
          cancelReason: p.cancelReason ?? undefined,
          ledgerTxId: ledgerByPaymentId.get(String(p.id)),
        };
      }),
    });

    for (const log of d.auditLogs) {
      auditLogs.push({
        id: String(log.id),
        debtId: log.debtId ? String(log.debtId) : debtId,
        action: DB_TO_UI_DEBT_AUDIT[log.action] ?? 'UTANG_DIBUAT',
        walletId: log.walletId ? String(log.walletId) : undefined,
        previousAmount:
          log.previousAmount !== null ? Number(log.previousAmount) : undefined,
        newAmount: log.newAmount !== null ? Number(log.newAmount) : undefined,
        description: log.description,
        createdAt: log.createdAt,
      });
    }
  }

  const cashLedger: CashLedgerEntry[] = res.cashTransactions.map((tx) => ({
    id: String(tx.id),
    date: toDateOnly(tx.transactionDate),
    walletId: String(tx.walletId),
    direction: tx.direction,
    classification:
      (tx.classification as CashLedgerEntry['classification']) ?? 'DEBT_REPAYMENT',
    amount: Number(tx.amount),
    referenceType: 'DEBT_PAYMENT',
    referenceId: String(tx.referenceId),
    reversalOfId: tx.reversalOfId ? String(tx.reversalOfId) : undefined,
    description: tx.description,
    createdAt: tx.createdAt,
  }));

  return { debts, auditLogs, cashLedger };
}

export async function createDebtApi(payload: {
  kind: DebtKind;
  partyName: string;
  initialAmount: number;
  loanDate: string;
  dueDate: string;
  notes?: string;
}): Promise<string> {
  const endpoint = payload.kind === 'PIUTANG' ? '/api/receivables' : '/api/debts';
  const res = await apiRequest<{ debt: { id: number } }>(endpoint, {
    method: 'POST',
    body: JSON.stringify({
      type: payload.kind === 'PIUTANG' ? 'RECEIVABLE' : 'DEBT',
      partyName: payload.partyName,
      initialAmount: payload.initialAmount,
      loanDate: payload.loanDate,
      dueDate: payload.dueDate,
      notes: payload.notes || null,
    }),
  });
  return String(res.debt.id);
}

export async function addDebtPaymentApi(
  debtId: string,
  kind: DebtKind,
  payment: { date: string; amount: number; walletId: string; notes?: string }
): Promise<void> {
  const base = kind === 'PIUTANG' ? '/api/receivables' : '/api/debts';
  await apiRequest(`${base}/${debtId}/payments`, {
    method: 'POST',
    body: JSON.stringify({
      date: payment.date,
      amount: payment.amount,
      walletId: Number(payment.walletId),
      notes: payment.notes || null,
    }),
  });
}

export async function reverseDebtPaymentApi(
  paymentId: string,
  kind: DebtKind,
  reason: string
): Promise<void> {
  const base = kind === 'PIUTANG' ? '/api/receivables' : '/api/debts';
  await apiRequest(`${base}/payments/${paymentId}/reverse`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function deleteOrArchiveDebtApi(
  debtId: string,
  kind: DebtKind,
  reason: string
): Promise<{
  mode: 'PERMANENT_DELETE' | 'ARCHIVE';
  deletedId: number;
  message: string;
}> {
  const base = kind === 'PIUTANG' ? '/api/receivables' : '/api/debts';
  return apiRequest(`${base}/${debtId}`, {
    method: 'DELETE',
    body: JSON.stringify({ reason }),
  });
}

export async function restoreDebtApi(debtId: string, kind: DebtKind): Promise<void> {
  const base = kind === 'PIUTANG' ? '/api/receivables' : '/api/debts';
  await apiRequest(`${base}/${debtId}/restore`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}
