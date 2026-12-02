import {
  Archive,
  CheckCircle2,
  Eye,
  LayoutGrid,
  Plus,
  RotateCcw,
  Sparkles,
  Table2,
  Target,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DatabaseErrorBanner } from '../../components/common/DatabaseErrorBanner';
import { DeleteArchiveConfirmModal } from '../../components/common/DeleteArchiveConfirmModal';
import { EmptyState } from '../../components/common/EmptyState';
import { FilterDropdown } from '../../components/common/FilterDropdown';
import { PageHeader } from '../../components/common/PageHeader';
import { SearchInput } from '../../components/common/SearchInput';
import { StatCard } from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { DataTable, type DataTableColumn } from '../../components/tables/DataTable';
import { Button } from '../../components/ui/Button';
import { useFincopStore } from '../../hooks/useFincopStore';
import type { SavingsGoal } from '../../types/finance';
import { formatRupiah } from '../../utils/currency';
import { formatTanggalSingkat, formatWaktuSingkat } from '../../utils/date';
import { ContributionFormModal } from './ContributionFormModal';
import { SavingsGoalFormModal } from './SavingsGoalFormModal';
import {
  SAVINGS_CATEGORIES,
  SAVINGS_PRIORITY_META,
  SAVINGS_STATUS_META,
} from './SavingsStatusHelpers';

export function SavingsGoalsPage() {
  const navigate = useNavigate();
  const {
    savingsGoals,
    savingsAllocations,
    expenses,
    wallets,
    financeLoading,
    financeError,
    refreshFinanceData,
    getGoalProgress,
    getWalletName,
    getSavingsGoalDeletionImpact,
    deleteOrArchiveSavingsGoal,
    restoreSavingsGoal,
  } = useFincopStore();

  const [listTab, setListTab] = useState<'ACTIVE' | 'ARCHIVE'>('ACTIVE');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [walletFilter, setWalletFilter] = useState('ALL');

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [contribGoalId, setContribGoalId] = useState<string | undefined>(undefined);
  const [contribModalOpen, setContribModalOpen] = useState(false);
  const [deleteGoalId, setDeleteGoalId] = useState<string | null>(null);
  const [restoringGoalId, setRestoringGoalId] = useState<string | null>(null);

  const enrichedGoals = useMemo(() => {
    return savingsGoals.map((goal) => {
      const progress = getGoalProgress(goal.id)!;
      const goalAllocs = savingsAllocations.filter(
        (a) => a.goalId === goal.id && a.allocatedAmount > 0
      );
      const allocatedTotal = goalAllocs.reduce((s, a) => s + a.allocatedAmount, 0);
      const isArchived = Boolean(goal.isDeleted) || goal.status === 'DIARSIPKAN';
      return {
        goal,
        progress,
        goalAllocs,
        allocatedTotal,
        isArchived,
      };
    });
  }, [savingsGoals, savingsAllocations, getGoalProgress]);

  const nonArchivedItems = useMemo(
    () => enrichedGoals.filter((item) => !item.isArchived),
    [enrichedGoals]
  );

  const archivedItems = useMemo(
    () => enrichedGoals.filter((item) => item.isArchived),
    [enrichedGoals]
  );

  const filteredActiveItems = useMemo(() => {
    return nonArchivedItems.filter(({ goal, goalAllocs }) => {
      if (categoryFilter !== 'ALL' && goal.category !== categoryFilter) return false;
      if (priorityFilter !== 'ALL' && goal.priority !== priorityFilter) return false;
      if (statusFilter !== 'ALL' && goal.status !== statusFilter) return false;
      if (walletFilter !== 'ALL') {
        const usesWallet =
          goal.linkedWalletIds.includes(walletFilter) ||
          goalAllocs.some((a) => a.walletId === walletFilter);
        if (!usesWallet) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          goal.name.toLowerCase().includes(q) ||
          goal.description.toLowerCase().includes(q) ||
          goal.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [nonArchivedItems, categoryFilter, priorityFilter, statusFilter, walletFilter, search]);

  const filteredArchivedItems = useMemo(() => {
    return archivedItems.filter(({ goal, goalAllocs }) => {
      if (categoryFilter !== 'ALL' && goal.category !== categoryFilter) return false;
      if (walletFilter !== 'ALL') {
        const usesWallet =
          goal.linkedWalletIds.includes(walletFilter) ||
          goalAllocs.some((a) => a.walletId === walletFilter);
        if (!usesWallet) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          goal.name.toLowerCase().includes(q) ||
          goal.description.toLowerCase().includes(q) ||
          (goal.deleteReason ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [archivedItems, categoryFilter, walletFilter, search]);

  // Statistik KPI hanya menghitung target non-arsip
  const activeGoals = useMemo(
    () => nonArchivedItems.filter((item) => item.goal.status === 'AKTIF'),
    [nonArchivedItems]
  );

  const totalActiveTargetAmount = useMemo(
    () => activeGoals.reduce((sum, item) => sum + item.goal.targetAmount, 0),
    [activeGoals]
  );

  const totalAllocatedFunds = useMemo(() => {
    const reserved = new Set(['AKTIF', 'TERCAPAI', 'DITUNDA']);
    return nonArchivedItems
      .filter((item) => reserved.has(item.goal.status))
      .reduce((sum, item) => sum + item.allocatedTotal, 0);
  }, [nonArchivedItems]);

  const achievedCount = useMemo(
    () =>
      nonArchivedItems.filter(
        ({ goal }) =>
          goal.status === 'TERCAPAI' ||
          goal.status === 'SUDAH_DIBELI' ||
          goal.status === 'SELESAI'
      ).length,
    [nonArchivedItems]
  );

  const closestGoal = useMemo(() => {
    if (activeGoals.length === 0) return null;
    return [...activeGoals].sort(
      (a, b) => b.progress.percentage - a.progress.percentage
    )[0];
  }, [activeGoals]);

  const deleteTargetGoal = useMemo(
    () => savingsGoals.find((g) => g.id === deleteGoalId) ?? null,
    [savingsGoals, deleteGoalId]
  );

  const deleteImpact = useMemo(
    () => (deleteGoalId ? getSavingsGoalDeletionImpact(deleteGoalId) : null),
    [deleteGoalId, getSavingsGoalDeletionImpact]
  );

  type EnrichedRow = (typeof enrichedGoals)[number];

  const columns: DataTableColumn<EnrichedRow>[] = [
    {
      key: 'name',
      header: 'Nama Target',
      sortable: true,
      sortValue: (r) => r.goal.name,
      render: (r) => (
        <div className="flex items-center gap-2.5">
          {r.goal.imagePath ? (
            <img
              src={r.goal.imagePath}
              alt={r.goal.name}
              className="h-8 w-10 shrink-0 rounded-[2px] border border-[#E9E9E7] object-cover dark:border-[#343434]"
            />
          ) : (
            <div className="flex h-8 w-10 shrink-0 items-center justify-center rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] dark:border-[#343434] dark:bg-[#202020]">
              <Target className="h-4 w-4 text-[#E87932]" />
            </div>
          )}
          <div>
            <p className="font-medium text-[#252525] dark:text-[#E6E6E6]">{r.goal.name}</p>
            <p className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">{r.goal.category}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'targetAmount',
      header: 'Nominal Target',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.goal.targetAmount,
      render: (r) => <span className="font-mono">{formatRupiah(r.goal.targetAmount)}</span>,
    },
    {
      key: 'collected',
      header: 'Terkumpul',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.progress.totalCollected,
      render: (r) => (
        <span className="font-mono font-medium text-[#448361]">
          {formatRupiah(r.progress.totalCollected)}
        </span>
      ),
    },
    {
      key: 'remaining',
      header: 'Sisa Dana',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.progress.remainingAmount,
      render: (r) => (
        <span className="font-mono text-[#787774] dark:text-[#9B9B9B]">
          {formatRupiah(r.progress.remainingAmount)}
        </span>
      ),
    },
    {
      key: 'percentage',
      header: 'Progres',
      sortable: true,
      sortValue: (r) => r.progress.percentage,
      render: (r) => (
        <div className="flex items-center gap-2">
          <div className="h-1.5 w-20 bg-[#E9E9E7] dark:bg-[#343434]">
            <div
              className="h-1.5 bg-[#E87932]"
              style={{ width: `${Math.round(r.progress.percentage)}%` }}
            />
          </div>
          <span className="font-mono text-[12px] tabular-nums">
            {r.progress.percentage.toFixed(0)}%
          </span>
        </div>
      ),
    },
    {
      key: 'targetDate',
      header: 'Target Tanggal',
      sortable: true,
      sortValue: (r) => r.goal.targetDate,
      render: (r) => (
        <span className="whitespace-nowrap text-[#787774] tabular-nums dark:text-[#9B9B9B]">
          {formatTanggalSingkat(r.goal.targetDate)}
        </span>
      ),
    },
    {
      key: 'wallets',
      header: 'Dompet Alokasi',
      render: (r) => {
        const walletIds =
          r.goalAllocs.length > 0
            ? r.goalAllocs.map((a) => a.walletId)
            : r.goal.linkedWalletIds;
        return (
          <div className="flex flex-wrap gap-1">
            {walletIds.map((wid) => (
              <StatusBadge key={wid} tone="neutral">
                {getWalletName(wid)}
              </StatusBadge>
            ))}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => {
        const meta = SAVINGS_STATUS_META[r.goal.status];
        return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
      },
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          {(r.goal.status === 'AKTIF' || r.goal.status === 'DITUNDA') && (
            <Button
              variant="secondary"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                setContribGoalId(r.goal.id);
                setContribModalOpen(true);
              }}
            >
              + Setor
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/target-tabungan/${r.goal.id}`);
            }}
          >
            <Eye className="h-3.5 w-3.5" />
            Detail
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-[#D44C47] hover:text-[#D44C47]"
            title="Hapus atau arsipkan target"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteGoalId(r.goal.id);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const archiveColumns: DataTableColumn<EnrichedRow>[] = [
    {
      key: 'name',
      header: 'Nama Target',
      sortable: true,
      sortValue: (r) => r.goal.name,
      render: (r) => {
        const linkedExpense =
          r.goal.purchasedExpense ??
          (r.goal.purchasedExpenseId
            ? expenses.find((e) => e.id === r.goal.purchasedExpenseId)
            : undefined);
        return (
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="font-medium text-[#252525] dark:text-[#E6E6E6]">{r.goal.name}</p>
              <StatusBadge tone="neutral">{r.goal.category}</StatusBadge>
              {linkedExpense ? (
                <StatusBadge tone="accent">Terkait Pembelian</StatusBadge>
              ) : null}
            </div>
            <p className="mt-0.5 text-[12px] text-[#787774] dark:text-[#9B9B9B]">
              {r.progress.validContributionCount} setoran valid · Terkumpul{' '}
              <span className="font-mono">{formatRupiah(r.progress.totalCollected)}</span> dari{' '}
              <span className="font-mono">{formatRupiah(r.goal.targetAmount)}</span>
            </p>
          </div>
        );
      },
    },
    {
      key: 'deleteReason',
      header: 'Alasan Penghapusan',
      render: (r) => (
        <span className="text-[13px] text-[#252525] dark:text-[#E6E6E6]">
          {r.goal.deleteReason || '-'}
        </span>
      ),
    },
    {
      key: 'deletedAt',
      header: 'Tanggal Dihapus',
      sortable: true,
      sortValue: (r) => r.goal.deletedAt ?? '',
      render: (r) => (
        <span className="whitespace-nowrap text-[12px] text-[#787774] tabular-nums dark:text-[#9B9B9B]">
          {r.goal.deletedAt ? formatWaktuSingkat(r.goal.deletedAt) : '-'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: () => <StatusBadge tone="neutral">Diarsipkan</StatusBadge>,
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/target-tabungan/${r.goal.id}`);
            }}
          >
            <Eye className="h-3.5 w-3.5" />
            Detail
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={restoringGoalId === r.goal.id}
            onClick={(e) => {
              e.stopPropagation();
              setRestoringGoalId(r.goal.id);
              void restoreSavingsGoal(r.goal.id).finally(() => setRestoringGoalId(null));
            }}
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#448361]" />
            {restoringGoalId === r.goal.id ? 'Memulihkan...' : 'Pulihkan'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Target Tabungan (Wishlist)"
        subtitle="Rencanakan pembelian atau tujuan keuangan dengan alokasi dana tercadang (reserved funds) tanpa mengurangi saldo aktual dompet."
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setContribGoalId(activeGoals[0]?.goal.id);
                setContribModalOpen(true);
              }}
              disabled={activeGoals.length === 0}
            >
              <Wallet className="h-3.5 w-3.5 text-[#E87932]" />
              Catat Setoran
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingGoal(null);
                setGoalModalOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Target
            </Button>
          </>
        }
      />

      <DatabaseErrorBanner
        message={financeError}
        loading={financeLoading}
        onRetry={refreshFinanceData}
      />

      {financeLoading && savingsGoals.length === 0 ? (
        <div className="rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-4 py-3 text-[13px] text-[#787774] dark:border-[#343434] dark:bg-[#202020] dark:text-[#9B9B9B]">
          Memuat data target tabungan dari database MySQL...
        </div>
      ) : null}

      {/* Ringkasan Statistik (Hanya Target Non-Arsip) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Seluruh Target Aktif"
          value={formatRupiah(totalActiveTargetAmount)}
          helperText={`${activeGoals.length} target sedang berjalan`}
          icon={Target}
        />
        <StatCard
          label="Total Dana Dialokasikan"
          value={formatRupiah(totalAllocatedFunds)}
          helperText="Dana tercadang aktif (reserved funds)"
          icon={Wallet}
          tone="default"
        />
        <StatCard
          label="Target Tercapai / Selesai"
          value={`${achievedCount} Target`}
          helperText="Tercapai, selesai, atau sudah dibeli"
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label="Target Aktif Berjalan"
          value={`${activeGoals.length} Target`}
          helperText="Prioritas menabung saat ini"
          icon={Sparkles}
          tone="warning"
        />
      </div>

      {/* Tab Daftar Aktif vs Arsip */}
      <div className="flex items-center justify-between border-b border-[#E9E9E7] dark:border-[#343434]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setListTab('ACTIVE')}
            className={`border-b-2 px-3.5 py-2 text-[13px] font-medium transition-colors ${
              listTab === 'ACTIVE'
                ? 'border-[#E87932] text-[#E87932]'
                : 'border-transparent text-[#787774] hover:text-[#252525] dark:text-[#9B9B9B] dark:hover:text-[#E6E6E6]'
            }`}
          >
            Target Aktif ({nonArchivedItems.length})
          </button>
          <button
            type="button"
            onClick={() => setListTab('ARCHIVE')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-[13px] font-medium transition-colors ${
              listTab === 'ARCHIVE'
                ? 'border-[#E87932] text-[#E87932]'
                : 'border-transparent text-[#787774] hover:text-[#252525] dark:text-[#9B9B9B] dark:hover:text-[#E6E6E6]'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            Arsip ({archivedItems.length})
          </button>
        </div>
      </div>

      {listTab === 'ACTIVE' ? (
        <>
          {/* Highlight Target Paling Mendekati Selesai */}
          {closestGoal ? (
            <div className="flex flex-col justify-between gap-3 rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-4 py-3 dark:border-[#343434] dark:bg-[#202020] sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone="accent">Paling Mendekati Selesai</StatusBadge>
                  <span className="text-[14px] font-semibold text-[#252525] dark:text-[#E6E6E6]">
                    {closestGoal.goal.name}
                  </span>
                  <span className="font-mono text-[12px] font-medium text-[#E87932]">
                    {closestGoal.progress.percentage.toFixed(1)}%
                  </span>
                </div>
                <p className="mt-1 text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                  Terkumpul {formatRupiah(closestGoal.progress.totalCollected)} dari{' '}
                  {formatRupiah(closestGoal.goal.targetAmount)} · Kekurangan{' '}
                  <strong className="font-mono text-[#252525] dark:text-[#E6E6E6]">
                    {formatRupiah(closestGoal.progress.remainingAmount)}
                  </strong>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setContribGoalId(closestGoal.goal.id);
                    setContribModalOpen(true);
                  }}
                >
                  + Setor
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => navigate(`/target-tabungan/${closestGoal.goal.id}`)}
                >
                  Buka Detail
                </Button>
              </div>
            </div>
          ) : null}

          {/* Toolbar Pencarian, Filter & Pilihan Tampilan */}
          <div className="flex flex-col justify-between gap-3 rounded-[2px] border border-[#E9E9E7] bg-[#FFFFFF] p-3 dark:border-[#343434] dark:bg-[#191919] lg:flex-row lg:items-center">
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Cari target tabungan..."
                className="w-full sm:w-56"
              />
              <FilterDropdown
                ariaLabel="Filter kategori"
                value={categoryFilter}
                onChange={setCategoryFilter}
                options={[
                  { value: 'ALL', label: 'Semua Kategori' },
                  ...SAVINGS_CATEGORIES.map((c) => ({ value: c, label: c })),
                ]}
              />
              <FilterDropdown
                ariaLabel="Filter prioritas"
                value={priorityFilter}
                onChange={setPriorityFilter}
                options={[
                  { value: 'ALL', label: 'Semua Prioritas' },
                  { value: 'TINGGI', label: 'Prioritas Tinggi' },
                  { value: 'SEDANG', label: 'Prioritas Sedang' },
                  { value: 'RENDAH', label: 'Prioritas Rendah' },
                ]}
              />
              <FilterDropdown
                ariaLabel="Filter status"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'ALL', label: 'Semua Status' },
                  { value: 'AKTIF', label: 'Aktif' },
                  { value: 'TERCAPAI', label: 'Target Tercapai' },
                  { value: 'DITUNDA', label: 'Ditunda' },
                  { value: 'SUDAH_DIBELI', label: 'Sudah Dibeli' },
                  { value: 'SELESAI', label: 'Selesai' },
                  { value: 'DIBATALKAN', label: 'Dibatalkan' },
                ]}
              />
              <FilterDropdown
                ariaLabel="Filter dompet"
                value={walletFilter}
                onChange={setWalletFilter}
                options={[
                  { value: 'ALL', label: 'Semua Dompet' },
                  ...wallets.map((w) => ({ value: w.id, label: w.name })),
                ]}
              />
            </div>

            <div className="flex items-center gap-1 self-end lg:self-auto">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-[2px] border px-2.5 text-[12px] font-medium transition-colors ${
                  viewMode === 'grid'
                    ? 'border-[#E87932] bg-[#E87932] text-white'
                    : 'border-[#E9E9E7] bg-[#FFFFFF] text-[#787774] hover:text-[#252525] dark:border-[#343434] dark:bg-[#202020] dark:text-[#9B9B9B]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Kartu
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-[2px] border px-2.5 text-[12px] font-medium transition-colors ${
                  viewMode === 'table'
                    ? 'border-[#E87932] bg-[#E87932] text-white'
                    : 'border-[#E9E9E7] bg-[#FFFFFF] text-[#787774] hover:text-[#252525] dark:border-[#343434] dark:bg-[#202020] dark:text-[#9B9B9B]'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Tabel
              </button>
            </div>
          </div>

          {/* Konten Utama: Grid Kartu atau Tabel */}
          {filteredActiveItems.length === 0 ? (
            <EmptyState
              icon={Target}
              title="Belum Ada Target Tabungan Sesuai Filter"
              description="Buat target baru atau ubah kata kunci pencarian untuk melihat daftar wishlist tabungan Anda."
              actionLabel="Tambah Target Baru"
              onAction={() => {
                setEditingGoal(null);
                setGoalModalOpen(true);
              }}
            />
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredActiveItems.map(({ goal, progress, goalAllocs }) => {
                const statusMeta = SAVINGS_STATUS_META[goal.status];
                const prioMeta = SAVINGS_PRIORITY_META[goal.priority];
                const walletList =
                  goalAllocs.length > 0
                    ? goalAllocs.map((a) => ({
                        id: a.walletId,
                        name: getWalletName(a.walletId),
                        amount: a.allocatedAmount,
                      }))
                    : goal.linkedWalletIds.map((wid) => ({
                        id: wid,
                        name: getWalletName(wid),
                        amount: 0,
                      }));

                return (
                  <div
                    key={goal.id}
                    className="flex flex-col justify-between rounded-[2px] border border-[#E9E9E7] bg-[#FFFFFF] transition-colors hover:border-[#E87932]/70 dark:border-[#343434] dark:bg-[#191919]"
                  >
                    <div>
                      {goal.imagePath ? (
                        <img
                          src={goal.imagePath}
                          alt={goal.name}
                          className="h-36 w-full border-b border-[#E9E9E7] object-cover dark:border-[#343434]"
                        />
                      ) : (
                        <div className="flex h-24 items-center justify-between border-b border-[#E9E9E7] bg-[#F7F7F5] px-4 dark:border-[#343434] dark:bg-[#202020]">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-9 w-9 items-center justify-center rounded-[2px] border border-[#E9E9E7] bg-[#FFFFFF] dark:border-[#343434] dark:bg-[#191919]">
                              <Target className="h-4 w-4 text-[#E87932]" />
                            </div>
                            <span className="text-[12px] font-medium text-[#787774] dark:text-[#9B9B9B]">
                              {goal.category}
                            </span>
                          </div>
                          <StatusBadge tone={prioMeta.tone}>
                            Prioritas {prioMeta.label}
                          </StatusBadge>
                        </div>
                      )}

                      <div className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(`/target-tabungan/${goal.id}`)}
                            className="text-left text-[15px] font-semibold text-[#252525] hover:text-[#E87932] dark:text-[#E6E6E6]"
                          >
                            {goal.name}
                          </button>
                          <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
                        </div>

                        <p className="line-clamp-2 text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                          {goal.description}
                        </p>

                        {/* Progres Bar */}
                        <div>
                          <div className="mb-1 flex items-center justify-between text-[12px]">
                            <span className="font-mono font-semibold text-[#252525] dark:text-[#E6E6E6]">
                              {formatRupiah(progress.totalCollected)}
                            </span>
                            <span className="font-mono font-semibold text-[#E87932]">
                              {progress.percentage.toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-[#E9E9E7] dark:bg-[#343434]">
                            <div
                              className={`h-1.5 ${
                                progress.isAchieved ? 'bg-[#448361]' : 'bg-[#E87932]'
                              }`}
                              style={{ width: `${Math.min(progress.percentage, 100)}%` }}
                            />
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#787774] dark:text-[#9B9B9B]">
                            <span>Target: {formatRupiah(goal.targetAmount)}</span>
                            <span>Sisa: {formatRupiah(progress.remainingAmount)}</span>
                          </div>
                        </div>

                        {/* Info Tanggal & Dompet */}
                        <div className="space-y-1.5 border-t border-[#E9E9E7] pt-2.5 text-[12px] dark:border-[#343434]">
                          <div className="flex items-center justify-between">
                            <span className="text-[#787774] dark:text-[#9B9B9B]">Target Tanggal</span>
                            <span className="tabular-nums font-medium">
                              {formatTanggalSingkat(goal.targetDate)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {walletList.map((w) => (
                              <StatusBadge key={w.id} tone="neutral">
                                {w.name}
                                {w.amount > 0 ? `: ${formatRupiah(w.amount)}` : ''}
                              </StatusBadge>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Footer Aksi Kartu */}
                    <div className="flex items-center justify-between gap-2 border-t border-[#E9E9E7] bg-[#F7F7F5] px-4 py-2.5 dark:border-[#343434] dark:bg-[#202020]">
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate(`/target-tabungan/${goal.id}`)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Detail
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-[#D44C47] hover:text-[#D44C47]"
                          title="Hapus atau arsipkan target"
                          onClick={() => setDeleteGoalId(goal.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus
                        </Button>
                      </div>
                      {goal.status === 'AKTIF' || goal.status === 'DITUNDA' ? (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            setContribGoalId(goal.id);
                            setContribModalOpen(true);
                          }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Setor
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <DataTable
              rows={filteredActiveItems}
              columns={columns}
              rowKey={(r) => r.goal.id}
              onRowClick={(r) => navigate(`/target-tabungan/${r.goal.id}`)}
              emptyMessage="Belum ada target tabungan."
            />
          )}
        </>
      ) : (
        <div className="space-y-4">
          <div className="rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-4 py-3 text-[12px] text-[#787774] dark:border-[#343434] dark:bg-[#202020] dark:text-[#9B9B9B]">
            Target tabungan yang diarsipkan disembunyikan dari ringkasan aktif, dashboard, maupun laporan aktif. Seluruh riwayat setoran dan hubungan transaksi pembelian tetap tersimpan dan dapat dipulihkan jika saldo tersedia dompet mencukupi.
          </div>

          <DataTable
            rows={filteredArchivedItems}
            columns={archiveColumns}
            rowKey={(r) => r.goal.id}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Cari target atau alasan di arsip..."
            filterControls={
              <FilterDropdown
                ariaLabel="Filter kategori arsip"
                value={categoryFilter}
                onChange={setCategoryFilter}
                options={[
                  { value: 'ALL', label: 'Semua Kategori' },
                  ...SAVINGS_CATEGORIES.map((c) => ({ value: c, label: c })),
                ]}
              />
            }
            onRowClick={(r) => navigate(`/target-tabungan/${r.goal.id}`)}
            emptyMessage="Belum ada target tabungan yang diarsipkan."
          />
        </div>
      )}

      <SavingsGoalFormModal
        open={goalModalOpen}
        editingGoal={editingGoal}
        onClose={() => setGoalModalOpen(false)}
      />

      <ContributionFormModal
        open={contribModalOpen}
        defaultGoalId={contribGoalId}
        onClose={() => setContribModalOpen(false)}
      />

      <DeleteArchiveConfirmModal
        open={Boolean(deleteTargetGoal && deleteImpact)}
        title="Hapus Target Tabungan?"
        itemName={deleteTargetGoal?.name ?? ''}
        relatedAmountLabel="Nominal Target"
        relatedAmountValue={formatRupiah(deleteTargetGoal?.targetAmount ?? 0)}
        secondaryAmountLabel="Alokasi Dana Aktif"
        secondaryAmountValue={formatRupiah(deleteImpact?.allocatedTotal ?? 0)}
        historyCountLabel="Riwayat Setoran"
        historyCount={deleteImpact?.contributionCount ?? 0}
        canPermanentDelete={Boolean(deleteImpact?.canPermanentDelete)}
        balanceImpactMessage={deleteImpact?.balanceImpactMessage ?? ''}
        archiveNoticeMessage={
          deleteImpact?.hasPurchaseTransaction
            ? 'Target ini sudah terhubung dengan transaksi pengeluaran pembelian. Target akan diarsipkan (soft delete) agar histori transaksi tetap valid.'
            : 'Target ini sudah memiliki riwayat setoran sehingga tidak dapat dihapus permanen. Alokasi dana aktif akan dilepaskan kembali ke saldo tersedia sebelum target dipindahkan ke Arsip.'
        }
        onConfirm={async (reason) => {
          if (!deleteTargetGoal) return false;
          const ok = await deleteOrArchiveSavingsGoal(deleteTargetGoal.id, reason);
          if (ok) setDeleteGoalId(null);
          return ok;
        }}
        onCancel={() => setDeleteGoalId(null)}
      />
    </div>
  );
}
