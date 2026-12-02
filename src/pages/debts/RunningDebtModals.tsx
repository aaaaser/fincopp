import { zodResolver } from '@hookform/resolvers/zod';
import {
  Archive,
  CreditCard,
  Pencil,
  Plus,
  RotateCcw,
  Store,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { DateRangePicker } from '../../components/common/DateRangePicker';
import { StatusBadge } from '../../components/common/StatusBadge';
import { CurrencyInput } from '../../components/forms/CurrencyInput';
import { FormModal } from '../../components/forms/FormModal';
import { WalletSelector } from '../../components/forms/WalletSelector';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';
import type {
  CashLedgerEntry,
  RunningDebtAccount,
  RunningDebtAuditAction,
  RunningDebtAuditLog,
  Wallet,
} from '../../types/finance';
import { formatRupiah } from '../../utils/currency';
import { formatTanggalSingkat, formatWaktuSingkat } from '../../utils/date';

const accountFormSchema = z.object({
  storeName: z.string().trim().min(2, 'Nama warung minimal 2 karakter'),
  ownerName: z.string().optional(),
  phoneNumber: z.string().optional(),
  address: z.string().optional(),
  initialBalance: z.coerce
    .number()
    .min(0, 'Saldo awal tidak boleh negatif'),
  startDate: z.string().min(1, 'Tanggal mulai wajib diisi'),
  dueDate: z.string().optional(),
  notes: z.string().optional(),
});

const chargeFormSchema = z.object({
  accountId: z.string().min(1, 'Pilih akun warung'),
  transactionDate: z.string().min(1, 'Tanggal wajib diisi'),
  description: z.string().trim().min(2, 'Keterangan belanja wajib diisi minimal 2 karakter'),
  amount: z.coerce.number().positive('Nominal harus lebih dari 0'),
  notes: z.string().optional(),
});

const paymentFormSchema = z.object({
  accountId: z.string().min(1, 'Pilih akun warung'),
  transactionDate: z.string().min(1, 'Tanggal pembayaran wajib diisi'),
  amount: z.coerce.number().positive('Nominal pembayaran harus lebih dari 0'),
  walletId: z.string().min(1, 'Pilih dompet pembayaran'),
  notes: z.string().optional(),
});

type AccountFormValues = z.infer<typeof accountFormSchema>;
type ChargeFormValues = z.infer<typeof chargeFormSchema>;
type PaymentFormValues = z.infer<typeof paymentFormSchema>;

const RUNNING_AUDIT_LABELS: Record<RunningDebtAuditAction, string> = {
  AKUN_DIBUAT: 'Akun Dibuat',
  AKUN_DIUBAH: 'Profil Diubah',
  UTANG_DITAMBAH: 'Tambah Utang',
  PEMBAYARAN_DITAMBAH: 'Bayar Utang',
  TRANSAKSI_DIBATALKAN: 'Reversal Transaksi',
  AKUN_DIARSIPKAN: 'Diarsipkan',
  AKUN_DIHAPUS_PERMANEN: 'Dihapus Permanen',
  AKUN_DIPULIHKAN: 'Dipulihkan',
};

function generateClientIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

// ============================================================================
// 1. MODAL TAMBAH / EDIT AKUN WARUNG
// ============================================================================

interface RunningDebtAccountModalProps {
  open: boolean;
  editingAccount: RunningDebtAccount | null;
  onClose: () => void;
  onCreate: (payload: {
    storeName: string;
    ownerName?: string;
    phoneNumber?: string;
    address?: string;
    initialBalance: number;
    startDate: string;
    dueDate?: string;
    notes?: string;
  }) => Promise<boolean>;
  onUpdate: (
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
}

export function RunningDebtAccountModal({
  open,
  editingAccount,
  onClose,
  onCreate,
  onUpdate,
}: RunningDebtAccountModalProps) {
  const form = useForm({
    resolver: zodResolver(accountFormSchema),
    defaultValues: {
      storeName: '',
      ownerName: '',
      phoneNumber: '',
      address: '',
      initialBalance: 0,
      startDate: getTodayIsoDate(),
      dueDate: '',
      notes: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    if (editingAccount) {
      form.reset({
        storeName: editingAccount.storeName,
        ownerName: editingAccount.ownerName ?? '',
        phoneNumber: editingAccount.phoneNumber ?? '',
        address: editingAccount.address ?? '',
        initialBalance: editingAccount.initialBalance,
        startDate: editingAccount.startDate,
        dueDate: editingAccount.dueDate ?? '',
        notes: editingAccount.notes ?? '',
      });
    } else {
      form.reset({
        storeName: '',
        ownerName: '',
        phoneNumber: '',
        address: '',
        initialBalance: 0,
        startDate: getTodayIsoDate(),
        dueDate: '',
        notes: '',
      });
    }
  }, [open, editingAccount, form]);

  const handleSubmit = form.handleSubmit(async (raw) => {
    const data = raw as AccountFormValues;
    const ok = editingAccount
      ? await onUpdate(editingAccount.id, {
          storeName: data.storeName,
          ownerName: data.ownerName,
          phoneNumber: data.phoneNumber,
          address: data.address,
          initialBalance: Number(data.initialBalance),
          startDate: data.startDate,
          dueDate: data.dueDate ? data.dueDate : null,
          notes: data.notes,
        })
      : await onCreate({
          storeName: data.storeName,
          ownerName: data.ownerName,
          phoneNumber: data.phoneNumber,
          address: data.address,
          initialBalance: Number(data.initialBalance),
          startDate: data.startDate,
          dueDate: data.dueDate || undefined,
          notes: data.notes,
        });

    if (ok) {
      onClose();
    }
  });

  return (
    <FormModal
      open={open}
      title={editingAccount ? `Edit Akun Warung: ${editingAccount.storeName}` : 'Tambah Akun Warung'}
      subtitle="Satu akun tetap per warung untuk mencatat utang belanja harian dengan saldo berjalan"
      onClose={() => {
        if (!form.formState.isSubmitting) onClose();
      }}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={form.formState.isSubmitting}
            onClick={onClose}
          >
            Batal
          </Button>
          <Button
            variant="primary"
            disabled={form.formState.isSubmitting}
            onClick={() => void handleSubmit()}
          >
            {form.formState.isSubmitting
              ? 'Menyimpan...'
              : editingAccount
                ? 'Simpan Perubahan'
                : 'Buat Akun Warung'}
          </Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Nama Warung *"
            placeholder="Contoh: Warung Bu Siti"
            error={form.formState.errors.storeName?.message}
            {...form.register('storeName')}
          />
          <Input
            label="Nama Pemilik (Opsional)"
            placeholder="Contoh: Ibu Siti Aminah"
            {...form.register('ownerName')}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Nomor Telepon (Opsional)"
            placeholder="Contoh: 08123456789"
            {...form.register('phoneNumber')}
          />
          <CurrencyInput
            label="Saldo Awal"
            error={form.formState.errors.initialBalance?.message}
            {...form.register('initialBalance')}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Tanggal Mulai *"
            type="date"
            error={form.formState.errors.startDate?.message}
            {...form.register('startDate')}
          />
          <Input
            label="Jatuh Tempo (Opsional)"
            type="date"
            {...form.register('dueDate')}
          />
        </div>
        <Input
          label="Alamat (Opsional)"
          placeholder="Contoh: Jl. Melati No. 12"
          {...form.register('address')}
        />
        <Input
          label="Catatan (Opsional)"
          placeholder="Contoh: Bayar tiap gajian tanggal 1"
          {...form.register('notes')}
        />
      </form>
    </FormModal>
  );
}

// ============================================================================
// 2. MODAL TAMBAH UTANG (CHARGE)
// ============================================================================

interface RunningDebtChargeModalProps {
  open: boolean;
  accounts: RunningDebtAccount[];
  defaultAccountId: string;
  onClose: () => void;
  onSubmitCharge: (
    accountId: string,
    payload: {
      transactionDate: string;
      description: string;
      amount: number;
      notes?: string;
      idempotencyKey?: string;
    }
  ) => Promise<boolean>;
}

export function RunningDebtChargeModal({
  open,
  accounts,
  defaultAccountId,
  onClose,
  onSubmitCharge,
}: RunningDebtChargeModalProps) {
  const idempotencyRef = useRef<string>(generateClientIdempotencyKey('chg'));
  const form = useForm({
    resolver: zodResolver(chargeFormSchema),
    defaultValues: {
      accountId: defaultAccountId,
      transactionDate: getTodayIsoDate(),
      description: '',
      amount: 0,
      notes: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    idempotencyRef.current = generateClientIdempotencyKey('chg');
    form.reset({
      accountId: defaultAccountId || accounts[0]?.id || '',
      transactionDate: getTodayIsoDate(),
      description: '',
      amount: 0,
      notes: '',
    });
  }, [open, defaultAccountId, accounts, form]);

  const selectedAccountId = form.watch('accountId');
  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);

  const handleSubmit = form.handleSubmit(async (raw) => {
    const data = raw as ChargeFormValues;
    const ok = await onSubmitCharge(data.accountId, {
      transactionDate: data.transactionDate,
      description: data.description,
      amount: Number(data.amount),
      notes: data.notes,
      idempotencyKey: idempotencyRef.current,
    });
    if (ok) {
      onClose();
    } else {
      idempotencyRef.current = generateClientIdempotencyKey('chg');
    }
  });

  return (
    <FormModal
      open={open}
      title="Tambah Utang Warung"
      subtitle="Mencatat belanja baru ke saldo berjalan warung tanpa mengurangi saldo dompet"
      size="sm"
      onClose={() => {
        if (!form.formState.isSubmitting) onClose();
      }}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={form.formState.isSubmitting}
            onClick={onClose}
          >
            Batal
          </Button>
          <Button
            variant="primary"
            disabled={form.formState.isSubmitting || accounts.length === 0}
            onClick={() => void handleSubmit()}
          >
            {form.formState.isSubmitting ? 'Menyimpan...' : 'Tambah Utang'}
          </Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={handleSubmit}>
        <Select
          label="Pilih Akun Warung *"
          error={form.formState.errors.accountId?.message}
          options={accounts.map((acc) => ({
            value: acc.id,
            label: `${acc.storeName} (Saldo: ${formatRupiah(acc.currentBalance)})`,
          }))}
          {...form.register('accountId')}
        />
        {selectedAccount ? (
          <div className="flex items-center justify-between rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-3 py-2 text-[12px] dark:border-[#343434] dark:bg-[#191919]">
            <span className="text-[#787774] dark:text-[#9B9B9B]">Saldo utang saat ini</span>
            <span className="font-mono font-semibold text-[#D44C47]">
              {formatRupiah(selectedAccount.currentBalance)}
            </span>
          </div>
        ) : null}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Tanggal *"
            type="date"
            error={form.formState.errors.transactionDate?.message}
            {...form.register('transactionDate')}
          />
          <CurrencyInput
            label="Nominal Belanja *"
            error={form.formState.errors.amount?.message}
            {...form.register('amount')}
          />
        </div>
        <Input
          label="Keterangan Belanja *"
          placeholder="Contoh: Beras 5kg + Minyak goreng"
          error={form.formState.errors.description?.message}
          {...form.register('description')}
        />
        <Input
          label="Catatan (Opsional)"
          placeholder="Catatan tambahan"
          {...form.register('notes')}
        />
        <p className="rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-3 py-2 text-[11px] text-[#787774] dark:border-[#343434] dark:bg-[#191919] dark:text-[#9B9B9B]">
          Transaksi ini hanya menambah saldo utang warung dan tidak mengubah saldo dompet maupun pemasukan.
        </p>
      </form>
    </FormModal>
  );
}

// ============================================================================
// 3. MODAL BAYAR UTANG WARUNG (PAYMENT)
// ============================================================================

interface RunningDebtPaymentModalProps {
  open: boolean;
  accounts: RunningDebtAccount[];
  wallets: Wallet[];
  getWalletAvailableBalance: (walletId: string) => number;
  defaultAccountId: string;
  onClose: () => void;
  onSubmitPayment: (
    accountId: string,
    payload: {
      transactionDate: string;
      amount: number;
      walletId: string;
      notes?: string;
      idempotencyKey?: string;
    }
  ) => Promise<boolean>;
}

export function RunningDebtPaymentModal({
  open,
  accounts,
  wallets,
  getWalletAvailableBalance,
  defaultAccountId,
  onClose,
  onSubmitPayment,
}: RunningDebtPaymentModalProps) {
  const idempotencyRef = useRef<string>(generateClientIdempotencyKey('pay'));
  const payableAccounts = useMemo(
    () => accounts.filter((a) => !a.isDeleted && a.currentBalance > 0),
    [accounts]
  );
  const activeWalletId = wallets.find((w) => w.isActive)?.id ?? wallets[0]?.id ?? '';

  const form = useForm({
    resolver: zodResolver(paymentFormSchema),
    defaultValues: {
      accountId: defaultAccountId,
      transactionDate: getTodayIsoDate(),
      amount: 0,
      walletId: activeWalletId,
      notes: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    idempotencyRef.current = generateClientIdempotencyKey('pay');
    const chosenAcc =
      payableAccounts.find((a) => a.id === defaultAccountId) ?? payableAccounts[0];
    form.reset({
      accountId: chosenAcc?.id ?? '',
      transactionDate: getTodayIsoDate(),
      amount: chosenAcc?.currentBalance ?? 0,
      walletId: activeWalletId,
      notes: '',
    });
  }, [open, defaultAccountId, payableAccounts, activeWalletId, form]);

  const selectedAccountId = form.watch('accountId');
  const selectedWalletId = form.watch('walletId');
  const selectedAccount = payableAccounts.find((a) => a.id === selectedAccountId);
  const walletAvailable = selectedWalletId ? getWalletAvailableBalance(selectedWalletId) : 0;

  const handleSubmit = form.handleSubmit(async (raw) => {
    const data = raw as PaymentFormValues;
    const acc = payableAccounts.find((a) => a.id === data.accountId);
    const numAmount = Number(data.amount);

    if (!acc) {
      form.setError('accountId', { message: 'Pilih akun warung yang masih memiliki sisa utang.' });
      return;
    }
    if (numAmount > acc.currentBalance) {
      form.setError('amount', {
        message: `Nominal melebihi sisa utang (${formatRupiah(acc.currentBalance)}).`,
      });
      return;
    }
    const available = getWalletAvailableBalance(data.walletId);
    if (numAmount > available) {
      form.setError('amount', {
        message: `Saldo tersedia dompet (${formatRupiah(available)}) tidak mencukupi.`,
      });
      return;
    }

    const ok = await onSubmitPayment(data.accountId, {
      transactionDate: data.transactionDate,
      amount: numAmount,
      walletId: data.walletId,
      notes: data.notes,
      idempotencyKey: idempotencyRef.current,
    });
    if (ok) {
      onClose();
    } else {
      idempotencyRef.current = generateClientIdempotencyKey('pay');
    }
  });

  return (
    <FormModal
      open={open}
      title="Bayar Utang Warung"
      subtitle="Pembayaran sebagian atau pelunasan yang memotong saldo dompet di buku kas"
      size="sm"
      onClose={() => {
        if (!form.formState.isSubmitting) onClose();
      }}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={form.formState.isSubmitting}
            onClick={onClose}
          >
            Batal
          </Button>
          <Button
            variant="primary"
            disabled={form.formState.isSubmitting || payableAccounts.length === 0}
            onClick={() => void handleSubmit()}
          >
            {form.formState.isSubmitting ? 'Memproses...' : 'Konfirmasi Pembayaran'}
          </Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={handleSubmit}>
        <Select
          label="Pilih Akun Warung *"
          error={form.formState.errors.accountId?.message}
          options={payableAccounts.map((acc) => ({
            value: acc.id,
            label: `${acc.storeName} (Sisa: ${formatRupiah(acc.currentBalance)})`,
          }))}
          {...form.register('accountId')}
        />
        {selectedAccount ? (
          <div className="flex items-center justify-between rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-3 py-2 text-[12px] dark:border-[#343434] dark:bg-[#191919]">
            <span className="text-[#787774] dark:text-[#9B9B9B]">Sisa utang berjalan</span>
            <button
              type="button"
              onClick={() => form.setValue('amount', selectedAccount.currentBalance)}
              className="font-mono font-semibold text-[#E87932] hover:underline"
            >
              Isi Lunas ({formatRupiah(selectedAccount.currentBalance)})
            </button>
          </div>
        ) : null}
        <CurrencyInput
          label="Nominal Pembayaran *"
          error={form.formState.errors.amount?.message}
          {...form.register('amount')}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <WalletSelector
            label="Dompet Pembayaran *"
            error={form.formState.errors.walletId?.message}
            {...form.register('walletId')}
          />
          <Input
            label="Tanggal Pembayaran *"
            type="date"
            error={form.formState.errors.transactionDate?.message}
            {...form.register('transactionDate')}
          />
        </div>
        {selectedWalletId ? (
          <p className="text-[11px] text-[#787774] dark:text-[#9B9B9B]">
            Saldo tersedia dompet terpilih:{' '}
            <span className="font-mono font-semibold text-[#252525] dark:text-[#E6E6E6]">
              {formatRupiah(walletAvailable)}
            </span>
          </p>
        ) : null}
        <Input
          label="Catatan (Opsional)"
          placeholder="Contoh: Cicilan atau pelunasan awal bulan"
          {...form.register('notes')}
        />
      </form>
    </FormModal>
  );
}

// ============================================================================
// 4. MODAL DETAIL & RIWAYAT TRANSAKSI AKUN WARUNG
// ============================================================================

interface RunningDebtDetailModalProps {
  account: RunningDebtAccount | null;
  auditLogs: RunningDebtAuditLog[];
  cashLedger: CashLedgerEntry[];
  getWalletName: (walletId: string) => string;
  restoring: boolean;
  onClose: () => void;
  onOpenAddCharge: (accountId: string) => void;
  onOpenPayment: (accountId: string) => void;
  onOpenEdit: (account: RunningDebtAccount) => void;
  onOpenArchive: (accountId: string) => void;
  onRestore: (accountId: string) => Promise<boolean>;
  onReverseEntry: (entryId: string, reason: string) => Promise<boolean>;
}

export function RunningDebtDetailModal({
  account,
  auditLogs,
  cashLedger,
  getWalletName,
  restoring,
  onClose,
  onOpenAddCharge,
  onOpenPayment,
  onOpenEdit,
  onOpenArchive,
  onRestore,
  onReverseEntry,
}: RunningDebtDetailModalProps) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reversingEntryId, setReversingEntryId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalError, setReversalError] = useState('');
  const [reversalBusy, setReversalBusy] = useState(false);

  useEffect(() => {
    setStartDate('');
    setEndDate('');
    setReversingEntryId(null);
    setReversalReason('');
    setReversalError('');
  }, [account?.id]);

  const filteredEntries = useMemo(() => {
    if (!account) return [];
    return account.entries.filter((entry) => {
      if (startDate && entry.transactionDate < startDate) return false;
      if (endDate && entry.transactionDate > endDate) return false;
      return true;
    });
  }, [account, startDate, endDate]);

  const accountAuditLogs = useMemo(() => {
    if (!account) return [];
    return auditLogs
      .filter((l) => l.accountId === account.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [auditLogs, account]);

  const accountCashLedger = useMemo(() => {
    if (!account) return [];
    const entryIds = new Set(account.entries.map((e) => e.id));
    return cashLedger
      .filter((cl) => cl.referenceType === 'RUNNING_DEBT_ENTRY' && entryIds.has(cl.referenceId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [cashLedger, account]);

  return (
    <Modal
      open={Boolean(account)}
      title={account ? `Riwayat Utang Berjalan: ${account.storeName}` : ''}
      subtitle={
        account
          ? [
              account.ownerName ? `Pemilik: ${account.ownerName}` : null,
              account.phoneNumber ? `Telp: ${account.phoneNumber}` : null,
              account.dueDate ? `Jatuh tempo: ${formatTanggalSingkat(account.dueDate)}` : null,
            ]
              .filter(Boolean)
              .join(' · ') || `Mulai ${formatTanggalSingkat(account.startDate)}`
          : undefined
      }
      size="lg"
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {account && account.isDeleted ? (
              <Button
                variant="primary"
                size="sm"
                disabled={restoring}
                onClick={() => void onRestore(account.id)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {restoring ? 'Memulihkan...' : 'Pulihkan dari Arsip'}
              </Button>
            ) : account ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onClose();
                    onOpenAddCharge(account.id);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Utang
                </Button>
                {account.currentBalance > 0 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      onClose();
                      onOpenPayment(account.id);
                    }}
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    Bayar Utang
                  </Button>
                ) : null}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onClose();
                    onOpenEdit(account);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Akun
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  className="border-[#D44C47]/40 text-[#D44C47] hover:bg-[#D44C47]/10"
                  onClick={() => onOpenArchive(account.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Arsipkan / Hapus
                </Button>
              </>
            ) : null}
          </div>
          <Button variant="secondary" onClick={onClose}>
            Tutup
          </Button>
        </div>
      }
    >
      {account ? (
        <div className="space-y-4">
          {account.isDeleted ? (
            <div className="flex items-start gap-2.5 rounded-[2px] border border-[#CB912F]/40 bg-[#CB912F]/10 px-3.5 py-2.5 text-[12px]">
              <Archive className="mt-0.5 h-4 w-4 shrink-0 text-[#CB912F]" />
              <div>
                <p className="font-semibold text-[#252525] dark:text-[#E6E6E6]">
                  Akun Warung Sedang Diarsipkan
                </p>
                <p className="mt-0.5 text-[#787774] dark:text-[#9B9B9B]">
                  Diarsipkan pada {account.deletedAt ? formatWaktuSingkat(account.deletedAt) : '-'} · Alasan: {account.deleteReason || '-'}
                </p>
              </div>
            </div>
          ) : null}

          {account.address || account.notes ? (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-[2px] border border-[#E9E9E7] bg-[#FFFFFF] px-3 py-2 text-[12px] text-[#787774] dark:border-[#343434] dark:bg-[#202020] dark:text-[#9B9B9B]">
              {account.address ? (
                <span className="inline-flex items-center gap-1.5">
                  <Store className="h-3.5 w-3.5 text-[#E87932]" />
                  {account.address}
                </span>
              ) : null}
              {account.notes ? <span>Catatan: {account.notes}</span> : null}
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3 rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] p-3 sm:grid-cols-4 dark:border-[#343434] dark:bg-[#191919]">
            <div>
              <p className="text-[11px] text-[#787774] dark:text-[#9B9B9B]">Saldo Awal</p>
              <p className="font-mono text-[14px] font-semibold">
                {formatRupiah(account.initialBalance)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#787774] dark:text-[#9B9B9B]">Total Penambahan</p>
              <p className="font-mono text-[14px] font-semibold text-[#E87932]">
                +{formatRupiah(account.totalCharged)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#787774] dark:text-[#9B9B9B]">Total Pembayaran</p>
              <p className="font-mono text-[14px] font-semibold text-[#448361]">
                -{formatRupiah(account.totalPaid)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#787774] dark:text-[#9B9B9B]">Sisa Utang</p>
              <p
                className={`font-mono text-[15px] font-semibold ${
                  account.currentBalance === 0 ? 'text-[#448361]' : 'text-[#D44C47]'
                }`}
              >
                {formatRupiah(account.currentBalance)}
              </p>
            </div>
          </div>

          {/* Filter Tanggal & Tabel Riwayat */}
          <div>
            <div className="mb-2 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h4 className="text-[13px] font-semibold text-[#252525] dark:text-[#E6E6E6]">
                  Buku Saldo Berjalan ({filteredEntries.length} transaksi)
                </h4>
                <p className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                  Saldo = Saldo Awal + Total Penambahan (Valid) − Total Pembayaran (Valid)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <DateRangePicker
                  startDate={startDate}
                  endDate={endDate}
                  onStartDateChange={setStartDate}
                  onEndDateChange={setEndDate}
                />
                {startDate || endDate ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setStartDate('');
                      setEndDate('');
                    }}
                  >
                    Reset
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="overflow-x-auto border border-[#E9E9E7] dark:border-[#343434]">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E9E9E7] bg-[#F7F7F5] text-[12px] text-[#787774] dark:border-[#343434] dark:bg-[#191919] dark:text-[#9B9B9B]">
                    <th className="px-3 py-2 font-medium">Tanggal</th>
                    <th className="px-3 py-2 font-medium">Keterangan</th>
                    <th className="px-3 py-2 text-right font-medium">Penambahan</th>
                    <th className="px-3 py-2 text-right font-medium">Pembayaran</th>
                    <th className="px-3 py-2 text-right font-medium">Saldo Berjalan</th>
                    <th className="px-3 py-2 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9E9E7] dark:divide-[#343434]">
                  {filteredEntries.map((entry) => {
                    const isCancelled = entry.status === 'DIBATALKAN';
                    const isCharge = entry.entryType === 'CHARGE';
                    return (
                      <tr
                        key={entry.id}
                        className={isCancelled ? 'bg-[#F7F7F5]/60 dark:bg-[#191919]/40' : undefined}
                      >
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                          {formatTanggalSingkat(entry.transactionDate)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`font-medium ${
                                isCancelled
                                  ? 'text-[#787774] line-through dark:text-[#9B9B9B]'
                                  : 'text-[#252525] dark:text-[#E6E6E6]'
                              }`}
                            >
                              {entry.description}
                            </span>
                            {isCancelled ? (
                              <StatusBadge tone="danger">Dibatalkan</StatusBadge>
                            ) : null}
                          </div>
                          {entry.walletId ? (
                            <p className="text-[11px] text-[#787774] dark:text-[#9B9B9B]">
                              Dompet: {getWalletName(entry.walletId)}
                            </p>
                          ) : null}
                          {entry.notes ? (
                            <p className="text-[11px] text-[#787774] dark:text-[#9B9B9B]">
                              {entry.notes}
                            </p>
                          ) : null}
                          {entry.cancelReason ? (
                            <p className="text-[11px] text-[#D44C47]">
                              Alasan pembatalan: {entry.cancelReason}
                            </p>
                          ) : null}
                        </td>
                        <td
                          className={`whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums ${
                            isCancelled
                              ? 'text-[#787774] line-through dark:text-[#9B9B9B]'
                              : isCharge
                                ? 'font-medium text-[#D44C47]'
                                : 'text-[#787774] dark:text-[#9B9B9B]'
                          }`}
                        >
                          {isCharge ? `+${formatRupiah(entry.amount)}` : '-'}
                        </td>
                        <td
                          className={`whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums ${
                            isCancelled
                              ? 'text-[#787774] line-through dark:text-[#9B9B9B]'
                              : !isCharge
                                ? 'font-medium text-[#448361]'
                                : 'text-[#787774] dark:text-[#9B9B9B]'
                          }`}
                        >
                          {!isCharge ? `-${formatRupiah(entry.amount)}` : '-'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-semibold tabular-nums text-[#252525] dark:text-[#E6E6E6]">
                          {formatRupiah(entry.balanceAfter)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {!isCancelled && !account.isDeleted ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-[#D44C47] hover:text-[#D44C47]"
                              onClick={() => {
                                setReversingEntryId(entry.id);
                                setReversalReason('');
                                setReversalError('');
                              }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Batalkan
                            </Button>
                          ) : (
                            <span className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                              -
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredEntries.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-3 py-5 text-center text-[13px] text-[#787774] dark:text-[#9B9B9B]"
                      >
                        Belum ada transaksi pada rentang tanggal ini.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            {reversingEntryId ? (
              <div className="mt-3 space-y-2.5 rounded-[2px] border border-[#D44C47]/40 bg-[#D44C47]/5 p-3">
                <p className="text-[12px] font-semibold text-[#252525] dark:text-[#E6E6E6]">
                  Batalkan Transaksi Utang Berjalan (Reversal Aman)
                </p>
                <Input
                  label="Alasan Pembatalan *"
                  placeholder="Contoh: Salah catat nominal belanja atau salah pilih dompet"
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
                      setReversingEntryId(null);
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
                        const ok = await onReverseEntry(reversingEntryId, trimmed);
                        if (ok) {
                          setReversingEntryId(null);
                          setReversalReason('');
                        }
                      } finally {
                        setReversalBusy(false);
                      }
                    }}
                  >
                    {reversalBusy ? 'Memproses...' : 'Konfirmasi Pembatalan'}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          {accountCashLedger.length > 0 ? (
            <div>
              <h4 className="mb-2 text-[13px] font-semibold text-[#252525] dark:text-[#E6E6E6]">
                Jejak Buku Kas (cash_transactions)
              </h4>
              <div className="divide-y divide-[#E9E9E7] border border-[#E9E9E7] dark:divide-[#343434] dark:border-[#343434]">
                {accountCashLedger.map((entry) => (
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

          {accountAuditLogs.length > 0 ? (
            <div>
              <h4 className="mb-2 text-[13px] font-semibold text-[#252525] dark:text-[#E6E6E6]">
                Audit Log Akun Warung
              </h4>
              <div className="divide-y divide-[#E9E9E7] border border-[#E9E9E7] dark:divide-[#343434] dark:border-[#343434]">
                {accountAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-col justify-between gap-1 px-3 py-2 text-[12px] sm:flex-row sm:items-center"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        tone={
                          log.action === 'TRANSAKSI_DIBATALKAN' ||
                          log.action === 'AKUN_DIHAPUS_PERMANEN'
                            ? 'danger'
                            : log.action === 'AKUN_DIARSIPKAN'
                              ? 'warning'
                              : log.action === 'PEMBAYARAN_DITAMBAH' ||
                                  log.action === 'AKUN_DIPULIHKAN'
                                ? 'success'
                                : 'neutral'
                        }
                      >
                        {RUNNING_AUDIT_LABELS[log.action]}
                      </StatusBadge>
                      <span className="text-[#252525] dark:text-[#E6E6E6]">
                        {log.description}
                      </span>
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
  );
}
