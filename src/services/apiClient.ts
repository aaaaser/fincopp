import type {
  CashLedgerEntry,
  DebtAuditAction,
  DebtAuditLog,
  DebtKind,
  DebtPaymentStatus,
  DebtRecord,
  DebtStatus,
  ExpenseCategoryOption,
  ExpenseRecord,
  IncomeCategoryOption,
  IncomeRecord,
  RunningDebtAccount,
  RunningDebtAuditAction,
  RunningDebtAuditLog,
  RunningDebtDashboardSummary,
  RunningDebtEntryStatus,
  RunningDebtStatus,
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

interface ApiValidationDetail {
  path?: string;
  message?: string;
}

interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: ApiValidationDetail[];
  };
}

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: ApiValidationDetail[];

  constructor(
    message: string,
    options: { code: string; status: number; details?: ApiValidationDetail[] }
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = options.code;
    this.status = options.status;
    this.details = options.details;
  }
}

function formatApiErrorMessage(
  error: ApiResponse<unknown>['error'],
  status: number
): string {
  const baseMessage = error?.message ?? `Permintaan gagal (${status}).`;
  const details = error?.details;
  if (!Array.isArray(details) || details.length === 0) {
    return baseMessage;
  }

  const formatted = details
    .filter((d) => d && d.message)
    .map((d) => (d.path ? `[${d.path}] ${d.message}` : String(d.message)));

  if (formatted.length === 0) {
    return baseMessage;
  }
  if (formatted.length === 1 && !details[0]?.path) {
    return formatted[0];
  }
  return formatted.join(' | ');
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const { headers: initHeaders, ...restInit } = init ?? {};
  const mergedHeaders = new Headers(initHeaders);
  if (!mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...restInit,
    headers: mergedHeaders,
  });

  const rawText = await response.text();
  let payload: ApiResponse<T>;
  try {
    payload = JSON.parse(rawText) as ApiResponse<T>;
  } catch {
    throw new ApiClientError(
      response.ok
        ? 'Respons server tidak valid (bukan JSON).'
        : `Permintaan gagal (${response.status}): server mengembalikan respons non-JSON.`,
      { code: 'INVALID_JSON_RESPONSE', status: response.status }
    );
  }

  if (!response.ok || !payload.success || payload.data === undefined) {
    throw new ApiClientError(formatApiErrorMessage(payload.error, response.status), {
      code: payload.error?.code ?? 'HTTP_ERROR',
      status: response.status,
      details: payload.error?.details,
    });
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

// ============================================================================
// RUNNING DEBTS API (UTANG BERJALAN / UTANG WARUNG)
// ============================================================================

interface DbRunningDebtEntryDto {
  id: number;
  accountId: number;
  entryType: 'CHARGE' | 'PAYMENT';
  status: 'VALID' | 'CANCELLED';
  transactionDate: string;
  description: string;
  amount: string | number;
  balanceAfter: string | number;
  walletId: number | null;
  cashTransactionId: number | null;
  notes: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
}

interface DbRunningDebtAuditLogDto {
  id: number;
  accountId: number | null;
  entryId: number | null;
  walletId: number | null;
  action: string;
  previousAmount: string | number | null;
  newAmount: string | number | null;
  description: string;
  createdAt: string;
}

interface DbRunningDebtAccountDto {
  id: number;
  storeName: string;
  ownerName: string | null;
  phoneNumber: string | null;
  address: string | null;
  initialBalance: string | number;
  totalCharged: string | number;
  totalPaid: string | number;
  currentBalance: string | number;
  startDate: string;
  dueDate: string | null;
  lastTransactionAt: string | null;
  status: 'ACTIVE' | 'SETTLED' | 'OVERDUE' | 'ARCHIVED';
  notes: string | null;
  isDeleted: boolean;
  deletedAt: string | null;
  deleteReason: string | null;
  createdAt: string;
  updatedAt: string;
  entries: DbRunningDebtEntryDto[];
  auditLogs: DbRunningDebtAuditLogDto[];
}

interface DbRunningDebtSummaryDto {
  monthPrefix: string;
  totalRunningDebt: string | number;
  activeAccountCount: number;
  monthlyCharged: string | number;
  monthlyPaid: string | number;
  largestAccount: {
    id: number;
    storeName: string;
    currentBalance: string | number;
  } | null;
}

const DB_TO_UI_RUNNING_DEBT_STATUS: Record<string, RunningDebtStatus> = {
  ACTIVE: 'AKTIF',
  SETTLED: 'LUNAS',
  OVERDUE: 'TERLAMBAT',
  ARCHIVED: 'DIARSIPKAN',
};

const DB_TO_UI_RUNNING_DEBT_AUDIT: Record<string, RunningDebtAuditAction> = {
  ACCOUNT_CREATED: 'AKUN_DIBUAT',
  ACCOUNT_UPDATED: 'AKUN_DIUBAH',
  CHARGE_ADDED: 'UTANG_DITAMBAH',
  PAYMENT_ADDED: 'PEMBAYARAN_DITAMBAH',
  ENTRY_REVERSED: 'TRANSAKSI_DIBATALKAN',
  ACCOUNT_ARCHIVED: 'AKUN_DIARSIPKAN',
  ACCOUNT_DELETED_PERMANENT: 'AKUN_DIHAPUS_PERMANEN',
  ACCOUNT_RESTORED: 'AKUN_DIPULIHKAN',
};

export async function fetchRunningDebtsData(
  includeArchived = true,
  month?: string
): Promise<{
  accounts: RunningDebtAccount[];
  auditLogs: RunningDebtAuditLog[];
  cashLedger: CashLedgerEntry[];
  summary: RunningDebtDashboardSummary;
}> {
  const params = new URLSearchParams({
    includeArchived: includeArchived ? 'true' : 'false',
  });
  if (month) {
    params.set('month', month);
  }
  const res = await apiRequest<{
    accounts: DbRunningDebtAccountDto[];
    cashTransactions: DbCashTransactionDto[];
    summary: DbRunningDebtSummaryDto;
  }>(`/api/running-debts?${params.toString()}`);

  const accounts: RunningDebtAccount[] = [];
  const auditLogs: RunningDebtAuditLog[] = [];

  for (const acc of res.accounts) {
    const accountId = String(acc.id);
    accounts.push({
      id: accountId,
      storeName: acc.storeName,
      ownerName: acc.ownerName ?? undefined,
      phoneNumber: acc.phoneNumber ?? undefined,
      address: acc.address ?? undefined,
      initialBalance: Number(acc.initialBalance),
      totalCharged: Number(acc.totalCharged),
      totalPaid: Number(acc.totalPaid),
      currentBalance: Number(acc.currentBalance),
      startDate: toDateOnly(acc.startDate),
      dueDate: acc.dueDate ? toDateOnly(acc.dueDate) : undefined,
      lastTransactionAt: acc.lastTransactionAt ? toDateOnly(acc.lastTransactionAt) : undefined,
      status: DB_TO_UI_RUNNING_DEBT_STATUS[acc.status] ?? 'AKTIF',
      notes: acc.notes ?? undefined,
      isDeleted: acc.isDeleted,
      deletedAt: acc.deletedAt ?? undefined,
      deleteReason: acc.deleteReason ?? undefined,
      createdAt: acc.createdAt,
      updatedAt: acc.updatedAt,
      entries: acc.entries.map((entry) => {
        const entryStatus: RunningDebtEntryStatus =
          entry.status === 'CANCELLED' ? 'DIBATALKAN' : 'VALID';
        return {
          id: String(entry.id),
          accountId,
          entryType: entry.entryType,
          status: entryStatus,
          transactionDate: toDateOnly(entry.transactionDate),
          description: entry.description,
          amount: Number(entry.amount),
          balanceAfter: Number(entry.balanceAfter),
          walletId: entry.walletId ? String(entry.walletId) : undefined,
          cashTransactionId: entry.cashTransactionId
            ? String(entry.cashTransactionId)
            : undefined,
          notes: entry.notes ?? undefined,
          cancelledAt: entry.cancelledAt ?? undefined,
          cancelReason: entry.cancelReason ?? undefined,
          createdAt: entry.createdAt,
        };
      }),
    });

    for (const log of acc.auditLogs) {
      auditLogs.push({
        id: String(log.id),
        accountId: log.accountId ? String(log.accountId) : accountId,
        entryId: log.entryId ? String(log.entryId) : undefined,
        walletId: log.walletId ? String(log.walletId) : undefined,
        action: DB_TO_UI_RUNNING_DEBT_AUDIT[log.action] ?? 'AKUN_DIUBAH',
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
      (tx.classification as CashLedgerEntry['classification']) ?? 'RUNNING_DEBT_PAYMENT',
    amount: Number(tx.amount),
    referenceType: 'RUNNING_DEBT_ENTRY',
    referenceId: String(tx.referenceId),
    reversalOfId: tx.reversalOfId ? String(tx.reversalOfId) : undefined,
    description: tx.description,
    createdAt: tx.createdAt,
  }));

  const summary: RunningDebtDashboardSummary = {
    monthPrefix: res.summary.monthPrefix,
    totalRunningDebt: Number(res.summary.totalRunningDebt),
    activeAccountCount: res.summary.activeAccountCount,
    monthlyCharged: Number(res.summary.monthlyCharged),
    monthlyPaid: Number(res.summary.monthlyPaid),
    largestAccount: res.summary.largestAccount
      ? {
          id: String(res.summary.largestAccount.id),
          storeName: res.summary.largestAccount.storeName,
          currentBalance: Number(res.summary.largestAccount.currentBalance),
        }
      : null,
  };

  return { accounts, auditLogs, cashLedger, summary };
}

export async function createRunningDebtAccountApi(payload: {
  storeName: string;
  ownerName?: string;
  phoneNumber?: string;
  address?: string;
  initialBalance: number;
  startDate: string;
  dueDate?: string;
  notes?: string;
}): Promise<string> {
  const res = await apiRequest<{ account: { id: number } }>('/api/running-debts', {
    method: 'POST',
    body: JSON.stringify({
      storeName: payload.storeName,
      ownerName: payload.ownerName || null,
      phoneNumber: payload.phoneNumber || null,
      address: payload.address || null,
      initialBalance: payload.initialBalance,
      startDate: payload.startDate,
      dueDate: payload.dueDate || null,
      notes: payload.notes || null,
    }),
  });
  return String(res.account.id);
}

export async function updateRunningDebtAccountApi(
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
): Promise<void> {
  await apiRequest(`/api/running-debts/${accountId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...(payload.storeName !== undefined ? { storeName: payload.storeName } : {}),
      ...(payload.ownerName !== undefined
        ? { ownerName: payload.ownerName || null }
        : {}),
      ...(payload.phoneNumber !== undefined
        ? { phoneNumber: payload.phoneNumber || null }
        : {}),
      ...(payload.address !== undefined ? { address: payload.address || null } : {}),
      ...(payload.initialBalance !== undefined
        ? { initialBalance: payload.initialBalance }
        : {}),
      ...(payload.startDate !== undefined ? { startDate: payload.startDate } : {}),
      ...(payload.dueDate !== undefined ? { dueDate: payload.dueDate || null } : {}),
      ...(payload.notes !== undefined ? { notes: payload.notes || null } : {}),
    }),
  });
}

export async function addRunningDebtChargeApi(
  accountId: string,
  payload: {
    transactionDate: string;
    description: string;
    amount: number;
    notes?: string;
    idempotencyKey?: string;
  }
): Promise<void> {
  await apiRequest(`/api/running-debts/${accountId}/charges`, {
    method: 'POST',
    body: JSON.stringify({
      transactionDate: payload.transactionDate,
      description: payload.description,
      amount: payload.amount,
      notes: payload.notes || null,
      idempotencyKey: payload.idempotencyKey || null,
    }),
  });
}

export async function addRunningDebtPaymentApi(
  accountId: string,
  payload: {
    transactionDate: string;
    amount: number;
    walletId: string;
    notes?: string;
    idempotencyKey?: string;
  }
): Promise<void> {
  await apiRequest(`/api/running-debts/${accountId}/payments`, {
    method: 'POST',
    body: JSON.stringify({
      transactionDate: payload.transactionDate,
      amount: payload.amount,
      walletId: Number(payload.walletId),
      notes: payload.notes || null,
      idempotencyKey: payload.idempotencyKey || null,
    }),
  });
}

export async function reverseRunningDebtEntryApi(
  entryId: string,
  reason: string
): Promise<void> {
  await apiRequest(`/api/running-debts/entries/${entryId}/reverse`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function deleteOrArchiveRunningDebtAccountApi(
  accountId: string,
  reason: string
): Promise<{
  mode: 'PERMANENT_DELETE' | 'ARCHIVE';
  deletedId: number;
  message: string;
}> {
  return apiRequest(`/api/running-debts/${accountId}`, {
    method: 'DELETE',
    body: JSON.stringify({ reason }),
  });
}

export async function restoreRunningDebtAccountApi(accountId: string): Promise<void> {
  await apiRequest(`/api/running-debts/${accountId}/restore`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// ============================================================================
// INCOMES API (PEMASUKAN — MySQL)
// ============================================================================

interface DbIncomeCategoryDto {
  id: number;
  name: string;
  slug: string;
}

interface DbIncomeDto {
  id: number;
  transactionDate: string;
  title: string;
  categoryId: number;
  walletId: number;
  amount: string | number;
  source: string;
  notes: string | null;
  isCancelled: boolean;
  cancelledAt: string | null;
  category: DbIncomeCategoryDto;
}

export async function fetchIncomesData(): Promise<{
  incomes: IncomeRecord[];
  incomeCategories: IncomeCategoryOption[];
  cashLedger: CashLedgerEntry[];
}> {
  const res = await apiRequest<{
    incomes: DbIncomeDto[];
    incomeCategories: DbIncomeCategoryDto[];
    cashTransactions: DbCashTransactionDto[];
  }>('/api/incomes');

  const incomes: IncomeRecord[] = res.incomes.map((item) => ({
    id: String(item.id),
    date: toDateOnly(item.transactionDate),
    title: item.title,
    category: item.category?.name ?? 'Lainnya',
    categoryId: String(item.categoryId),
    source: item.source,
    amount: Number(item.amount),
    walletId: String(item.walletId),
    notes: item.notes ?? undefined,
    isCancelled: item.isCancelled,
    cancelledAt: item.cancelledAt ?? undefined,
  }));

  const incomeCategories: IncomeCategoryOption[] = res.incomeCategories.map((c) => ({
    id: String(c.id),
    name: c.name,
    slug: c.slug,
  }));

  const cashLedger: CashLedgerEntry[] = res.cashTransactions.map((tx) => ({
    id: String(tx.id),
    date: toDateOnly(tx.transactionDate),
    walletId: String(tx.walletId),
    direction: tx.direction,
    classification: (tx.classification as CashLedgerEntry['classification']) ?? 'INCOME',
    amount: Number(tx.amount),
    referenceType: 'INCOME',
    referenceId: String(tx.referenceId),
    reversalOfId: tx.reversalOfId ? String(tx.reversalOfId) : undefined,
    description: tx.description,
    createdAt: tx.createdAt,
  }));

  return { incomes, incomeCategories, cashLedger };
}

export async function createIncomeApi(payload: {
  transactionDate: string;
  title: string;
  categoryId?: string;
  categoryName?: string;
  walletId: string;
  amount: number;
  source: string;
  notes?: string;
  idempotencyKey?: string;
}): Promise<string> {
  const res = await apiRequest<{ income: { id: number } }>('/api/incomes', {
    method: 'POST',
    headers: payload.idempotencyKey
      ? { 'Idempotency-Key': payload.idempotencyKey }
      : undefined,
    body: JSON.stringify({
      transactionDate: payload.transactionDate,
      title: payload.title,
      ...(payload.categoryId ? { categoryId: Number(payload.categoryId) } : {}),
      ...(payload.categoryName ? { categoryName: payload.categoryName } : {}),
      walletId: Number(payload.walletId),
      amount: payload.amount,
      source: payload.source,
      notes: payload.notes?.trim() || null,
      idempotencyKey: payload.idempotencyKey?.trim() || null,
    }),
  });
  return String(res.income.id);
}

export async function updateIncomeApi(
  incomeId: string,
  payload: {
    transactionDate?: string;
    title?: string;
    categoryId?: string;
    categoryName?: string;
    walletId?: string;
    amount?: number;
    source?: string;
    notes?: string;
  }
): Promise<void> {
  await apiRequest(`/api/incomes/${incomeId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...(payload.transactionDate !== undefined
        ? { transactionDate: payload.transactionDate }
        : {}),
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.categoryId ? { categoryId: Number(payload.categoryId) } : {}),
      ...(payload.categoryName ? { categoryName: payload.categoryName } : {}),
      ...(payload.walletId !== undefined ? { walletId: Number(payload.walletId) } : {}),
      ...(payload.amount !== undefined ? { amount: payload.amount } : {}),
      ...(payload.source !== undefined ? { source: payload.source } : {}),
      ...(payload.notes !== undefined ? { notes: payload.notes?.trim() || null } : {}),
    }),
  });
}

export async function deleteIncomeApi(
  incomeId: string,
  reason?: string
): Promise<{
  mode: 'PERMANENT_DELETE' | 'CANCELLED_WITH_REVERSAL';
  deletedId: number;
  message: string;
}> {
  return apiRequest(`/api/incomes/${incomeId}`, {
    method: 'DELETE',
    body: JSON.stringify({ reason: reason || null }),
  });
}

// ============================================================================
// EXPENSES & RECURRING EXPENSES API (PENGELUARAN — MySQL)
// ============================================================================

interface DbExpenseCategoryFullDto {
  id: number;
  name: string;
  slug: string;
  isRecurringType?: boolean;
}

interface DbExpenseDto {
  id: number;
  transactionDate: string;
  title: string;
  categoryId: number;
  walletId: number;
  amount: string | number;
  notes: string | null;
  isRecurring: boolean;
  isCancelled: boolean;
  category: DbExpenseCategoryFullDto;
  purchasedGoals?: Array<{ id: number; name: string }>;
}

interface DbRecurringPaymentDto {
  id: number;
  recurringExpenseId: number;
  walletId: number;
  periodKey: string;
  dueDate: string;
  paidAt: string;
  amount: string | number;
  notes: string | null;
}

interface DbRecurringExpenseDto {
  id: number;
  title: string;
  categoryId: number;
  defaultWalletId: number;
  amount: string | number;
  startDate: string;
  nextDueDate: string;
  period: 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  status: 'PENDING' | 'PAID' | 'OVERDUE';
  isActive: boolean;
  notes: string | null;
  category: DbExpenseCategoryFullDto;
  payments: DbRecurringPaymentDto[];
}

const DB_TO_UI_RECURRING_PERIOD: Record<'WEEKLY' | 'MONTHLY' | 'YEARLY', 'MINGGUAN' | 'BULANAN' | 'TAHUNAN'> = {
  WEEKLY: 'MINGGUAN',
  MONTHLY: 'BULANAN',
  YEARLY: 'TAHUNAN',
};

const UI_TO_DB_RECURRING_PERIOD: Record<'MINGGUAN' | 'BULANAN' | 'TAHUNAN', 'WEEKLY' | 'MONTHLY' | 'YEARLY'> = {
  MINGGUAN: 'WEEKLY',
  BULANAN: 'MONTHLY',
  TAHUNAN: 'YEARLY',
};

export async function fetchExpensesData(): Promise<{
  expenses: ExpenseRecord[];
  expenseCategories: ExpenseCategoryOption[];
  cashLedger: CashLedgerEntry[];
}> {
  const res = await apiRequest<{
    expenses: DbExpenseDto[];
    recurringExpenses: DbRecurringExpenseDto[];
    expenseCategories: DbExpenseCategoryFullDto[];
    cashTransactions: DbCashTransactionDto[];
  }>('/api/expenses');

  const todayStr = new Date().toISOString().slice(0, 10);
  const mappedExpenses: ExpenseRecord[] = [];

  for (const e of res.expenses) {
    mappedExpenses.push({
      id: String(e.id),
      title: e.title,
      kind: 'TIDAK_RUTIN',
      category: e.category?.name ?? 'Lainnya',
      categoryId: String(e.categoryId),
      amount: Number(e.amount),
      date: toDateOnly(e.transactionDate),
      status: 'LUNAS',
      walletId: String(e.walletId),
      notes: e.notes ?? undefined,
      recordSource: 'EXPENSE',
      linkedSavingsGoalName: e.purchasedGoals?.[0]?.name,
    });
  }

  for (const r of res.recurringExpenses) {
    const dueStr = toDateOnly(r.nextDueDate);
    const uiPeriod = DB_TO_UI_RECURRING_PERIOD[r.period] ?? 'BULANAN';
    const isOverdue = r.status === 'OVERDUE' || dueStr < todayStr;

    mappedExpenses.push({
      id: `rec-${r.id}`,
      title: r.title,
      kind: 'RUTIN',
      category: r.category?.name ?? 'Lainnya',
      categoryId: String(r.categoryId),
      amount: Number(r.amount),
      date: toDateOnly(r.startDate),
      dueDate: dueStr,
      period: uiPeriod,
      status: isOverdue ? 'TERLAMBAT' : 'BELUM_DIBAYAR',
      walletId: String(r.defaultWalletId),
      reminderDays: [7, 3, 1],
      notes: r.notes ?? undefined,
      recordSource: 'RECURRING_SCHEDULE',
      recurringExpenseId: String(r.id),
    });

    for (const p of r.payments ?? []) {
      mappedExpenses.push({
        id: `recpay-${p.id}`,
        title: r.title,
        kind: 'RUTIN',
        category: r.category?.name ?? 'Lainnya',
        categoryId: String(r.categoryId),
        amount: Number(p.amount),
        date: toDateOnly(p.paidAt),
        dueDate: toDateOnly(p.dueDate),
        period: uiPeriod,
        status: 'LUNAS',
        walletId: String(p.walletId),
        notes: p.notes ?? r.notes ?? undefined,
        recordSource: 'RECURRING_PAYMENT',
        recurringExpenseId: String(r.id),
        periodKey: p.periodKey,
      });
    }
  }

  const expenseCategories: ExpenseCategoryOption[] = res.expenseCategories.map((c) => ({
    id: String(c.id),
    name: c.name,
    slug: c.slug,
    isRecurringType: Boolean(c.isRecurringType),
  }));

  const cashLedger: CashLedgerEntry[] = res.cashTransactions.map((tx) => ({
    id: String(tx.id),
    date: toDateOnly(tx.transactionDate),
    walletId: String(tx.walletId),
    direction: tx.direction,
    classification: (tx.classification as CashLedgerEntry['classification']) ?? 'EXPENSE',
    amount: Number(tx.amount),
    referenceType:
      tx.referenceType === 'RECURRING_EXPENSE_PAYMENT'
        ? 'RECURRING_EXPENSE_PAYMENT'
        : 'EXPENSE',
    referenceId: String(tx.referenceId),
    reversalOfId: tx.reversalOfId ? String(tx.reversalOfId) : undefined,
    description: tx.description,
    createdAt: tx.createdAt,
  }));

  return { expenses: mappedExpenses, expenseCategories, cashLedger };
}

export async function createExpenseApi(payload: {
  transactionDate: string;
  title: string;
  categoryId?: string;
  categoryName?: string;
  walletId: string;
  amount: number;
  notes?: string;
  idempotencyKey?: string;
}): Promise<string> {
  const res = await apiRequest<{ expense: { id: number } }>('/api/expenses', {
    method: 'POST',
    headers: payload.idempotencyKey
      ? { 'Idempotency-Key': payload.idempotencyKey }
      : undefined,
    body: JSON.stringify({
      transactionDate: payload.transactionDate,
      title: payload.title,
      ...(payload.categoryId ? { categoryId: Number(payload.categoryId) } : {}),
      ...(payload.categoryName ? { categoryName: payload.categoryName } : {}),
      walletId: Number(payload.walletId),
      amount: payload.amount,
      notes: payload.notes || null,
      idempotencyKey: payload.idempotencyKey || null,
    }),
  });
  return String(res.expense.id);
}

export async function updateExpenseApi(
  expenseId: string,
  payload: {
    transactionDate?: string;
    title?: string;
    categoryId?: string;
    categoryName?: string;
    walletId?: string;
    amount?: number;
    notes?: string;
  }
): Promise<void> {
  await apiRequest(`/api/expenses/${expenseId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...(payload.transactionDate !== undefined
        ? { transactionDate: payload.transactionDate }
        : {}),
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.categoryId ? { categoryId: Number(payload.categoryId) } : {}),
      ...(payload.categoryName ? { categoryName: payload.categoryName } : {}),
      ...(payload.walletId !== undefined ? { walletId: Number(payload.walletId) } : {}),
      ...(payload.amount !== undefined ? { amount: payload.amount } : {}),
      ...(payload.notes !== undefined ? { notes: payload.notes || null } : {}),
    }),
  });
}

export async function deleteExpenseApi(
  expenseId: string,
  reason?: string
): Promise<{
  mode: 'PERMANENT_DELETE' | 'CANCELLED_WITH_REVERSAL';
  deletedId: number;
  message: string;
}> {
  return apiRequest(`/api/expenses/${expenseId}`, {
    method: 'DELETE',
    body: JSON.stringify({ reason: reason || null }),
  });
}

export async function createRecurringExpenseApi(payload: {
  title: string;
  categoryId?: string;
  categoryName?: string;
  defaultWalletId: string;
  amount: number;
  startDate: string;
  nextDueDate: string;
  period: 'MINGGUAN' | 'BULANAN' | 'TAHUNAN';
  notes?: string;
  idempotencyKey?: string;
}): Promise<string> {
  const res = await apiRequest<{ recurringExpense: { id: number } }>('/api/expenses/recurring', {
    method: 'POST',
    headers: payload.idempotencyKey
      ? { 'Idempotency-Key': payload.idempotencyKey }
      : undefined,
    body: JSON.stringify({
      title: payload.title,
      ...(payload.categoryId ? { categoryId: Number(payload.categoryId) } : {}),
      ...(payload.categoryName ? { categoryName: payload.categoryName } : {}),
      defaultWalletId: Number(payload.defaultWalletId),
      amount: payload.amount,
      startDate: payload.startDate,
      nextDueDate: payload.nextDueDate,
      period: UI_TO_DB_RECURRING_PERIOD[payload.period] ?? 'MONTHLY',
      notes: payload.notes || null,
      idempotencyKey: payload.idempotencyKey || null,
    }),
  });
  return String(res.recurringExpense.id);
}

export async function updateRecurringExpenseApi(
  recurringId: string,
  payload: {
    title?: string;
    categoryId?: string;
    categoryName?: string;
    defaultWalletId?: string;
    amount?: number;
    startDate?: string;
    nextDueDate?: string;
    period?: 'MINGGUAN' | 'BULANAN' | 'TAHUNAN';
    notes?: string;
  }
): Promise<void> {
  await apiRequest(`/api/expenses/recurring/${recurringId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.categoryId ? { categoryId: Number(payload.categoryId) } : {}),
      ...(payload.categoryName ? { categoryName: payload.categoryName } : {}),
      ...(payload.defaultWalletId !== undefined
        ? { defaultWalletId: Number(payload.defaultWalletId) }
        : {}),
      ...(payload.amount !== undefined ? { amount: payload.amount } : {}),
      ...(payload.startDate !== undefined ? { startDate: payload.startDate } : {}),
      ...(payload.nextDueDate !== undefined ? { nextDueDate: payload.nextDueDate } : {}),
      ...(payload.period !== undefined
        ? { period: UI_TO_DB_RECURRING_PERIOD[payload.period] }
        : {}),
      ...(payload.notes !== undefined ? { notes: payload.notes || null } : {}),
    }),
  });
}

export async function deleteRecurringExpenseApi(recurringId: string): Promise<{
  mode: 'PERMANENT_DELETE' | 'ARCHIVED';
  deletedId: number;
  message: string;
}> {
  return apiRequest(`/api/expenses/recurring/${recurringId}`, {
    method: 'DELETE',
  });
}

export async function payRecurringExpenseApi(
  recurringId: string,
  payload: {
    walletId: string;
    paidAt?: string;
    notes?: string;
    idempotencyKey?: string;
  }
): Promise<void> {
  await apiRequest(`/api/expenses/recurring/${recurringId}/pay`, {
    method: 'POST',
    headers: payload.idempotencyKey
      ? { 'Idempotency-Key': payload.idempotencyKey }
      : undefined,
    body: JSON.stringify({
      walletId: Number(payload.walletId),
      ...(payload.paidAt ? { paidAt: payload.paidAt } : {}),
      ...(payload.notes ? { notes: payload.notes } : {}),
      idempotencyKey: payload.idempotencyKey || null,
    }),
  });
}

export async function deleteRecurringPaymentApi(
  paymentId: string,
  reason?: string
): Promise<{
  mode: 'CANCELLED_WITH_REVERSAL';
  deletedId: number;
  message: string;
}> {
  return apiRequest(`/api/expenses/recurring/payments/${paymentId}`, {
    method: 'DELETE',
    body: JSON.stringify({ reason: reason || null }),
  });
}
