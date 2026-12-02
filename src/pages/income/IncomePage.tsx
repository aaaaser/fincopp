import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDownLeft, Calendar, Pencil, Plus, Trash2 } from 'lucide-react';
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
import { Select } from '../../components/ui/Select';
import { useFincopStore } from '../../hooks/useFincopStore';
import type { IncomeRecord } from '../../types/finance';
import { formatRupiah } from '../../utils/currency';
import {
  formatTanggalSingkat,
  getTodayIsoDate,
  isDateInTransactionPeriod,
  type TransactionPeriodFilter,
} from '../../utils/date';

const FALLBACK_INCOME_CATEGORY_NAMES = [
  'Gaji',
  'Pekerjaan sampingan',
  'Freelance',
  'Pendapatan live streaming',
  'Bonus',
  'Hadiah',
  'Lainnya',
];

const incomeSchema = z.object({
  date: z
    .string({ error: 'Tanggal transaksi wajib diisi' })
    .trim()
    .min(1, 'Tanggal wajib diisi'),
  title: z
    .string({ error: 'Nama pemasukan wajib diisi' })
    .trim()
    .min(2, 'Nama pemasukan minimal 2 karakter'),
  category: z
    .string({ error: 'Kategori wajib dipilih' })
    .trim()
    .min(1, 'Kategori wajib dipilih'),
  source: z
    .string({ error: 'Sumber pemasukan wajib diisi' })
    .trim()
    .min(2, 'Sumber pemasukan minimal 2 karakter'),
  amount: z.coerce
    .number({ error: 'Nominal wajib diisi' })
    .positive('Nominal harus lebih dari 0'),
  walletId: z
    .string({ error: 'Pilih dompet tujuan' })
    .trim()
    .min(1, 'Pilih dompet tujuan'),
  notes: z.string().optional(),
});

type IncomeFormValues = z.infer<typeof incomeSchema>;

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `inc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function IncomePage() {
  const {
    incomes,
    incomeCategories,
    wallets,
    getWalletName,
    addIncome,
    updateIncome,
    deleteIncome,
  } = useFincopStore();

  const todayStr = getTodayIsoDate();
  const currentMonthPrefix = todayStr.slice(0, 7);
  const currentYearPrefix = todayStr.slice(0, 4);
  const currentMonthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat('id-ID', {
        month: 'long',
        year: 'numeric',
      }).format(new Date()),
    []
  );

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [walletFilter, setWalletFilter] = useState('ALL');
  const [periodFilter, setPeriodFilter] = useState<TransactionPeriodFilter>('ALL');
  const [customStartDate, setCustomStartDate] = useState(`${currentMonthPrefix}-01`);
  const [customEndDate, setCustomEndDate] = useState(todayStr);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<IncomeRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<IncomeRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());

  const activeWallets = useMemo(() => wallets.filter((w) => w.isActive), [wallets]);
  const defaultWalletId = activeWallets[0]?.id ?? wallets[0]?.id ?? '';

  const categoryOptions = useMemo(() => {
    if (incomeCategories.length > 0) {
      return incomeCategories.map((c) => ({
        id: c.id,
        name: c.name,
      }));
    }
    return FALLBACK_INCOME_CATEGORY_NAMES.map((name) => ({
      id: '',
      name,
    }));
  }, [incomeCategories]);

  const defaultCategoryName =
    categoryOptions.find((c) => c.name.toLowerCase() === 'freelance')?.name ??
    categoryOptions[0]?.name ??
    'Gaji';

  const form = useForm({
    resolver: zodResolver(incomeSchema),
    defaultValues: {
      date: todayStr,
      title: '',
      category: defaultCategoryName,
      source: '',
      amount: 0,
      walletId: defaultWalletId,
      notes: '',
    },
  });

  const openCreateModal = () => {
    setEditing(null);
    setIdempotencyKey(generateIdempotencyKey());
    form.reset({
      date: getTodayIsoDate(),
      title: '',
      category: defaultCategoryName,
      source: '',
      amount: 0,
      walletId: defaultWalletId,
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (row: IncomeRecord) => {
    setEditing(row);
    setIdempotencyKey(generateIdempotencyKey());
    form.reset({
      date: row.date,
      title: row.title,
      category: row.category,
      source: row.source,
      amount: row.amount,
      walletId: row.walletId,
      notes: row.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSubmit = form.handleSubmit(async (raw) => {
    if (submitting) return;
    const data = raw as IncomeFormValues;
    const matchedCat = incomeCategories.find(
      (c) => c.name.toLowerCase() === data.category.toLowerCase()
    );
    const payload: Omit<IncomeRecord, 'id'> = {
      date: data.date,
      title: data.title.trim(),
      category: data.category,
      categoryId: matchedCat?.id || undefined,
      source: data.source.trim(),
      amount: Number(data.amount),
      walletId: data.walletId,
      notes: editing ? data.notes?.trim() ?? '' : data.notes?.trim() || undefined,
    };

    setSubmitting(true);
    try {
      const ok = editing
        ? await updateIncome(editing.id, payload)
        : await addIncome({ ...payload, idempotencyKey });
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
      const ok = await deleteIncome(deleteTarget.id, `Dihapus oleh pengguna: ${deleteTarget.title}`);
      if (ok) {
        setDeleteTarget(null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const filteredRows = useMemo(() => {
    return incomes.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (walletFilter !== 'ALL' && item.walletId !== walletFilter) return false;
      if (!isDateInTransactionPeriod(item.date, periodFilter, customStartDate, customEndDate, todayStr)) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.source.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (item.notes ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [
    incomes,
    categoryFilter,
    walletFilter,
    periodFilter,
    customStartDate,
    customEndDate,
    todayStr,
    search,
  ]);

  const monthlyTotal = useMemo(
    () =>
      incomes
        .filter((i) => i.date.startsWith(currentMonthPrefix))
        .reduce((sum, i) => sum + i.amount, 0),
    [incomes, currentMonthPrefix]
  );

  const annualTotal = useMemo(
    () =>
      incomes
        .filter((i) => i.date.startsWith(currentYearPrefix))
        .reduce((sum, i) => sum + i.amount, 0),
    [incomes, currentYearPrefix]
  );

  const filteredTotal = useMemo(
    () => filteredRows.reduce((sum, i) => sum + i.amount, 0),
    [filteredRows]
  );

  const columns: DataTableColumn<IncomeRecord>[] = [
    {
      key: 'date',
      header: 'Tanggal',
      sortable: true,
      sortValue: (r) => r.date,
      render: (r) => (
        <span className="whitespace-nowrap text-[#787774] tabular-nums dark:text-[#9B9B9B]">
          {formatTanggalSingkat(r.date)}
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Nama Pemasukan',
      sortable: true,
      sortValue: (r) => r.title,
      render: (r) => (
        <div>
          <p className="font-medium text-[#252525] dark:text-[#E6E6E6]">{r.title}</p>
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
      render: (r) => <StatusBadge tone="success">{r.category}</StatusBadge>,
    },
    {
      key: 'source',
      header: 'Sumber',
      sortable: true,
      sortValue: (r) => r.source,
      render: (r) => <span>{r.source}</span>,
    },
    {
      key: 'walletId',
      header: 'Dompet Tujuan',
      render: (r) => <StatusBadge tone="neutral">{getWalletName(r.walletId)}</StatusBadge>,
    },
    {
      key: 'amount',
      header: 'Nominal',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.amount,
      render: (r) => (
        <span className="font-mono font-medium text-[#448361]">+{formatRupiah(r.amount)}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => openEditModal(r)}
            aria-label="Edit"
            disabled={submitting}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDeleteTarget(r)}
            aria-label="Hapus"
            className="text-[#D44C47]"
            disabled={submitting}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pemasukan"
        subtitle="Catat gaji, freelance, pekerjaan sampingan, bonus, dan pemasukan lain langsung ke MySQL dan dompet tujuan."
        actions={
          <Button variant="primary" size="sm" onClick={openCreateModal}>
            <Plus className="h-3.5 w-3.5" />
            Tambah Pemasukan
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label="Total Pemasukan Bulan Ini"
          value={formatRupiah(monthlyTotal)}
          helperText={currentMonthLabel}
          icon={ArrowDownLeft}
          tone="success"
        />
        <StatCard
          label="Rekap Pemasukan Tahunan"
          value={formatRupiah(annualTotal)}
          helperText={`Sepanjang tahun ${currentYearPrefix}`}
          icon={Calendar}
          tone="default"
        />
        <StatCard
          label="Total Sesuai Filter"
          value={formatRupiah(filteredTotal)}
          helperText={`${filteredRows.length} transaksi ditampilkan`}
          icon={ArrowDownLeft}
          tone="success"
        />
      </div>

      <DataTable
        rows={filteredRows}
        columns={columns}
        rowKey={(r) => r.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama, sumber, kategori, atau catatan..."
        filterControls={
          <div className="flex flex-wrap items-center gap-2">
            <FilterDropdown
              ariaLabel="Filter kategori pemasukan"
              value={categoryFilter}
              onChange={setCategoryFilter}
              options={[
                { value: 'ALL', label: 'Semua Kategori' },
                ...categoryOptions.map((c) => ({ value: c.name, label: c.name })),
              ]}
            />
            <FilterDropdown
              ariaLabel="Filter dompet tujuan"
              value={walletFilter}
              onChange={setWalletFilter}
              options={[
                { value: 'ALL', label: 'Semua Dompet' },
                ...wallets.map((w) => ({ value: w.id, label: w.name })),
              ]}
            />
            <FilterDropdown
              ariaLabel="Filter periode pemasukan"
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
        emptyMessage="Belum ada data pemasukan di database MySQL yang sesuai filter."
      />

      <FormModal
        open={modalOpen}
        title={editing ? 'Edit Pemasukan' : 'Tambah Pemasukan Baru'}
        subtitle="Disimpan permanen ke MySQL dan saldo dompet tujuan disesuaikan otomatis melalui buku kas."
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
              {submitting
                ? 'Menyimpan...'
                : editing
                  ? 'Simpan Perubahan'
                  : 'Simpan Pemasukan'}
            </Button>
          </>
        }
      >
        <form className="space-y-3" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Tanggal"
              type="date"
              error={form.formState.errors.date?.message}
              {...form.register('date')}
            />
            <Select
              label="Kategori"
              options={categoryOptions.map((c) => ({ value: c.name, label: c.name }))}
              error={form.formState.errors.category?.message}
              {...form.register('category')}
            />
          </div>
          <Input
            label="Nama Pemasukan"
            placeholder="Contoh: Proyek Website Company Profile"
            error={form.formState.errors.title?.message}
            {...form.register('title')}
          />
          <Input
            label="Sumber Pemasukan"
            placeholder="Contoh: PT Maju Bersama"
            error={form.formState.errors.source?.message}
            {...form.register('source')}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CurrencyInput
              label="Nominal"
              error={form.formState.errors.amount?.message}
              {...form.register('amount')}
            />
            <WalletSelector
              label="Dompet Tujuan"
              includeInactive={Boolean(editing)}
              error={form.formState.errors.walletId?.message}
              {...form.register('walletId')}
            />
          </div>
          <Input label="Catatan" placeholder="Opsional" {...form.register('notes')} />
        </form>
      </FormModal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Batalkan & Hapus Pemasukan?"
        message={
          deleteTarget
            ? `Catatan "${deleteTarget.title}" senilai ${formatRupiah(deleteTarget.amount)} akan dibatalkan melalui entri pembalik (reversal) di MySQL dan saldo dompet ${getWalletName(deleteTarget.walletId)} dikoreksi otomatis.`
            : ''
        }
        confirmLabel={submitting ? 'Memproses...' : 'Ya, Batalkan Pemasukan'}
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
