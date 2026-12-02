import { zodResolver } from '@hookform/resolvers/zod';
import {
  Archive,
  CreditCard,
  Eye,
  HandCoins,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { DatabaseErrorBanner } from '../../components/common/DatabaseErrorBanner';
import { DeleteArchiveConfirmModal } from '../../components/common/DeleteArchiveConfirmModal';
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
import type {
  DebtAuditAction,
  DebtKind,
  DebtRecord,
  DebtStatus,
} from '../../types/finance';
import { formatRupiah } from '../../utils/currency';
import { formatTanggalSingkat, formatWaktuSingkat } from '../../utils/date';

const debtSchema = z.object({
  kind: z.enum(['UTANG', 'PIUTANG']),
  partyName: z.string().min(2, 'Nama pihak minimal 2 karakter'),
  initialAmount: z.coerce.number().positive('Nominal awal harus lebih dari 0'),
  loanDate: z.string().min(1, 'Tanggal pinjaman wajib diisi'),
  dueDate: z.string().min(1, 'Tanggal jatuh tempo wajib diisi'),
  notes: z.string().optional(),
});

const paymentSchema = z.object({
  date: z.string().min(1, 'Tanggal pembayaran wajib diisi'),
  amount: z.coerce.number().positive('Nominal pembayaran harus lebih dari 0'),
  walletId: z.string().min(1, 'Pilih dompet'),
  notes: z.string().optional(),
});

type DebtFormValues = z.infer<typeof debtSchema>;
type PaymentFormValues = z.infer<typeof paymentSchema>;

const DEBT_AUDIT_LABELS: Record<DebtAuditAction, string> = {
  UTANG_DIBUAT: 'Dicatat',
  CICILAN_DIBAYAR: 'Cicilan Dibayar',
  CICILAN_DIBATALKAN: 'Reversal Transaksi',
  DIARSIPKAN: 'Diarsipkan',
  DIHAPUS_PERMANEN: 'Dihapus Permanen',
  DIPULIHKAN: 'Dipulihkan',
};

export function DebtsPage() {
  const {
    debts,
    wallets,
    debtAuditLogs,
    cashLedger,
    financeLoading,
    financeError,
    refreshFinanceData,
    getWalletName,
    addDebt,
    addDebtPayment,
    cancelDebtPayment,
    getDebtDeletionImpact,
    deleteOrArchiveDebt,
    restoreDebt,
  } = useFincopStore();

  const [activeTab, setActiveTab] = useState<DebtKind | 'ARSIP'>('UTANG');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [detailDebtId, setDetailDebtId] = useState<string | null>(null);
  const [payDebt, setPayDebt] = useState<DebtRecord | null>(null);
  const [deleteDebtId, setDeleteDebtId] = useState<string | null>(null);
  const [restoringDebtId, setRestoringDebtId] = useState<string | null>(null);

  // State inline reversal tanpa window.prompt
  const [reversingPaymentId, setReversingPaymentId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalError, setReversalError] = useState('');
  const [reversalBusy, setReversalBusy] = useState(false);

  const defaultWalletId = wallets[0]?.id ?? '';

  const debtForm = useForm({
    resolver: zodResolver(debtSchema),
    defaultValues: {
      kind: 'UTANG' as DebtKind,
      partyName: '',
      initialAmount: 0,
      loanDate: '2026-11-18',
      dueDate: '2026-11-30',
      notes: '',
    },
  });

  const payForm = useForm({
    resolver: zodResolver(paymentSchema),
    defaultValues: {
      date: '2026-11-18',
      amount: 0,
      walletId: defaultWalletId,
      notes: '',
    },
  });

  const detailDebt = useMemo(
    () => debts.find((d) => d.id === detailDebtId) ?? null,
    [debts, detailDebtId]
  );

  const deleteTargetDebt = useMemo(
    () => debts.find((d) => d.id === deleteDebtId) ?? null,
    [debts, deleteDebtId]
  );

  const deleteImpact = useMemo(
    () => (deleteDebtId ? getDebtDeletionImpact(deleteDebtId) : null),
    [deleteDebtId, getDebtDeletionImpact]
  );

  const activeDebts = useMemo(() => debts.filter((d) => !d.isDeleted), [debts]);
  const archivedDebts = useMemo(() => debts.filter((d) => Boolean(d.isDeleted)), [debts]);

  const openAddModal = () => {
    debtForm.reset({
      kind: activeTab === 'PIUTANG' ? 'PIUTANG' : 'UTANG',
      partyName: '',
      initialAmount: 0,
      loanDate: '2026-11-18',
      dueDate: '2026-11-30',
      notes: '',
    });
    setAddModalOpen(true);
  };

  const openPaymentModal = (debt: DebtRecord) => {
    setPayDebt(debt);
    payForm.reset({
      date: '2026-11-18',
      amount: debt.remainingAmount,
      walletId: defaultWalletId,
      notes: '',
    });
  };

  const handleAddDebt = debtForm.handleSubmit(async (raw) => {
    const data = raw as DebtFormValues;
    const ok = await addDebt({
      kind: data.kind,
      partyName: data.partyName,
      initialAmount: Number(data.initialAmount),
      loanDate: data.loanDate,
      dueDate: data.dueDate,
      notes: data.notes,
    });
    if (ok) {
      setAddModalOpen(false);
    }
  });

  const handleAddPayment = payForm.handleSubmit(async (raw) => {
    if (!payDebt) return;
    const data = raw as PaymentFormValues;
    const ok = await addDebtPayment(payDebt.id, {
      date: data.date,
      amount: Number(data.amount),
      walletId: data.walletId,
      notes: data.notes,
    });
    if (ok) {
      setPayDebt(null);
    }
  });

  const filteredActiveRows = useMemo(() => {
    if (activeTab === 'ARSIP') return [];
    return activeDebts.filter((d) => {
      if (d.kind !== activeTab) return false;
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          d.partyName.toLowerCase().includes(q) ||
          (d.notes ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeDebts, activeTab, statusFilter, search]);

  const filteredArchivedRows = useMemo(() => {
    return archivedDebts.filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          d.partyName.toLowerCase().includes(q) ||
          (d.deleteReason ?? '').toLowerCase().includes(q) ||
          (d.notes ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [archivedDebts, statusFilter, search]);

  // Statistik KPI hanya menghitung data non-arsip
  const totalUtangAktif = useMemo(
    () =>
      activeDebts
        .filter((d) => d.kind === 'UTANG' && d.status !== 'LUNAS')
        .reduce((s, d) => s + d.remainingAmount, 0),
    [activeDebts]
  );

  const totalPiutangAktif = useMemo(
    () =>
      activeDebts
        .filter((d) => d.kind === 'PIUTANG' && d.status !== 'LUNAS')
        .reduce((s, d) => s + d.remainingAmount, 0),
    [activeDebts]
  );

  const overdueCount = useMemo(
    () => activeDebts.filter((d) => d.status === 'TERLAMBAT').length,
    [activeDebts]
  );

  const detailAuditLogs = useMemo(() => {
    if (!detailDebt) return [];
    return debtAuditLogs
      .filter((l) => l.debtId === detailDebt.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [debtAuditLogs, detailDebt]);

  const detailCashLedger = useMemo(() => {
    if (!detailDebt) return [];
    const paymentIds = new Set(detailDebt.payments.map((p) => p.id));
    return cashLedger
      .filter((cl) => cl.referenceType === 'DEBT_PAYMENT' && paymentIds.has(cl.referenceId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [cashLedger, detailDebt]);

  const renderStatus = (status: DebtStatus) => {
    if (status === 'LUNAS') return <StatusBadge tone="success">Lunas</StatusBadge>;
    if (status === 'SEBAGIAN') return <StatusBadge tone="accent">Sebagian</StatusBadge>;
    if (status === 'TERLAMBAT') return <StatusBadge tone="danger">Terlambat</StatusBadge>;
    return <StatusBadge tone="warning">Belum Lunas</StatusBadge>;
  };

  const activeColumns: DataTableColumn<DebtRecord>[] = [
    {
      key: 'partyName',
      header: 'Nama Pihak',
      sortable: true,
      sortValue: (d) => d.partyName,
      render: (d) => (
        <div>
          <p className="font-medium text-[#252525] dark:text-[#E6E6E6]">{d.partyName}</p>
          {d.notes ? (
            <p className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">{d.notes}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'loanDate',
      header: 'Tanggal Pinjam',
      sortable: true,
      sortValue: (d) => d.loanDate,
      render: (d) => (
        <span className="text-[#787774] tabular-nums dark:text-[#9B9B9B]">
          {formatTanggalSingkat(d.loanDate)}
        </span>
      ),
    },
    {
      key: 'dueDate',
      header: 'Jatuh Tempo',
      sortable: true,
      sortValue: (d) => d.dueDate,
      render: (d) => (
        <span className="text-[#787774] tabular-nums dark:text-[#9B9B9B]">
          {formatTanggalSingkat(d.dueDate)}
        </span>
      ),
    },
    {
      key: 'initialAmount',
      header: 'Nominal Awal',
      align: 'right',
      sortable: true,
      sortValue: (d) => d.initialAmount,
      render: (d) => <span className="font-mono">{formatRupiah(d.initialAmount)}</span>,
    },
    {
      key: 'remainingAmount',
      header: 'Sisa Pembayaran',
      align: 'right',
      sortable: true,
      sortValue: (d) => d.remainingAmount,
      render: (d) => (
        <span
          className={`font-mono font-semibold ${
            d.remainingAmount === 0
              ? 'text-[#448361]'
              : d.kind === 'UTANG'
                ? 'text-[#D44C47]'
                : 'text-[#E87932]'
          }`}
        >
          {formatRupiah(d.remainingAmount)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (d) => renderStatus(d.status),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (d) => (
        <div className="inline-flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              setReversingPaymentId(null);
              setDetailDebtId(d.id);
            }}
          >
            <Eye className="h-3.5 w-3.5" />
            Detail
          </Button>
          {d.status !== 'LUNAS' ? (
            <Button
              variant="primary"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                openPaymentModal(d);
              }}
            >
              <CreditCard className="h-3.5 w-3.5" />
              {d.kind === 'UTANG' ? 'Bayar Cicilan' : 'Terima Bayar'}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            className="text-[#D44C47] hover:text-[#D44C47]"
            title="Hapus atau arsipkan catatan"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteDebtId(d.id);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const archiveColumns: DataTableColumn<DebtRecord>[] = [
    {
      key: 'partyName',
      header: 'Nama Pihak',
      sortable: true,
      sortValue: (d) => d.partyName,
      render: (d) => (
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-medium text-[#252525] dark:text-[#E6E6E6]">{d.partyName}</p>
            <StatusBadge tone={d.kind === 'UTANG' ? 'danger' : 'accent'}>
              {d.kind === 'UTANG' ? 'Utang' : 'Piutang'}
            </StatusBadge>
          </div>
          <p className="mt-0.5 text-[12px] text-[#787774] dark:text-[#9B9B9B]">
            {d.payments.length} riwayat cicilan · Terbayar{' '}
            <span className="font-mono">{formatRupiah(d.paidAmount)}</span> dari{' '}
            <span className="font-mono">{formatRupiah(d.initialAmount)}</span>
          </p>
        </div>
      ),
    },
    {
      key: 'deleteReason',
      header: 'Alasan Penghapusan',
      render: (d) => (
        <span className="text-[13px] text-[#252525] dark:text-[#E6E6E6]">
          {d.deleteReason || '-'}
        </span>
      ),
    },
    {
      key: 'deletedAt',
      header: 'Tanggal Diarsipkan',
      sortable: true,
      sortValue: (d) => d.deletedAt ?? '',
      render: (d) => (
        <span className="whitespace-nowrap text-[12px] text-[#787774] tabular-nums dark:text-[#9B9B9B]">
          {d.deletedAt ? formatWaktuSingkat(d.deletedAt) : '-'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status Terakhir',
      render: (d) => renderStatus(d.status),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (d) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              setReversingPaymentId(null);
              setDetailDebtId(d.id);
            }}
          >
            <Eye className="h-3.5 w-3.5" />
            Detail
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={restoringDebtId === d.id}
            onClick={(e) => {
              e.stopPropagation();
              setRestoringDebtId(d.id);
              void restoreDebt(d.id).finally(() => setRestoringDebtId(null));
            }}
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#448361]" />
            {restoringDebtId === d.id ? 'Memulihkan...' : 'Pulihkan'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Utang & Piutang"
        subtitle="Pantau kewajiban utang dan tagihan piutang beserta cicilan bertahap, pembatalan reversal, dan pengarsipan aman."
        actions={
          <Button variant="primary" size="sm" onClick={openAddModal}>
            <Plus className="h-3.5 w-3.5" />
            Catat {activeTab === 'PIUTANG' ? 'Piutang' : 'Utang'}
          </Button>
        }
      />

      <DatabaseErrorBanner
        message={financeError}
        loading={financeLoading}
        onRetry={refreshFinanceData}
      />

      {financeLoading && debts.length === 0 ? (
        <div className="rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-4 py-3 text-[13px] text-[#787774] dark:border-[#343434] dark:bg-[#202020] dark:text-[#9B9B9B]">
          Memuat data utang & piutang dari database MySQL...
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label="Total Sisa Utang"
          value={formatRupiah(totalUtangAktif)}
          helperText="Kewajiban aktif yang harus dibayar"
          icon={HandCoins}
          tone="danger"
        />
        <StatCard
          label="Total Sisa Piutang"
          value={formatRupiah(totalPiutangAktif)}
          helperText="Tagihan aktif yang akan diterima"
          icon={HandCoins}
          tone="warning"
        />
        <StatCard
          label="Catatan Terlambat"
          value={`${overdueCount} Catatan`}
          helperText="Melewati tanggal jatuh tempo"
          icon={HandCoins}
          tone={overdueCount > 0 ? 'danger' : 'success'}
        />
      </div>

      <div className="flex items-center gap-1 border-b border-[#E9E9E7] dark:border-[#343434]">
        <button
          type="button"
          onClick={() => setActiveTab('UTANG')}
          className={`border-b-2 px-3.5 py-2 text-[13px] font-medium transition-colors ${
            activeTab === 'UTANG'
              ? 'border-[#E87932] text-[#E87932]'
              : 'border-transparent text-[#787774] hover:text-[#252525] dark:text-[#9B9B9B] dark:hover:text-[#E6E6E6]'
          }`}
        >
          Daftar Utang ({activeDebts.filter((d) => d.kind === 'UTANG').length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('PIUTANG')}
          className={`border-b-2 px-3.5 py-2 text-[13px] font-medium transition-colors ${
            activeTab === 'PIUTANG'
              ? 'border-[#E87932] text-[#E87932]'
              : 'border-transparent text-[#787774] hover:text-[#252525] dark:text-[#9B9B9B] dark:hover:text-[#E6E6E6]'
          }`}
        >
          Daftar Piutang ({activeDebts.filter((d) => d.kind === 'PIUTANG').length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ARSIP')}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-[13px] font-medium transition-colors ${
            activeTab === 'ARSIP'
              ? 'border-[#E87932] text-[#E87932]'
              : 'border-transparent text-[#787774] hover:text-[#252525] dark:text-[#9B9B9B] dark:hover:text-[#E6E6E6]'
          }`}
        >
          <Archive className="h-3.5 w-3.5" />
          Arsip ({archivedDebts.length})
        </button>
      </div>

      {activeTab === 'ARSIP' ? (
        <div className="space-y-4">
          <div className="rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-4 py-3 text-[12px] text-[#787774] dark:border-[#343434] dark:bg-[#202020] dark:text-[#9B9B9B]">
            Catatan utang/piutang yang memiliki riwayat cicilan atau status Lunas dengan histori transaksi diarsipkan di sini. Riwayat pembayaran dan buku kas (`cash_transactions`) tetap utuh dan tidak dihitung dalam total kewajiban aktif.
          </div>
          <DataTable
            rows={filteredArchivedRows}
            columns={archiveColumns}
            rowKey={(d) => d.id}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Cari pihak atau alasan pengarsipan..."
            filterControls={
              <FilterDropdown
                ariaLabel="Filter status arsip"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'ALL', label: 'Semua Status' },
                  { value: 'BELUM_LUNAS', label: 'Belum Lunas' },
                  { value: 'SEBAGIAN', label: 'Sebagian' },
                  { value: 'TERLAMBAT', label: 'Terlambat' },
                  { value: 'LUNAS', label: 'Lunas' },
                ]}
              />
            }
            emptyMessage="Belum ada data utang atau piutang di arsip."
          />
        </div>
      ) : (
        <DataTable
          rows={filteredActiveRows}
          columns={activeColumns}
          rowKey={(d) => d.id}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari nama pihak atau keterangan..."
          filterControls={
            <FilterDropdown
              ariaLabel="Filter status utang piutang"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'ALL', label: 'Semua Status' },
                { value: 'BELUM_LUNAS', label: 'Belum Lunas' },
                { value: 'SEBAGIAN', label: 'Sebagian' },
                { value: 'TERLAMBAT', label: 'Terlambat' },
                { value: 'LUNAS', label: 'Lunas' },
              ]}
            />
          }
          emptyMessage="Belum ada data pada tab ini."
        />
      )}

      {/* Modal Catat Utang/Piutang */}
      <FormModal
        open={addModalOpen}
        title="Catat Utang / Piutang Baru"
        subtitle="Disimpan secara permanen ke database MySQL"
        onClose={() => {
          if (!debtForm.formState.isSubmitting) setAddModalOpen(false);
        }}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={debtForm.formState.isSubmitting}
              onClick={() => setAddModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              disabled={debtForm.formState.isSubmitting}
              onClick={() => void handleAddDebt()}
            >
              {debtForm.formState.isSubmitting ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </>
        }
      >
        <form className="space-y-3" onSubmit={handleAddDebt}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Jenis"
              options={[
                { value: 'UTANG', label: 'Utang (Kewajiban Saya)' },
                { value: 'PIUTANG', label: 'Piutang (Tagihan ke Orang Lain)' },
              ]}
              {...debtForm.register('kind')}
            />
            <Input
              label="Nama Pihak"
              placeholder="Contoh: Rizky Pratama"
              error={debtForm.formState.errors.partyName?.message}
              {...debtForm.register('partyName')}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <CurrencyInput
              label="Nominal Awal"
              error={debtForm.formState.errors.initialAmount?.message}
              {...debtForm.register('initialAmount')}
            />
            <Input label="Tanggal Pinjaman" type="date" {...debtForm.register('loanDate')} />
            <Input label="Jatuh Tempo" type="date" {...debtForm.register('dueDate')} />
          </div>
          <Input label="Keterangan" placeholder="Opsional" {...debtForm.register('notes')} />
        </form>
      </FormModal>

      {/* Modal Detail, Riwayat Pembayaran, Reversal & Audit Log */}
      <Modal
        open={Boolean(detailDebt)}
        title={
          detailDebt
            ? `Detail ${detailDebt.kind === 'UTANG' ? 'Utang' : 'Piutang'}: ${detailDebt.partyName}`
            : ''
        }
        subtitle={detailDebt ? `Jatuh tempo ${formatTanggalSingkat(detailDebt.dueDate)}` : undefined}
        size="lg"
        onClose={() => {
          setDetailDebtId(null);
          setReversingPaymentId(null);
        }}
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {detailDebt && detailDebt.isDeleted ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={restoringDebtId === detailDebt.id}
                  onClick={() => {
                    setRestoringDebtId(detailDebt.id);
                    void restoreDebt(detailDebt.id).finally(() => setRestoringDebtId(null));
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {restoringDebtId === detailDebt.id ? 'Memulihkan...' : 'Pulihkan dari Arsip'}
                </Button>
              ) : detailDebt ? (
                <>
                  {detailDebt.status !== 'LUNAS' ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        const target = detailDebt;
                        setDetailDebtId(null);
                        openPaymentModal(target);
                      }}
                    >
                      {detailDebt.kind === 'UTANG' ? 'Bayar Cicilan / Lunasi' : 'Catat Penerimaan'}
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="sm"
                    className="border-[#D44C47]/40 text-[#D44C47] hover:bg-[#D44C47]/10"
                    onClick={() => setDeleteDebtId(detailDebt.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus / Arsipkan
                  </Button>
                </>
              ) : null}
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                setDetailDebtId(null);
                setReversingPaymentId(null);
              }}
            >
              Tutup
            </Button>
          </div>
        }
      >
        {detailDebt ? (
          <div className="space-y-4">
            {detailDebt.isDeleted ? (
              <div className="flex items-start gap-2.5 rounded-[2px] border border-[#CB912F]/40 bg-[#CB912F]/10 px-3.5 py-2.5 text-[12px]">
                <Archive className="mt-0.5 h-4 w-4 shrink-0 text-[#CB912F]" />
                <div>
                  <p className="font-semibold text-[#252525] dark:text-[#E6E6E6]">
                    Catatan Ini Sedang Diarsipkan
                  </p>
                  <p className="mt-0.5 text-[#787774] dark:text-[#9B9B9B]">
                    Diarsipkan pada {detailDebt.deletedAt ? formatWaktuSingkat(detailDebt.deletedAt) : '-'} · Alasan: {detailDebt.deleteReason || '-'}
                  </p>
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-3 rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] p-3 dark:border-[#343434] dark:bg-[#191919]">
              <div>
                <p className="text-[11px] text-[#787774] dark:text-[#9B9B9B]">Nominal Awal</p>
                <p className="font-mono text-[15px] font-semibold">
                  {formatRupiah(detailDebt.initialAmount)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#787774] dark:text-[#9B9B9B]">Sudah Dibayar (Valid)</p>
                <p className="font-mono text-[15px] font-semibold text-[#448361]">
                  {formatRupiah(detailDebt.paidAmount)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#787774] dark:text-[#9B9B9B]">Sisa Pembayaran</p>
                <p className="font-mono text-[15px] font-semibold text-[#E87932]">
                  {formatRupiah(detailDebt.remainingAmount)}
                </p>
              </div>
            </div>

            <div>
              <h4 className="mb-1 text-[13px] font-semibold text-[#252525] dark:text-[#E6E6E6]">
                Riwayat Pembayaran & Reversal
              </h4>
              <p className="mb-2 text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                Transaksi di buku kas tidak dihapus langsung. Pembatalan cicilan membuat transaksi pembalik (reversal).
              </p>
              <div className="overflow-x-auto border border-[#E9E9E7] dark:border-[#343434]">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E9E9E7] bg-[#F7F7F5] text-[12px] text-[#787774] dark:border-[#343434] dark:bg-[#191919] dark:text-[#9B9B9B]">
                      <th className="px-3 py-2 font-medium">Tanggal</th>
                      <th className="px-3 py-2 font-medium">Dompet</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Catatan</th>
                      <th className="px-3 py-2 text-right font-medium">Nominal</th>
                      <th className="px-3 py-2 text-right font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9E9E7] dark:divide-[#343434]">
                    {detailDebt.payments.map((p) => {
                      const isCancelled = p.status === 'DIBATALKAN';
                      return (
                        <tr key={p.id}>
                          <td className="px-3 py-2 tabular-nums">
                            {formatTanggalSingkat(p.date)}
                          </td>
                          <td className="px-3 py-2">{getWalletName(p.walletId)}</td>
                          <td className="px-3 py-2">
                            <StatusBadge tone={isCancelled ? 'danger' : 'success'}>
                              {isCancelled ? 'Dibatalkan (Reversal)' : 'Valid'}
                            </StatusBadge>
                          </td>
                          <td className="px-3 py-2 text-[#787774] dark:text-[#9B9B9B]">
                            <span>{p.notes || '-'}</span>
                            {p.cancelReason ? (
                              <span className="mt-0.5 block text-[11px] text-[#D44C47]">
                                Alasan reversal: {p.cancelReason}
                              </span>
                            ) : null}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono font-medium ${
                              isCancelled ? 'text-[#787774] line-through dark:text-[#9B9B9B]' : ''
                            }`}
                          >
                            {formatRupiah(p.amount)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {!isCancelled && !detailDebt.isDeleted ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-[#D44C47] hover:text-[#D44C47]"
                                onClick={() => {
                                  setReversingPaymentId(p.id);
                                  setReversalReason('');
                                  setReversalError('');
                                }}
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Batalkan
                              </Button>
                            ) : (
                              <span className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {detailDebt.payments.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-3 py-5 text-center text-[13px] text-[#787774] dark:text-[#9B9B9B]"
                        >
                          Belum ada riwayat cicilan / pembayaran.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>

              {/* Panel Reversal Inline */}
              {reversingPaymentId ? (
                <div className="mt-3 space-y-2.5 rounded-[2px] border border-[#D44C47]/40 bg-[#D44C47]/5 p-3">
                  <p className="text-[12px] font-semibold text-[#252525] dark:text-[#E6E6E6]">
                    Buat Transaksi Pembalik (Reversal) Cicilan
                  </p>
                  <Input
                    label="Alasan Pembatalan *"
                    placeholder="Contoh: Salah nominal cicilan atau batal transfer"
                    value={reversalReason}
                    onChange={(e) => {
                      setReversalReason(e.target.value);
                      if (reversalError && e.target.value.trim().length >= 3) {
                        setReversalError('');
                      }
                    }}
                    error={reversalError}
                  />
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={reversalBusy}
                      onClick={() => {
                        setReversingPaymentId(null);
                        setReversalError('');
                      }}
                    >
                      Batal
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={reversalBusy}
                      onClick={async () => {
                        const trimmed = reversalReason.trim();
                        if (trimmed.length < 3) {
                          setReversalError('Alasan pembatalan wajib diisi minimal 3 karakter.');
                          return;
                        }
                        setReversalBusy(true);
                        try {
                          const ok = await cancelDebtPayment(
                            detailDebt.id,
                            reversingPaymentId,
                            trimmed
                          );
                          if (ok) {
                            setReversingPaymentId(null);
                            setReversalReason('');
                          }
                        } finally {
                          setReversalBusy(false);
                        }
                      }}
                    >
                      {reversalBusy ? 'Memproses...' : 'Konfirmasi Reversal'}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Buku Kas Terkait */}
            {detailCashLedger.length > 0 ? (
              <div>
                <h4 className="mb-2 text-[13px] font-semibold text-[#252525] dark:text-[#E6E6E6]">
                  Jejak Buku Kas (cash_transactions)
                </h4>
                <div className="divide-y divide-[#E9E9E7] border border-[#E9E9E7] dark:divide-[#343434] dark:border-[#343434]">
                  {detailCashLedger.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-col justify-between gap-1 px-3 py-2 text-[12px] sm:flex-row sm:items-center"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone={entry.reversalOfId ? 'warning' : 'neutral'}>
                          {entry.reversalOfId ? `Reversal → ${entry.reversalOfId}` : entry.id}
                        </StatusBadge>
                        <span className="text-[#252525] dark:text-[#E6E6E6]">
                          {entry.description}
                        </span>
                      </div>
                      <span
                        className={`font-mono font-medium shrink-0 ${
                          entry.direction === 'INFLOW' ? 'text-[#448361]' : 'text-[#D44C47]'
                        }`}
                      >
                        {entry.direction === 'INFLOW' ? '+' : '-'}
                        {formatRupiah(entry.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Audit Log */}
            {detailAuditLogs.length > 0 ? (
              <div>
                <h4 className="mb-2 text-[13px] font-semibold text-[#252525] dark:text-[#E6E6E6]">
                  Audit Log Catatan
                </h4>
                <div className="divide-y divide-[#E9E9E7] border border-[#E9E9E7] dark:divide-[#343434] dark:border-[#343434]">
                  {detailAuditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col justify-between gap-1 px-3 py-2 text-[12px] sm:flex-row sm:items-center"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          tone={
                            log.action === 'CICILAN_DIBATALKAN' || log.action === 'DIHAPUS_PERMANEN'
                              ? 'danger'
                              : log.action === 'DIARSIPKAN'
                                ? 'warning'
                                : log.action === 'DIPULIHKAN' || log.action === 'CICILAN_DIBAYAR'
                                  ? 'success'
                                  : 'neutral'
                          }
                        >
                          {DEBT_AUDIT_LABELS[log.action]}
                        </StatusBadge>
                        <span className="text-[#252525] dark:text-[#E6E6E6]">{log.description}</span>
                      </div>
                      <span className="text-[11px] text-[#787774] tabular-nums shrink-0 dark:text-[#9B9B9B]">
                        {formatWaktuSingkat(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* Modal Bayar Cicilan / Pelunasan */}
      <FormModal
        open={Boolean(payDebt)}
        title={
          payDebt
            ? payDebt.kind === 'UTANG'
              ? `Bayar Cicilan Utang: ${payDebt.partyName}`
              : `Terima Pembayaran Piutang: ${payDebt.partyName}`
            : ''
        }
        subtitle={
          payDebt ? `Sisa saat ini: ${formatRupiah(payDebt.remainingAmount)}` : undefined
        }
        size="sm"
        onClose={() => {
          if (!payForm.formState.isSubmitting) setPayDebt(null);
        }}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={payForm.formState.isSubmitting}
              onClick={() => setPayDebt(null)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              disabled={payForm.formState.isSubmitting}
              onClick={() => void handleAddPayment()}
            >
              {payForm.formState.isSubmitting ? 'Menyimpan...' : 'Konfirmasi Pembayaran'}
            </Button>
          </>
        }
      >
        {payDebt ? (
          <form className="space-y-3" onSubmit={handleAddPayment}>
            <div className="flex items-center justify-between rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-3 py-2 text-[12px] dark:border-[#343434] dark:bg-[#191919]">
              <span className="text-[#787774] dark:text-[#9B9B9B]">Sisa tagihan</span>
              <button
                type="button"
                onClick={() => payForm.setValue('amount', payDebt.remainingAmount)}
                className="font-mono font-semibold text-[#E87932] hover:underline"
              >
                Isi Lunas ({formatRupiah(payDebt.remainingAmount)})
              </button>
            </div>
            <CurrencyInput
              label="Nominal Pembayaran"
              error={payForm.formState.errors.amount?.message}
              {...payForm.register('amount')}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <WalletSelector
                label={payDebt.kind === 'UTANG' ? 'Dompet Sumber' : 'Dompet Penerima'}
                {...payForm.register('walletId')}
              />
              <Input label="Tanggal" type="date" {...payForm.register('date')} />
            </div>
            <Input label="Catatan" placeholder="Contoh: Cicilan ke-2" {...payForm.register('notes')} />
          </form>
        ) : null}
      </FormModal>

      {/* Modal Konfirmasi Hapus / Arsipkan Utang & Piutang */}
      <DeleteArchiveConfirmModal
        open={Boolean(deleteTargetDebt && deleteImpact)}
        title={`Hapus ${deleteTargetDebt?.kind === 'UTANG' ? 'Utang' : 'Piutang'}?`}
        itemName={deleteTargetDebt?.partyName ?? ''}
        relatedAmountLabel="Nominal Awal"
        relatedAmountValue={formatRupiah(deleteTargetDebt?.initialAmount ?? 0)}
        secondaryAmountLabel="Sisa Pembayaran"
        secondaryAmountValue={formatRupiah(deleteTargetDebt?.remainingAmount ?? 0)}
        historyCountLabel="Riwayat Pembayaran"
        historyCount={deleteImpact?.paymentCount ?? 0}
        canPermanentDelete={Boolean(deleteImpact?.canPermanentDelete)}
        balanceImpactMessage={deleteImpact?.balanceImpactMessage ?? ''}
        archiveNoticeMessage="Catatan ini sudah memiliki riwayat pembayaran atau transaksi kas terkait sehingga tidak dapat dihapus permanen. Data akan diarsipkan (soft delete) agar seluruh histori cicilan dan entri buku kas (cash_transactions) tetap terjaga."
        onConfirm={async (reason) => {
          if (!deleteTargetDebt) return false;
          const isPermanent = Boolean(deleteImpact?.canPermanentDelete);
          const ok = await deleteOrArchiveDebt(deleteTargetDebt.id, reason);
          if (ok) {
            setDeleteDebtId(null);
            if (isPermanent && detailDebtId === deleteTargetDebt.id) {
              setDetailDebtId(null);
            }
          }
          return ok;
        }}
        onCancel={() => setDeleteDebtId(null)}
      />
    </div>
  );
}
