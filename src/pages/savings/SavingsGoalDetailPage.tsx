import {
  Archive,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Receipt,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Target,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { SavingsGrowthChart } from '../../components/charts/SavingsGrowthChart';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { DatabaseErrorBanner } from '../../components/common/DatabaseErrorBanner';
import { DateRangePicker } from '../../components/common/DateRangePicker';
import { DeleteArchiveConfirmModal } from '../../components/common/DeleteArchiveConfirmModal';
import { EmptyState } from '../../components/common/EmptyState';
import { FilterDropdown } from '../../components/common/FilterDropdown';
import { PageHeader } from '../../components/common/PageHeader';
import { StatCard } from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Button } from '../../components/ui/Button';
import { useFincopStore } from '../../hooks/useFincopStore';
import type { SavingsContribution } from '../../types/finance';
import { formatRupiah } from '../../utils/currency';
import { formatTanggalSingkat, formatWaktuSingkat } from '../../utils/date';
import { ContributionFormModal } from './ContributionFormModal';
import { PurchaseGoalModal } from './PurchaseGoalModal';
import { SavingsGoalFormModal } from './SavingsGoalFormModal';
import {
  SAVINGS_AUDIT_ACTION_LABELS,
  SAVINGS_PRIORITY_META,
  SAVINGS_STATUS_META,
} from './SavingsStatusHelpers';

export function SavingsGoalDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    savingsGoals,
    savingsAllocations,
    savingsContributions,
    savingsAuditLogs,
    expenses,
    wallets,
    financeLoading,
    financeError,
    refreshFinanceData,
    getGoalProgress,
    getWalletName,
    getWalletAvailableBalance,
    updateSavingsGoalStatus,
    cancelSavingsContribution,
    getSavingsGoalDeletionImpact,
    deleteOrArchiveSavingsGoal,
    restoreSavingsGoal,
  } = useFincopStore();

  const goal = useMemo(
    () => savingsGoals.find((g) => g.id === id) ?? null,
    [savingsGoals, id]
  );

  const [editGoalOpen, setEditGoalOpen] = useState(false);
  const [contribOpen, setContribOpen] = useState(false);
  const [contribDefaultWalletId, setContribDefaultWalletId] = useState<string | undefined>(
    undefined
  );
  const [editingContrib, setEditingContrib] = useState<SavingsContribution | null>(null);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [cancelGoalConfirmOpen, setCancelGoalConfirmOpen] = useState(false);
  const [completeGoalConfirmOpen, setCompleteGoalConfirmOpen] = useState(false);
  const [cancelContribTarget, setCancelContribTarget] =
    useState<SavingsContribution | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const [contribStartDate, setContribStartDate] = useState('');
  const [contribEndDate, setContribEndDate] = useState('');
  const [contribWalletFilter, setContribWalletFilter] = useState('ALL');

  const [statusBusy, setStatusBusy] = useState(false);

  const deleteImpact = useMemo(
    () => (goal ? getSavingsGoalDeletionImpact(goal.id) : null),
    [goal, getSavingsGoalDeletionImpact]
  );

  if (financeLoading && !goal) {
    return (
      <div className="space-y-4">
        <Button variant="secondary" size="sm" onClick={() => navigate('/target-tabungan')}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Target Tabungan
        </Button>
        <div className="rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-4 py-6 text-[13px] text-[#787774] dark:border-[#343434] dark:bg-[#202020] dark:text-[#9B9B9B]">
          Memuat detail target tabungan dari database MySQL...
        </div>
      </div>
    );
  }

  if (!goal) {
    return (
      <div className="space-y-4">
        <Button variant="secondary" size="sm" onClick={() => navigate('/target-tabungan')}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Target Tabungan
        </Button>
        <DatabaseErrorBanner
          message={financeError}
          loading={financeLoading}
          onRetry={refreshFinanceData}
        />
        <EmptyState
          icon={Target}
          title="Target Tabungan Tidak Ditemukan"
          description="Target yang Anda cari mungkin sudah dihapus permanen dari database MySQL atau tidak tersedia."
          actionLabel="Kembali ke Daftar Target"
          onAction={() => navigate('/target-tabungan')}
        />
      </div>
    );
  }

  const progress = getGoalProgress(goal.id)!;
  const statusMeta = SAVINGS_STATUS_META[goal.status];
  const prioMeta = SAVINGS_PRIORITY_META[goal.priority];
  const isArchived = Boolean(goal.isDeleted) || goal.status === 'DIARSIPKAN';
  const linkedPurchaseExpense =
    goal.purchasedExpense ??
    (goal.purchasedExpenseId
      ? expenses.find((e) => e.id === goal.purchasedExpenseId) ?? null
      : null);

  const goalAllocs = savingsAllocations.filter((a) => a.goalId === goal.id);
  const walletCards = Array.from(
    new Set([...goal.linkedWalletIds, ...goalAllocs.map((a) => a.walletId)])
  ).map((wid) => {
    const wallet = wallets.find((w) => w.id === wid);
    const alloc = goalAllocs.find((a) => a.walletId === wid);
    return {
      walletId: wid,
      walletName: wallet?.name ?? getWalletName(wid),
      actualBalance: wallet?.currentBalance ?? 0,
      availableBalance: getWalletAvailableBalance(wid),
      allocatedAmount: alloc?.allocatedAmount ?? 0,
      isActive: wallet?.isActive ?? false,
    };
  });

  const filteredContributions = savingsContributions
    .filter((c) => {
      if (c.goalId !== goal.id) return false;
      if (contribWalletFilter !== 'ALL' && c.walletId !== contribWalletFilter) return false;
      if (contribStartDate && c.contributionDate < contribStartDate) return false;
      if (contribEndDate && c.contributionDate > contribEndDate) return false;
      return true;
    })
    .sort((a, b) => b.contributionDate.localeCompare(a.contributionDate));

  const goalAuditLogs = savingsAuditLogs
    .filter((l) => l.goalId === goal.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const isClosed =
    isArchived ||
    goal.status === 'DIBATALKAN' ||
    goal.status === 'SELESAI' ||
    goal.status === 'SUDAH_DIBELI';

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => navigate('/target-tabungan')}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Daftar Target
        </Button>
      </div>

      <PageHeader
        title={goal.name}
        subtitle={`${goal.category} · Mulai ${formatTanggalSingkat(goal.startDate)} · Target ${formatTanggalSingkat(goal.targetDate)}`}
        actions={
          isArchived ? (
            <Button
              variant="primary"
              size="sm"
              disabled={statusBusy}
              onClick={() => {
                setStatusBusy(true);
                void restoreSavingsGoal(goal.id).finally(() => setStatusBusy(false));
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {statusBusy ? 'Memulihkan...' : 'Pulihkan Target'}
            </Button>
          ) : (
            <>
              {!isClosed ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setEditingContrib(null);
                    setContribDefaultWalletId(goal.linkedWalletIds[0]);
                    setContribOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Setoran
                </Button>
              ) : null}
              <Button variant="secondary" size="sm" onClick={() => setEditGoalOpen(true)}>
                <Pencil className="h-3.5 w-3.5" />
                Edit Target
              </Button>
              {goal.status === 'AKTIF' || goal.status === 'TERCAPAI' ? (
                <Button variant="secondary" size="sm" onClick={() => setPurchaseOpen(true)}>
                  <ShoppingBag className="h-3.5 w-3.5 text-[#E87932]" />
                  Tandai Sudah Dibeli
                </Button>
              ) : null}
              {!isClosed ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setCompleteGoalConfirmOpen(true)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#448361]" />
                  Tandai Selesai
                </Button>
              ) : null}
              {goal.status === 'AKTIF' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={statusBusy}
                  onClick={() => {
                    setStatusBusy(true);
                    void updateSavingsGoalStatus(goal.id, 'DITUNDA').finally(() =>
                      setStatusBusy(false)
                    );
                  }}
                >
                  <PauseCircle className="h-3.5 w-3.5 text-[#CB912F]" />
                  Tunda
                </Button>
              ) : goal.status === 'DITUNDA' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={statusBusy}
                  onClick={() => {
                    setStatusBusy(true);
                    void updateSavingsGoalStatus(goal.id, 'AKTIF').finally(() =>
                      setStatusBusy(false)
                    );
                  }}
                >
                  <PlayCircle className="h-3.5 w-3.5 text-[#448361]" />
                  Aktifkan
                </Button>
              ) : null}
              {!isClosed ? (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setCancelGoalConfirmOpen(true)}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Batalkan
                </Button>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                className="border-[#D44C47]/40 text-[#D44C47] hover:bg-[#D44C47]/10"
                onClick={() => setDeleteConfirmOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus
              </Button>
            </>
          )
        }
      />

      <DatabaseErrorBanner
        message={financeError}
        loading={financeLoading}
        onRetry={refreshFinanceData}
      />

      {/* Banner Arsip */}
      {isArchived ? (
        <div className="flex flex-col justify-between gap-3 rounded-[2px] border border-[#CB912F]/40 bg-[#CB912F]/10 px-4 py-3.5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <Archive className="mt-0.5 h-4 w-4 shrink-0 text-[#CB912F]" />
            <div>
              <p className="text-[14px] font-semibold text-[#252525] dark:text-[#E6E6E6]">
                Target Ini Berada di Arsip
              </p>
              <p className="mt-0.5 text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                Diarsipkan pada {goal.deletedAt ? formatWaktuSingkat(goal.deletedAt) : '-'} · Alasan:{' '}
                <strong className="text-[#252525] dark:text-[#E6E6E6]">
                  {goal.deleteReason || '-'}
                </strong>
              </p>
              <p className="mt-0.5 text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                Alokasi aktif telah dilepaskan ke saldo tersedia dompet. Riwayat setoran tetap tersimpan dan target dapat dipulihkan jika saldo tersedia mencukupi.
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            size="sm"
            disabled={statusBusy}
            onClick={() => {
              setStatusBusy(true);
              void restoreSavingsGoal(goal.id).finally(() => setStatusBusy(false));
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {statusBusy ? 'Memulihkan...' : 'Pulihkan Target'}
          </Button>
        </div>
      ) : null}

      {/* Banner Transaksi Pembelian Terkait */}
      {linkedPurchaseExpense ? (
        <div className="flex flex-col justify-between gap-2 rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-4 py-3 dark:border-[#343434] dark:bg-[#202020] sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5 text-[13px]">
            <Receipt className="h-4 w-4 shrink-0 text-[#448361]" />
            <div>
              <span className="font-medium text-[#252525] dark:text-[#E6E6E6]">
                Terhubung ke Transaksi Pengeluaran:{' '}
              </span>
              <span className="text-[#787774] dark:text-[#9B9B9B]">
                {linkedPurchaseExpense.title} ({formatTanggalSingkat(linkedPurchaseExpense.date)}) ·{' '}
              </span>
              <span className="font-mono font-semibold text-[#D44C47]">
                {formatRupiah(linkedPurchaseExpense.amount)}
              </span>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate('/pengeluaran')}
          >
            Lihat di Pengeluaran
          </Button>
        </div>
      ) : null}

      {/* Banner Target Tercapai */}
      {!isArchived && goal.status === 'TERCAPAI' ? (
        <div className="flex flex-col justify-between gap-3 rounded-[2px] border border-[#448361]/40 bg-[#448361]/10 px-4 py-3.5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#448361]" />
            <div>
              <p className="text-[14px] font-semibold text-[#252525] dark:text-[#E6E6E6]">
                Target Tercapai — Dana Terkumpul {formatRupiah(progress.totalCollected)}
              </p>
              <p className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                Pembelian tidak dicatat otomatis sebagai pengeluaran. Pilih langkah lanjutan: catat pembelian barang, tandai selesai, atau pertahankan dana di alokasi dompet.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button variant="primary" size="sm" onClick={() => setPurchaseOpen(true)}>
              <ShoppingBag className="h-3.5 w-3.5" />
              Catat Sudah Dibeli
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setCompleteGoalConfirmOpen(true)}
            >
              Tandai Selesai
            </Button>
          </div>
        </div>
      ) : null}

      {/* Informasi Target & Foto */}
      <section className="grid grid-cols-1 gap-4 rounded-[2px] border border-[#E9E9E7] bg-[#FFFFFF] p-4 dark:border-[#343434] dark:bg-[#191919] lg:grid-cols-12">
        <div className="lg:col-span-3">
          {goal.imagePath ? (
            <img
              src={goal.imagePath}
              alt={goal.name}
              className="h-40 w-full rounded-[2px] border border-[#E9E9E7] object-cover dark:border-[#343434]"
            />
          ) : (
            <div className="flex h-40 flex-col items-center justify-center rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] text-center dark:border-[#343434] dark:bg-[#202020]">
              <Target className="h-7 w-7 text-[#E87932]" />
              <span className="mt-2 text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                {goal.category}
              </span>
            </div>
          )}
        </div>
        <div className="flex flex-col justify-between space-y-3 lg:col-span-9">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
              <StatusBadge tone={prioMeta.tone}>Prioritas {prioMeta.label}</StatusBadge>
              <StatusBadge tone="neutral">{goal.category}</StatusBadge>
            </div>
            <p className="text-[14px] text-[#252525] dark:text-[#E6E6E6]">{goal.description}</p>
            {goal.notes ? (
              <p className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                Catatan: {goal.notes}
              </p>
            ) : null}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-[12px]">
              <span className="font-medium text-[#787774] dark:text-[#9B9B9B]">
                Progres Pencapaian Target
              </span>
              <span className="font-mono font-semibold text-[#E87932]">
                {progress.percentage.toFixed(1)}%
              </span>
            </div>
            <div className="h-2 w-full bg-[#E9E9E7] dark:bg-[#343434]">
              <div
                className={`h-2 transition-all ${
                  progress.isAchieved ? 'bg-[#448361]' : 'bg-[#E87932]'
                }`}
                style={{ width: `${Math.min(progress.percentage, 100)}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Metrik Progres */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Target"
          value={formatRupiah(goal.targetAmount)}
          helperText={`Target tanggal ${formatTanggalSingkat(goal.targetDate)}`}
          icon={Target}
        />
        <StatCard
          label="Dana Terkumpul (Valid)"
          value={formatRupiah(progress.totalCollected)}
          helperText={`${progress.validContributionCount} setoran valid tercatat`}
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label="Kekurangan Dana"
          value={formatRupiah(progress.remainingAmount)}
          helperText={progress.remainingAmount === 0 ? 'Target sudah terpenuhi' : 'Menuju 100%'}
          icon={Target}
          tone={progress.remainingAmount === 0 ? 'success' : 'warning'}
        />
        <StatCard
          label="Estimasi Tercapai (Indikatif)"
          value={progress.estimatedDateLabel}
          helperText={progress.estimateNote}
          icon={CalendarClock}
        />
      </div>

      {/* Grafik Perkembangan & Dompet yang Digunakan */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="rounded-[2px] border border-[#E9E9E7] bg-[#FFFFFF] p-4 dark:border-[#343434] dark:bg-[#191919] lg:col-span-7">
          <h2 className="mb-1 text-[15px] font-semibold">Grafik Perkembangan Tabungan</h2>
          <p className="mb-3 text-[12px] text-[#787774] dark:text-[#9B9B9B]">
            Akumulasi setoran valid terhadap target {formatRupiah(goal.targetAmount)}
          </p>
          <SavingsGrowthChart
            data={progress.growthSeries}
            targetAmount={goal.targetAmount}
          />
        </section>

        <section className="rounded-[2px] border border-[#E9E9E7] bg-[#FFFFFF] dark:border-[#343434] dark:bg-[#191919] lg:col-span-5">
          <div className="border-b border-[#E9E9E7] px-4 py-3 dark:border-[#343434]">
            <h2 className="text-[15px] font-semibold">Dompet Penyimpanan Alokasi</h2>
            <p className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">
              Dana tercadang tidak mengurangi saldo aktual dompet
            </p>
          </div>
          <div className="divide-y divide-[#E9E9E7] dark:divide-[#343434]">
            {walletCards.map((wc) => (
              <div
                key={wc.walletId}
                className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[#252525] dark:text-[#E6E6E6]">
                    {wc.walletName}
                  </p>
                  <p className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                    Saldo tersedia dompet: {formatRupiah(wc.availableBalance)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono font-semibold text-[#E87932]">
                    {formatRupiah(wc.allocatedAmount)}
                  </span>
                  {!isClosed && wc.isActive ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setEditingContrib(null);
                        setContribDefaultWalletId(wc.walletId);
                        setContribOpen(true);
                      }}
                    >
                      + Setor
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Riwayat Setoran */}
      <section className="rounded-none border border-[#E9E9E7] bg-[#FFFFFF] dark:border-[#343434] dark:bg-[#191919]">
        <div className="flex flex-col justify-between gap-3 border-b border-[#E9E9E7] px-4 py-3 dark:border-[#343434] lg:flex-row lg:items-center">
          <div>
            <h2 className="text-[15px] font-semibold">Riwayat Setoran Tabungan</h2>
            <p className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">
              Riwayat keuangan tidak dihapus permanen; pembatalan otomatis mengembalikan alokasi ke saldo tersedia.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DateRangePicker
              startDate={contribStartDate}
              endDate={contribEndDate}
              onStartDateChange={setContribStartDate}
              onEndDateChange={setContribEndDate}
            />
            <FilterDropdown
              ariaLabel="Filter dompet setoran"
              value={contribWalletFilter}
              onChange={setContribWalletFilter}
              options={[
                { value: 'ALL', label: 'Semua Dompet' },
                ...wallets.map((w) => ({ value: w.id, label: w.name })),
              ]}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E9E9E7] bg-[#F7F7F5] text-[12px] font-medium text-[#787774] dark:border-[#343434] dark:bg-[#202020] dark:text-[#9B9B9B]">
                <th className="px-4 py-2.5 font-medium">Tanggal</th>
                <th className="px-4 py-2.5 font-medium">Dompet Sumber</th>
                <th className="px-4 py-2.5 font-medium">Catatan</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Nominal</th>
                <th className="px-4 py-2.5 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9E9E7] dark:divide-[#343434]">
              {filteredContributions.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-2.5 whitespace-nowrap text-[#787774] tabular-nums dark:text-[#9B9B9B]">
                    {formatTanggalSingkat(c.contributionDate)}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge tone="neutral">{getWalletName(c.walletId)}</StatusBadge>
                  </td>
                  <td className="px-4 py-2.5 text-[#787774] dark:text-[#9B9B9B]">
                    {c.note || '-'}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge tone={c.status === 'VALID' ? 'success' : 'danger'}>
                      {c.status === 'VALID' ? 'Valid' : 'Dibatalkan'}
                    </StatusBadge>
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono font-medium tabular-nums ${
                      c.status === 'VALID'
                        ? 'text-[#448361]'
                        : 'text-[#787774] line-through dark:text-[#9B9B9B]'
                    }`}
                  >
                    {formatRupiah(c.amount)}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {c.status === 'VALID' && !isClosed ? (
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingContrib(c);
                            setContribOpen(true);
                          }}
                          title="Edit setoran"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setCancelContribTarget(c)}
                          title="Batalkan setoran"
                          className="text-[#D44C47]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <span className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">-</span>
                    )}
                  </td>
                </tr>
              ))}
              {filteredContributions.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-[13px] text-[#787774] dark:text-[#9B9B9B]"
                  >
                    Belum ada setoran yang sesuai filter.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Riwayat Perubahan (Audit Log) */}
      <section className="rounded-none border border-[#E9E9E7] bg-[#FFFFFF] dark:border-[#343434] dark:bg-[#191919]">
        <div className="border-b border-[#E9E9E7] px-4 py-3 dark:border-[#343434]">
          <h2 className="text-[15px] font-semibold">Riwayat Perubahan & Audit Alokasi</h2>
        </div>
        <div className="divide-y divide-[#E9E9E7] dark:divide-[#343434]">
          {goalAuditLogs.map((log) => (
            <div
              key={log.id}
              className="flex flex-col justify-between gap-1 px-4 py-2.5 text-[13px] sm:flex-row sm:items-center"
            >
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  tone={
                    log.action === 'SETORAN_DIBATALKAN' || log.action === 'TARGET_DIHAPUS'
                      ? 'danger'
                      : log.action === 'TARGET_DIARSIPKAN'
                        ? 'warning'
                        : log.action === 'BARANG_DIBELI' || log.action === 'TARGET_DIPULIHKAN'
                          ? 'success'
                          : 'neutral'
                  }
                >
                  {SAVINGS_AUDIT_ACTION_LABELS[log.action]}
                </StatusBadge>
                <span className="text-[#252525] dark:text-[#E6E6E6]">{log.description}</span>
              </div>
              <span className="text-[12px] text-[#787774] tabular-nums shrink-0 dark:text-[#9B9B9B]">
                {formatWaktuSingkat(log.createdAt)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Modals */}
      <SavingsGoalFormModal
        open={editGoalOpen && !isArchived}
        editingGoal={goal}
        onClose={() => setEditGoalOpen(false)}
      />

      <ContributionFormModal
        open={contribOpen}
        defaultGoalId={goal.id}
        defaultWalletId={contribDefaultWalletId}
        editingContribution={editingContrib}
        onClose={() => {
          setContribOpen(false);
          setEditingContrib(null);
        }}
      />

      <PurchaseGoalModal
        open={purchaseOpen}
        goal={goal}
        onClose={() => setPurchaseOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(cancelContribTarget)}
        title="Batalkan Setoran Tabungan?"
        message={
          cancelContribTarget
            ? `Setoran ${formatRupiah(cancelContribTarget.amount)} dari ${getWalletName(cancelContribTarget.walletId)} akan ditandai Dibatalkan dan alokasi dikembalikan ke saldo tersedia (riwayat tetap tersimpan untuk audit).`
            : ''
        }
        confirmLabel="Ya, Batalkan Setoran"
        onConfirm={async () => {
          if (cancelContribTarget) {
            const ok = await cancelSavingsContribution(cancelContribTarget.id);
            if (ok) setCancelContribTarget(null);
          }
        }}
        onCancel={() => setCancelContribTarget(null)}
      />

      <ConfirmDialog
        open={completeGoalConfirmOpen}
        title="Tandai Target Selesai?"
        message={`Target "${goal.name}" akan ditandai Selesai tanpa membuat transaksi pengeluaran otomatis. Seluruh alokasi dana tercadang akan dilepaskan menjadi saldo tersedia dompet.`}
        danger={false}
        confirmLabel="Ya, Tandai Selesai"
        onConfirm={async () => {
          const ok = await updateSavingsGoalStatus(goal.id, 'SELESAI');
          if (ok) setCompleteGoalConfirmOpen(false);
        }}
        onCancel={() => setCompleteGoalConfirmOpen(false)}
      />

      <ConfirmDialog
        open={cancelGoalConfirmOpen}
        title="Batalkan Target Tabungan?"
        message={`Target "${goal.name}" akan dibatalkan dan seluruh dana alokasi aktif akan dikembalikan menjadi saldo tersedia dompet.`}
        confirmLabel="Ya, Batalkan Target"
        onConfirm={async () => {
          const ok = await updateSavingsGoalStatus(goal.id, 'DIBATALKAN');
          if (ok) setCancelGoalConfirmOpen(false);
        }}
        onCancel={() => setCancelGoalConfirmOpen(false)}
      />

      <DeleteArchiveConfirmModal
        open={deleteConfirmOpen && Boolean(deleteImpact)}
        title="Hapus Target Tabungan?"
        itemName={goal.name}
        relatedAmountLabel="Nominal Target"
        relatedAmountValue={formatRupiah(goal.targetAmount)}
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
          const isPermanent = Boolean(deleteImpact?.canPermanentDelete);
          const ok = await deleteOrArchiveSavingsGoal(goal.id, reason);
          if (ok) {
            setDeleteConfirmOpen(false);
            if (isPermanent) {
              navigate('/target-tabungan');
            }
          }
          return ok;
        }}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </div>
  );
}
