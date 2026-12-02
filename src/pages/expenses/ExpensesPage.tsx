import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { DateRangePicker } from '../../components/common/DateRangePicker';
import { FilterDropdown } from '../../components/common/FilterDropdown';
import { PageHeader } from '../../components/common/PageHeader';
import { StatCard } from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { CurrencyInput } from '../../components/forms/CurrencyInput';
import { FormModal } from '../../components/forms/FormModal';
import { WalletSelector } from '../../components/forms/WalletSelector';
import { DataTable, type DataTableColumn } from '../../components/tables/DataTable';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';
import { useFincopStore } from '../../hooks/useFincopStore';
import type { ExpenseRecord } from '../../types/finance';
import { formatRupiah } from '../../utils/currency';
import {
  formatTanggalSingkat,
  getTodayIsoDate,
  isDateInTransactionPeriod,
  type TransactionPeriodFilter,
} from '../../utils/date';

const FALLBACK_NON_RECURRING_CATEGORIES = [
  'Makan',
  'Transportasi',
  'Belanja',
  'Hiburan',
  'Kebutuhan pribadi',
  'Lainnya',
];

const FALLBACK_RECURRING_CATEGORIES = [
  'WiFi',
  'Listrik',
  'BPJS',
  'Langganan aplikasi',
  'Hosting',
  'VPS',
  'Domain',
  'Lainnya',
];

const expenseSchema = z.object({
  kind: z.enum(['TIDAK_RUTIN', 'RUTIN']),
  title: z.string().trim().min(2, 'Nama pengeluaran minimal 2 karakter'),
  category: z.string().min(1, 'Kategori wajib dipilih'),
  amount: z.coerce.number().positive('Nominal harus lebih dari 0'),
  date: z.string().min(1, 'Tanggal wajib diisi'),
  dueDate: z.string().optional(),
  period: z.enum(['MINGGUAN', 'BULANAN', 'TAHUNAN']).optional(),
  walletId: z.string().min(1, 'Dompet wajib dipilih'),
  notes: z.string().optional(),
});

type ExpenseFormValues = z.infer<typeof expenseSchema>;

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `exp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function ExpensesPage() {
  const {
    expenses,
    expenseCategories,
    wallets,
    getWalletName,
    addExpense,
    updateExpense,
    deleteExpense,
    markRecurringPaid,
  } = useFincopStore();

  const todayStr = getTodayIsoDate();
  const currentMonthPrefix = todayStr.slice(0, 7);

  const [activeTab, setActiveTab] = useState<'TIDAK_RUTIN' | 'RUTIN'>('TIDAK_RUTIN');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [walletFilter, setWalletFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [periodFilter, setPeriodFilter] = useState<TransactionPeriodFilter>('ALL');
  const [customStartDate, setCustomStartDate] = useState(`${currentMonthPrefix}-01`);
  const [customEndDate, setCustomEndDate] = useState(todayStr);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRecord | null>(null);
  const [payTarget, setPayTarget] = useState<ExpenseRecord | null>(null);
  const [payWalletId, setPayWalletId] = useState<string>('');
  const [payDate, setPayDate] = useState<string>(todayStr);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());

  const activeWallets = useMemo(() => wallets.filter((w) => w.isActive), [wallets]);
  const defaultWalletId = activeWallets[0]?.id ?? wallets[0]?.id ?? '';

  const nonRecurringCategoryOptions = useMemo(() => {
    const fromDb = expenseCategories.filter((c) => !c.isRecurringType);
    if (fromDb.length > 0) {
      return fromDb.map((c) => ({ id: c.id, name: c.name }));
    }
    return FALLBACK_NON_RECURRING_CATEGORIES.map((name) => ({ id: '', name }));
  }, [expenseCategories]);

  const recurringCategoryOptions = useMemo(() => {
    const fromDb = expenseCategories.filter((c) => c.isRecurringType);
    if (fromDb.length > 0) {
      return fromDb.map((c) => ({ id: c.id, name: c.name }));
    }
    return FALLBACK_RECURRING_CATEGORIES.map((name) => ({ id: '', name }));
  }, [expenseCategories]);

  const form = useForm({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      kind: 'TIDAK_RUTIN' as 'TIDAK_RUTIN' | 'RUTIN',
      title: '',
      category: nonRecurringCategoryOptions[0]?.name ?? 'Makan',
      amount: 0,
      date: todayStr,
      dueDate: todayStr,
      period: 'BULANAN' as const,
      walletId: defaultWalletId,
      notes: '',
    },
  });

  const watchKind = form.watch('kind');

  const openCreateModal = () => {
    const today = getTodayIsoDate();
    setEditing(null);
    setIdempotencyKey(generateIdempotencyKey());
    form.reset({
      kind: activeTab,
      title: '',
      category:
        activeTab === 'RUTIN'
          ? recurringCategoryOptions[0]?.name ?? 'WiFi'
          : nonRecurringCategoryOptions[0]?.name ?? 'Makan',
      amount: 0,
      date: today,
      dueDate: today,
      period: 'BULANAN',
      walletId: defaultWalletId,
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (row: ExpenseRecord) => {
    setEditing(row);
    setIdempotencyKey(generateIdempotencyKey());
    form.reset({
      kind: row.kind,
      title: row.title,
      category: row.category,
      amount: row.amount,
      date: row.date,
      dueDate: row.dueDate ?? row.date,
      period: row.period ?? 'BULANAN',
      walletId: row.walletId,
      notes: row.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSubmit = form.handleSubmit(async (raw) => {
    if (submitting) return;
    const data = raw as ExpenseFormValues;
    const isRecurring = data.kind === 'RUTIN';
    const catPool = isRecurring ? recurringCategoryOptions : nonRecurringCategoryOptions;
    const matchedCat = catPool.find(
      (c) => c.name.toLowerCase() === data.category.toLowerCase()
    );

    const payload: Omit<ExpenseRecord, 'id'> = {
      title: data.title.trim(),
      kind: data.kind,
      category: data.category,
      categoryId: matchedCat?.id || undefined,
      amount: Number(data.amount),
      date: data.date,
      dueDate: isRecurring ? data.dueDate : undefined,
      period: isRecurring ? data.period : undefined,
      status: editing ? editing.status : isRecurring ? 'BELUM_DIBAYAR' : 'LUNAS',
      walletId: data.walletId,
      reminderDays: isRecurring ? [7, 3, 1] : undefined,
      notes: data.notes?.trim() || undefined,
    };

    setSubmitting(true);
    try {
      const ok = editing
        ? await updateExpense(editing.id, payload)
        : await addExpense({ ...payload, idempotencyKey });
      if (ok) {
        setModalOpen(false);
        setEditing(null);
      }
    } finally {
      setSubmitting(false);
    }
  });

  const handleConfirmDelete = async () => {
    if (!deleteTarget || submitting) return;
    setSubmitting(true);
    try {
      const ok = await deleteExpense(
        deleteTarget.id,
        `Dihapus oleh pengguna: ${deleteTarget.title}`
      );
      if (ok) {
        setDeleteTarget(null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmPayRecurring = async () => {
    if (!payTarget || submitting) return;
    setSubmitting(true);
    try {
      const ok = await markRecurringPaid(payTarget.id, payWalletId || defaultWalletId, {
        paidAt: payDate,
        idempotencyKey,
      });
      if (ok) {
        setPayTarget(null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const filteredRows = useMemo(() => {
    return expenses.filter((item) => {
      if (item.kind !== activeTab) return false;
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (walletFilter !== 'ALL' && item.walletId !== walletFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      const targetDate = activeTab === 'RUTIN' ? item.dueDate ?? item.date : item.date;
      if (
        !isDateInTransactionPeriod(
          targetDate,
          periodFilter,
          customStartDate,
          customEndDate,
          todayStr
        )
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (item.notes ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [
    expenses,
    activeTab,
    categoryFilter,
    walletFilter,
    statusFilter,
    periodFilter,
    customStartDate,
    customEndDate,
    todayStr,
    search,
  ]);

  const nonRecurringTotal = useMemo(
    () =>
      expenses
        .filter((e) => e.kind === 'TIDAK_RUTIN' && e.status === 'LUNAS')
        .reduce((s, e) => s + e.amount, 0),
    [expenses]
  );

  const unpaidRecurringTotal = useMemo(
    () =>
      expenses
        .filter((e) => e.kind === 'RUTIN' && e.status !== 'LUNAS')
        .reduce((s, e) => s + e.amount, 0),
    [expenses]
  );

  const overdueCount = useMemo(
    () => expenses.filter((e) => e.kind === 'RUTIN' && e.status === 'TERLAMBAT').length,
    [expenses]
  );

  const renderStatusBadge = (row: ExpenseRecord) => {
    if (row.status === 'LUNAS') return <StatusBadge tone="success">Lunas</StatusBadge>;
    if (row.status === 'TERLAMBAT') return <StatusBadge tone="danger">Terlambat</StatusBadge>;
    return <StatusBadge tone="warning">Mendekati / Belum Bayar</StatusBadge>;
  };

  const columns: DataTableColumn<ExpenseRecord>[] = [
    {
      key: 'date',
      header: activeTab === 'RUTIN' ? 'Jatuh Tempo' : 'Tanggal',
      sortable: true,
      sortValue: (r) => (activeTab === 'RUTIN' ? r.dueDate ?? r.date : r.date),
      render: (r) => (
        <span className="whitespace-nowrap text-[#787774] tabular-nums dark:text-[#9B9B9B]">
          {formatTanggalSingkat(activeTab === 'RUTIN' ? r.dueDate ?? r.date : r.date)}
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Nama Pengeluaran',
      sortable: true,
      sortValue: (r) => r.title,
      render: (r) => (
        <div>
          <p className="font-medium text-[#252525] dark:text-[#E6E6E6]">{r.title}</p>
          {r.linkedSavingsGoalName ? (
            <p className="text-[11px] text-[#E87932]">
              Pembelian Target Tabungan: {r.linkedSavingsGoalName}
            </p>
          ) : null}
          {r.notes ? (
            <p className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">{r.notes}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Kategori',
      sortable: true,
      sortValue: (r) => r.category,
      render: (r) => <StatusBadge tone="neutral">{r.category}</StatusBadge>,
    },
    ...(activeTab === 'RUTIN'
      ? [
          {
            key: 'period',
            header: 'Periode',
            render: (r: ExpenseRecord) => (
              <span className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                {r.period ?? 'BULANAN'}
              </span>
            ),
          },
        ]
      : []),
    {
      key: 'walletId',
      header: 'Dompet',
      render: (r) => <span>{getWalletName(r.walletId)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => renderStatusBadge(r),
    },
    {
      key: 'amount',
      header: 'Nominal',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.amount,
      render: (r) => (
        <span className="font-mono font-medium text-[#D44C47]">-{formatRupiah(r.amount)}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => {
        const isPaidRecurringLog = r.recordSource === 'RECURRING_PAYMENT';
        return (
          <div className="inline-flex items-center justify-end gap-1">
            {r.kind === 'RUTIN' && r.status !== 'LUNAS' ? (
              <Button
                variant="primary"
                size="sm"
                disabled={submitting}
                onClick={() => {
                  setPayTarget(r);
                  setPayWalletId(r.walletId || defaultWalletId);
                  setPayDate(getTodayIsoDate());
                  setIdempotencyKey(generateIdempotencyKey());
                }}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Tandai Sudah Dibayar
              </Button>
            ) : null}
            {!isPaidRecurringLog ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={submitting}
                onClick={() => openEditModal(r)}
                aria-label="Edit"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            ) : null}
            {!r.linkedSavingsGoalName ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={submitting}
                onClick={() => setDeleteTarget(r)}
                aria-label="Hapus"
                className="text-[#D44C47]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
        );
      },
    },
  ];

  const categoryChoices =
    activeTab === 'RUTIN' ? recurringCategoryOptions : nonRecurringCategoryOptions;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengeluaran & Tagihan Rutin"
        subtitle="Pisahkan pengeluaran harian tidak rutin dengan jadwal tagihan rutin beserta pengingat jatuh tempo langsung di MySQL."
        actions={
          <Button variant="primary" size="sm" onClick={openCreateModal}>
            <Plus className="h-3.5 w-3.5" />
            {activeTab === 'RUTIN' ? 'Tambah Tagihan Rutin' : 'Tambah Pengeluaran'}
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label="Pengeluaran Tidak Rutin"
          value={formatRupiah(nonRecurringTotal)}
          helperText="Langsung memotong saldo tersedia dompet di MySQL"
          icon={ArrowUpRight}
          tone="danger"
        />
        <StatCard
          label="Tagihan Rutin Belum Dibayar"
          value={formatRupiah(unpaidRecurringTotal)}
          helperText="Saldo tidak berkurang sebelum dikonfirmasi bayar"
          icon={CalendarClock}
          tone="warning"
        />
        <StatCard
          label="Tagihan Terlambat"
          value={`${overdueCount} Tagihan`}
          helperText="Membutuhkan konfirmasi pembayaran segera"
          icon={AlertCircle}
          tone={overdueCount > 0 ? 'danger' : 'success'}
        />
      </div>

      {/* Tab Pengeluaran Tidak Rutin / Rutin */}
      <div className="flex items-center gap-1 border-b border-[#E9E9E7] dark:border-[#343434]">
        <button
          type="button"
          onClick={() => {
            setActiveTab('TIDAK_RUTIN');
            setCategoryFilter('ALL');
            setStatusFilter('ALL');
          }}
          className={`border-b-2 px-3.5 py-2 text-[13px] font-medium transition-colors ${
            activeTab === 'TIDAK_RUTIN'
              ? 'border-[#E87932] text-[#E87932]'
              : 'border-transparent text-[#787774] hover:text-[#252525] dark:text-[#9B9B9B] dark:hover:text-[#E6E6E6]'
          }`}
        >
          Pengeluaran Tidak Rutin
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('RUTIN');
            setCategoryFilter('ALL');
            setStatusFilter('ALL');
          }}
          className={`border-b-2 px-3.5 py-2 text-[13px] font-medium transition-colors ${
            activeTab === 'RUTIN'
              ? 'border-[#E87932] text-[#E87932]'
              : 'border-transparent text-[#787774] hover:text-[#252525] dark:text-[#9B9B9B] dark:hover:text-[#E6E6E6]'
          }`}
        >
          Pengeluaran Rutin & Pengingat
        </button>
      </div>

      <DataTable
        rows={filteredRows}
        columns={columns}
        rowKey={(r) => r.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama pengeluaran, kategori, atau catatan..."
        filterControls={
          <div className="flex flex-wrap items-center gap-2">
            <FilterDropdown
              ariaLabel="Filter kategori"
              value={categoryFilter}
              onChange={setCategoryFilter}
              options={[
                { value: 'ALL', label: 'Semua Kategori' },
                ...categoryChoices.map((c) => ({ value: c.name, label: c.name })),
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
            {activeTab === 'RUTIN' ? (
              <FilterDropdown
                ariaLabel="Filter status tagihan"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'ALL', label: 'Semua Status' },
                  { value: 'TERLAMBAT', label: 'Terlambat' },
                  { value: 'BELUM_DIBAYAR', label: 'Belum Dibayar' },
                  { value: 'LUNAS', label: 'Lunas' },
                ]}
              />
            ) : null}
            <FilterDropdown
              ariaLabel="Filter periode pengeluaran"
              value={periodFilter}
              onChange={(val) => setPeriodFilter(val as TransactionPeriodFilter)}
              options={[
                { value: 'ALL', label: 'Semua Periode' },
                { value: 'MONTH', label: 'Bulan Ini' },
                { value: 'YEAR', label: 'Tahun Ini' },
                { value: 'CUSTOM', label: 'Rentang Tanggal' },
              ]}
            />
            {periodFilter === 'CUSTOM' ? (
              <DateRangePicker
                startDate={customStartDate}
                endDate={customEndDate}
                onStartDateChange={setCustomStartDate}
                onEndDateChange={setCustomEndDate}
              />
            ) : null}
          </div>
        }
        emptyMessage="Tidak ada data pengeluaran di database MySQL pada tab dan filter ini."
      />

      {/* Modal Tambah / Edit */}
      <FormModal
        open={modalOpen}
        title={
          editing
            ? 'Edit Pengeluaran'
            : watchKind === 'RUTIN'
              ? 'Tambah Jadwal Tagihan Rutin'
              : 'Tambah Pengeluaran Tidak Rutin'
        }
        subtitle={
          watchKind === 'RUTIN'
            ? 'Tagihan rutin disimpan di MySQL dan tidak memotong saldo sampai Anda menekan "Tandai Sudah Dibayar".'
            : 'Pengeluaran tidak rutin disimpan permanen ke MySQL dan langsung mengurangi saldo dompet terpilih.'
        }
        onClose={() => {
          if (!submitting) setModalOpen(false);
        }}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={submitting}
              onClick={() => setModalOpen(false)}
            >
              Batal
            </Button>
            <Button variant="primary" disabled={submitting} onClick={handleSubmit}>
              {submitting ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan'}
            </Button>
          </>
        }
      >
        <form className="space-y-3" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Jenis Pengeluaran"
              disabled={Boolean(editing)}
              options={[
                { value: 'TIDAK_RUTIN', label: 'Pengeluaran Tidak Rutin' },
                { value: 'RUTIN', label: 'Pengeluaran Rutin & Pengingat' },
              ]}
              {...form.register('kind')}
            />
            <Select
              label="Kategori"
              options={(watchKind === 'RUTIN'
                ? recurringCategoryOptions
                : nonRecurringCategoryOptions
              ).map((c) => ({ value: c.name, label: c.name }))}
              error={form.formState.errors.category?.message}
              {...form.register('category')}
            />
          </div>

          <Input
            label="Nama Pengeluaran / Tagihan"
            placeholder={
              watchKind === 'RUTIN' ? 'Contoh: Internet Fiber Biznet' : 'Contoh: Makan Siang'
            }
            error={form.formState.errors.title?.message}
            {...form.register('title')}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CurrencyInput
              label="Nominal"
              error={form.formState.errors.amount?.message}
              {...form.register('amount')}
            />
            <WalletSelector
              label={watchKind === 'RUTIN' ? 'Dompet Rencana Pembayaran' : 'Dompet Pembayaran'}
              includeInactive={Boolean(editing)}
              error={form.formState.errors.walletId?.message}
              {...form.register('walletId')}
            />
          </div>

          {watchKind === 'RUTIN' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Input
                label="Tanggal Catat"
                type="date"
                error={form.formState.errors.date?.message}
                {...form.register('date')}
              />
              <Input
                label="Tanggal Jatuh Tempo"
                type="date"
                error={form.formState.errors.dueDate?.message}
                {...form.register('dueDate')}
              />
              <Select
                label="Periode"
                options={[
                  { value: 'MINGGUAN', label: 'Mingguan' },
                  { value: 'BULANAN', label: 'Bulanan' },
                  { value: 'TAHUNAN', label: 'Tahunan' },
                ]}
                {...form.register('period')}
              />
            </div>
          ) : (
            <Input
              label="Tanggal Pengeluaran"
              type="date"
              error={form.formState.errors.date?.message}
              {...form.register('date')}
            />
          )}

          <Input label="Catatan" placeholder="Opsional" {...form.register('notes')} />
        </form>
      </FormModal>

      {/* Modal Konfirmasi Pembayaran Tagihan Rutin */}
      <Modal
        open={Boolean(payTarget)}
        title="Konfirmasi Pembayaran Tagihan"
        subtitle={payTarget ? `Tagihan: ${payTarget.title}` : undefined}
        size="sm"
        onClose={() => {
          if (!submitting) setPayTarget(null);
        }}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={submitting}
              onClick={() => setPayTarget(null)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              disabled={submitting}
              onClick={() => {
                void handleConfirmPayRecurring();
              }}
            >
              {submitting ? 'Memproses...' : 'Konfirmasi & Bayar'}
            </Button>
          </>
        }
      >
        {payTarget ? (
          <div className="space-y-3">
            <div className="rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] p-3 text-[13px] dark:border-[#343434] dark:bg-[#191919]">
              <p className="text-[#787774] dark:text-[#9B9B9B]">Nominal Tagihan</p>
              <p className="mt-0.5 font-mono text-[18px] font-semibold text-[#252525] dark:text-[#E6E6E6]">
                {formatRupiah(payTarget.amount)}
              </p>
            </div>
            <WalletSelector
              label="Pilih Dompet Pembayaran"
              value={payWalletId}
              onChange={(e) => setPayWalletId(e.target.value)}
            />
            <Input
              label="Tanggal Pembayaran"
              type="date"
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
            />
            <p className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">
              Setelah dibayar ke MySQL, riwayat pembayaran dicatat sebagai <strong>Lunas</strong>, saldo dompet berkurang, dan jadwal periode berikutnya dibuat otomatis.
            </p>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Batalkan & Hapus Pengeluaran?"
        message={
          deleteTarget
            ? deleteTarget.recordSource === 'RECURRING_SCHEDULE'
              ? `Jadwal tagihan rutin "${deleteTarget.title}" akan dihapus/dinonaktifkan dari MySQL tanpa mengubah histori pembayaran yang sudah terjadi.`
              : `Catatan "${deleteTarget.title}" senilai ${formatRupiah(deleteTarget.amount)} akan dibatalkan melalui transaksi pembalik (reversal) di MySQL dan saldo dompet ${getWalletName(deleteTarget.walletId)} dikembalikan.`
            : ''
        }
        confirmLabel={submitting ? 'Memproses...' : 'Ya, Hapus'}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
        onCancel={() => {
          if (!submitting) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
