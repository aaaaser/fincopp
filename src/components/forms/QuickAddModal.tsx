import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useFincopStore } from '../../hooks/useFincopStore';
import type {
  IncomeCategory,
  NonRecurringCategory,
  StreamPlatform,
} from '../../types/finance';
import { calculateMatchAllocation, formatRupiah } from '../../utils/currency';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { CurrencyInput } from './CurrencyInput';
import { FormModal } from './FormModal';
import { WalletSelector } from './WalletSelector';

const quickIncomeSchema = z.object({
  date: z.string({ error: 'Tanggal wajib diisi' }).trim().min(1, 'Tanggal wajib diisi'),
  title: z
    .string({ error: 'Nama pemasukan wajib diisi' })
    .trim()
    .min(2, 'Nama pemasukan minimal 2 karakter'),
  category: z.string({ error: 'Kategori wajib dipilih' }).trim().min(1, 'Kategori wajib dipilih'),
  source: z
    .string({ error: 'Sumber pemasukan wajib diisi' })
    .trim()
    .min(2, 'Sumber pemasukan minimal 2 karakter'),
  amount: z.coerce.number({ error: 'Nominal wajib diisi' }).positive('Nominal harus lebih dari 0'),
  walletId: z.string({ error: 'Pilih dompet tujuan' }).trim().min(1, 'Pilih dompet tujuan'),
  notes: z.string().optional(),
});

const quickExpenseSchema = z.object({
  date: z.string({ error: 'Tanggal wajib diisi' }).trim().min(1, 'Tanggal wajib diisi'),
  title: z
    .string({ error: 'Nama pengeluaran wajib diisi' })
    .trim()
    .min(2, 'Nama pengeluaran minimal 2 karakter'),
  category: z.string({ error: 'Kategori wajib dipilih' }).trim().min(1, 'Kategori wajib dipilih'),
  amount: z.coerce.number({ error: 'Nominal wajib diisi' }).positive('Nominal harus lebih dari 0'),
  walletId: z.string({ error: 'Pilih dompet pembayaran' }).trim().min(1, 'Pilih dompet pembayaran'),
  notes: z.string().optional(),
});

const quickTransferSchema = z
  .object({
    date: z.string().min(1, 'Tanggal wajib diisi'),
    fromWalletId: z.string().min(1),
    toWalletId: z.string().min(1),
    amount: z.coerce.number().positive('Nominal harus lebih dari 0'),
    fee: z.coerce.number().min(0, 'Biaya transfer tidak boleh negatif'),
    notes: z.string().optional(),
  })
  .refine((data) => data.fromWalletId !== data.toWalletId, {
    message: 'Dompet asal dan tujuan tidak boleh sama',
    path: ['toWalletId'],
  });

const quickDonationSchema = z.object({
  date: z.string().min(1, 'Tanggal wajib diisi'),
  nickname: z.string().min(2, 'Nickname minimal 2 karakter'),
  platform: z.enum(['TikTok', 'YouTube', 'Lainnya']),
  amount: z.coerce.number().min(1000, 'Minimal donasi Rp1.000'),
  walletId: z.string().min(1),
  notes: z.string().optional(),
});

const quickDebtSchema = z.object({
  kind: z.enum(['UTANG', 'PIUTANG']),
  partyName: z.string().min(2, 'Nama pihak wajib diisi'),
  initialAmount: z.coerce.number().positive('Nominal harus lebih dari 0'),
  loanDate: z.string().min(1),
  dueDate: z.string().min(1),
  notes: z.string().optional(),
});

const quickSavingsContributionSchema = z.object({
  goalId: z.string().min(1, 'Target tabungan wajib dipilih'),
  walletId: z.string().min(1, 'Dompet sumber wajib dipilih'),
  contributionDate: z.string().min(1, 'Tanggal setoran wajib diisi'),
  amount: z.coerce.number().positive('Nominal setoran harus lebih dari 0'),
  note: z.string().optional(),
});

export function QuickAddModal() {
  const {
    quickAddType,
    setQuickAddType,
    wallets,
    incomeCategories,
    expenseCategories,
    savingsGoals,
    settings,
    addIncome,
    addExpense,
    addTransfer,
    addDonation,
    addDebt,
    addSavingsContribution,
    getWalletAvailableBalance,
    getGoalProgress,
  } = useFincopStore();

  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');

  const defaultWalletId = wallets.find((w) => w.isActive)?.id ?? wallets[0]?.id ?? '';
  const secondWalletId = wallets[1]?.id ?? defaultWalletId;
  const todayStr = new Date().toISOString().slice(0, 10);
  const eligibleGoals = savingsGoals.filter(
    (g) =>
      !g.isDeleted &&
      g.status !== 'DIARSIPKAN' &&
      (g.status === 'AKTIF' || g.status === 'TERCAPAI' || g.status === 'DITUNDA')
  );
  const defaultGoalId = eligibleGoals[0]?.id ?? '';

  const incomeCategoryOptions =
    incomeCategories.length > 0
      ? incomeCategories.map((c) => ({ id: c.id, name: c.name }))
      : [
          { id: '', name: 'Gaji' },
          { id: '', name: 'Freelance' },
          { id: '', name: 'Pekerjaan sampingan' },
          { id: '', name: 'Pendapatan live streaming' },
          { id: '', name: 'Bonus' },
          { id: '', name: 'Hadiah' },
          { id: '', name: 'Lainnya' },
        ];

  const nonRecurringCats = expenseCategories.filter((c) => !c.isRecurringType);
  const expenseCategoryOptions =
    nonRecurringCats.length > 0
      ? nonRecurringCats.map((c) => ({ id: c.id, name: c.name }))
      : [
          { id: '', name: 'Makan' },
          { id: '', name: 'Transportasi' },
          { id: '', name: 'Belanja' },
          { id: '', name: 'Hiburan' },
          { id: '', name: 'Kebutuhan pribadi' },
          { id: '', name: 'Lainnya' },
        ];

  const defaultIncomeCat =
    incomeCategoryOptions.find((c) => c.name.toLowerCase() === 'freelance')?.name ??
    incomeCategoryOptions[0]?.name ??
    'Gaji';
  const defaultExpenseCat = expenseCategoryOptions[0]?.name ?? 'Makan';

  const incomeForm = useForm({
    resolver: zodResolver(quickIncomeSchema),
    defaultValues: {
      date: todayStr,
      title: '',
      category: defaultIncomeCat,
      source: '',
      amount: 0,
      walletId: defaultWalletId,
      notes: '',
    },
  });

  const expenseForm = useForm({
    resolver: zodResolver(quickExpenseSchema),
    defaultValues: {
      date: todayStr,
      title: '',
      category: defaultExpenseCat,
      amount: 0,
      walletId: defaultWalletId,
      notes: '',
    },
  });

  const transferForm = useForm({
    resolver: zodResolver(quickTransferSchema),
    defaultValues: {
      date: todayStr,
      fromWalletId: defaultWalletId,
      toWalletId: secondWalletId,
      amount: 0,
      fee: 0,
      notes: '',
    },
  });

  const donationForm = useForm({
    resolver: zodResolver(quickDonationSchema),
    defaultValues: {
      date: todayStr,
      nickname: '',
      platform: 'TikTok' as StreamPlatform,
      amount: 5000,
      walletId: defaultWalletId,
      notes: '',
    },
  });

  const debtForm = useForm({
    resolver: zodResolver(quickDebtSchema),
    defaultValues: {
      kind: 'UTANG' as const,
      partyName: '',
      initialAmount: 0,
      loanDate: todayStr,
      dueDate: todayStr,
      notes: '',
    },
  });

  const savingsContributionForm = useForm({
    resolver: zodResolver(quickSavingsContributionSchema),
    defaultValues: {
      goalId: defaultGoalId,
      walletId: defaultWalletId,
      contributionDate: todayStr,
      amount: 0,
      note: '',
    },
  });

  useEffect(() => {
    if (!quickAddType) return;
    setSubmitting(false);
    setIdempotencyKey(
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `qa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    );
    incomeForm.reset({
      date: todayStr,
      title: '',
      category: defaultIncomeCat,
      source: '',
      amount: 0,
      walletId: defaultWalletId,
      notes: '',
    });
    expenseForm.reset({
      date: todayStr,
      title: '',
      category: defaultExpenseCat,
      amount: 0,
      walletId: defaultWalletId,
      notes: '',
    });
    transferForm.reset({
      date: todayStr,
      fromWalletId: defaultWalletId,
      toWalletId: secondWalletId,
      amount: 0,
      fee: 0,
      notes: '',
    });
    donationForm.reset({
      date: todayStr,
      nickname: '',
      platform: 'TikTok',
      amount: 5000,
      walletId: defaultWalletId,
      notes: '',
    });
    debtForm.reset({
      kind: 'UTANG',
      partyName: '',
      initialAmount: 0,
      loanDate: todayStr,
      dueDate: todayStr,
      notes: '',
    });
    savingsContributionForm.reset({
      goalId: defaultGoalId,
      walletId: defaultWalletId,
      contributionDate: todayStr,
      amount: 0,
      note: '',
    });
  }, [
    quickAddType,
    defaultWalletId,
    secondWalletId,
    defaultGoalId,
    defaultIncomeCat,
    defaultExpenseCat,
  ]);

  const donationAmountWatch = Number(donationForm.watch('amount') || 0);
  const previewMatch =
    donationAmountWatch >= 0
      ? calculateMatchAllocation(donationAmountWatch, settings.pricePerMatch)
      : { matchCount: 0, remainderRupiah: 0 };

  const selectedGoalIdWatch = savingsContributionForm.watch('goalId');
  const selectedWalletIdWatch = savingsContributionForm.watch('walletId');
  const selectedGoalProgress = selectedGoalIdWatch
    ? getGoalProgress(selectedGoalIdWatch)
    : null;
  const selectedWalletAvailable = selectedWalletIdWatch
    ? getWalletAvailableBalance(selectedWalletIdWatch)
    : 0;

  const titleMap = {
    income: 'Quick Add: Pemasukan Baru',
    expense: 'Quick Add: Pengeluaran Tidak Rutin',
    transfer: 'Quick Add: Transfer Antar-Dompet',
    donation: 'Quick Add: Donasi Live Streaming',
    debt: 'Quick Add: Catat Utang / Piutang',
    savings_contribution: 'Quick Add: Setoran Target Tabungan',
  };

  if (!quickAddType) return null;

  return (
    <FormModal
      open={Boolean(quickAddType)}
      title={titleMap[quickAddType]}
      subtitle={
        quickAddType === 'income' ||
        quickAddType === 'expense' ||
        quickAddType === 'debt' ||
        quickAddType === 'savings_contribution'
          ? 'Disimpan secara permanen ke database MySQL'
          : 'Aksi cepat FINCOP'
      }
      onClose={() => {
        if (!submitting) setQuickAddType(null);
      }}
      footer={
        <>
          <Button variant="secondary" disabled={submitting} onClick={() => setQuickAddType(null)}>
            Batal
          </Button>
          <Button
            variant="primary"
            disabled={submitting}
            onClick={() => {
              if (submitting) return;
              if (quickAddType === 'income') {
                void incomeForm.handleSubmit(async (data) => {
                  const matchedCat = incomeCategories.find(
                    (c) => c.name.toLowerCase() === data.category.toLowerCase()
                  );
                  setSubmitting(true);
                  try {
                    const ok = await addIncome({
                      date: data.date,
                      title: data.title.trim(),
                      category: data.category as IncomeCategory,
                      categoryId: matchedCat?.id || undefined,
                      source: data.source.trim(),
                      amount: Number(data.amount),
                      walletId: data.walletId,
                      notes: data.notes?.trim() || undefined,
                      idempotencyKey,
                    });
                    if (ok) setQuickAddType(null);
                  } finally {
                    setSubmitting(false);
                  }
                })();
              } else if (quickAddType === 'expense') {
                void expenseForm.handleSubmit(async (data) => {
                  const matchedCat = nonRecurringCats.find(
                    (c) => c.name.toLowerCase() === data.category.toLowerCase()
                  );
                  setSubmitting(true);
                  try {
                    const ok = await addExpense({
                      date: data.date,
                      title: data.title.trim(),
                      kind: 'TIDAK_RUTIN',
                      category: data.category as NonRecurringCategory,
                      categoryId: matchedCat?.id || undefined,
                      amount: Number(data.amount),
                      status: 'LUNAS',
                      walletId: data.walletId,
                      notes: data.notes?.trim() || undefined,
                      idempotencyKey,
                    });
                    if (ok) setQuickAddType(null);
                  } finally {
                    setSubmitting(false);
                  }
                })();
              } else if (quickAddType === 'transfer') {
                void transferForm.handleSubmit((data) => {
                  const ok = addTransfer({
                    date: data.date,
                    fromWalletId: data.fromWalletId,
                    toWalletId: data.toWalletId,
                    amount: Number(data.amount),
                    fee: Number(data.fee),
                    notes: data.notes,
                  });
                  if (ok) setQuickAddType(null);
                })();
              } else if (quickAddType === 'donation') {
                void donationForm.handleSubmit((data) => {
                  addDonation({
                    date: data.date,
                    nickname: data.nickname,
                    platform: data.platform,
                    amount: Number(data.amount),
                    walletId: data.walletId,
                    pricePerMatch: settings.pricePerMatch,
                    notes: data.notes,
                  });
                  setQuickAddType(null);
                })();
              } else if (quickAddType === 'debt') {
                void debtForm.handleSubmit(async (data) => {
                  setSubmitting(true);
                  try {
                    const ok = await addDebt({
                      kind: data.kind,
                      partyName: data.partyName,
                      initialAmount: Number(data.initialAmount),
                      loanDate: data.loanDate,
                      dueDate: data.dueDate,
                      notes: data.notes,
                    });
                    if (ok) setQuickAddType(null);
                  } finally {
                    setSubmitting(false);
                  }
                })();
              } else if (quickAddType === 'savings_contribution') {
                void savingsContributionForm.handleSubmit(async (data) => {
                  setSubmitting(true);
                  try {
                    const ok = await addSavingsContribution({
                      goalId: data.goalId,
                      walletId: data.walletId,
                      amount: Number(data.amount),
                      contributionDate: data.contributionDate,
                      note: data.note,
                    });
                    if (ok) setQuickAddType(null);
                  } finally {
                    setSubmitting(false);
                  }
                })();
              }
            }}
          >
            {submitting ? 'Menyimpan...' : 'Simpan'}
          </Button>
        </>
      }
    >
      {quickAddType === 'income' ? (
        <form className="space-y-3" onSubmit={(e) => e.preventDefault()}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Tanggal"
              type="date"
              error={incomeForm.formState.errors.date?.message}
              {...incomeForm.register('date')}
            />
            <Select
              label="Kategori"
              options={incomeCategoryOptions.map((c) => ({ value: c.name, label: c.name }))}
              error={incomeForm.formState.errors.category?.message}
              {...incomeForm.register('category')}
            />
          </div>
          <Input
            label="Nama Pemasukan"
            placeholder="Contoh: Proyek Website Toko"
            error={incomeForm.formState.errors.title?.message}
            {...incomeForm.register('title')}
          />
          <Input
            label="Sumber Pemasukan"
            placeholder="Contoh: Klien Jakarta"
            error={incomeForm.formState.errors.source?.message}
            {...incomeForm.register('source')}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CurrencyInput
              label="Nominal"
              error={incomeForm.formState.errors.amount?.message}
              {...incomeForm.register('amount')}
            />
            <WalletSelector
              label="Dompet Tujuan"
              error={incomeForm.formState.errors.walletId?.message}
              {...incomeForm.register('walletId')}
            />
          </div>
          <Input label="Catatan" placeholder="Opsional" {...incomeForm.register('notes')} />
        </form>
      ) : null}

      {quickAddType === 'expense' ? (
        <form className="space-y-3" onSubmit={(e) => e.preventDefault()}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Tanggal"
              type="date"
              error={expenseForm.formState.errors.date?.message}
              {...expenseForm.register('date')}
            />
            <Select
              label="Kategori"
              options={expenseCategoryOptions.map((c) => ({ value: c.name, label: c.name }))}
              error={expenseForm.formState.errors.category?.message}
              {...expenseForm.register('category')}
            />
          </div>
          <Input
            label="Nama Pengeluaran"
            placeholder="Contoh: Makan Siang"
            error={expenseForm.formState.errors.title?.message}
            {...expenseForm.register('title')}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CurrencyInput
              label="Nominal"
              error={expenseForm.formState.errors.amount?.message}
              {...expenseForm.register('amount')}
            />
            <WalletSelector
              label="Dompet Pembayaran"
              error={expenseForm.formState.errors.walletId?.message}
              {...expenseForm.register('walletId')}
            />
          </div>
          <Input label="Catatan" placeholder="Opsional" {...expenseForm.register('notes')} />
        </form>
      ) : null}

      {quickAddType === 'transfer' ? (
        <form className="space-y-3" onSubmit={(e) => e.preventDefault()}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <WalletSelector
              label="Dompet Asal"
              error={transferForm.formState.errors.fromWalletId?.message}
              {...transferForm.register('fromWalletId')}
            />
            <WalletSelector
              label="Dompet Tujuan"
              error={transferForm.formState.errors.toWalletId?.message}
              {...transferForm.register('toWalletId')}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <CurrencyInput
              label="Nominal Transfer"
              error={transferForm.formState.errors.amount?.message}
              {...transferForm.register('amount')}
            />
            <CurrencyInput
              label="Biaya Transfer"
              error={transferForm.formState.errors.fee?.message}
              {...transferForm.register('fee')}
            />
            <Input
              label="Tanggal"
              type="date"
              error={transferForm.formState.errors.date?.message}
              {...transferForm.register('date')}
            />
          </div>
          <Input label="Catatan" placeholder="Opsional" {...transferForm.register('notes')} />
        </form>
      ) : null}

      {quickAddType === 'donation' ? (
        <form className="space-y-3" onSubmit={(e) => e.preventDefault()}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Nickname Penonton"
              placeholder="Contoh: SultanMabar"
              error={donationForm.formState.errors.nickname?.message}
              {...donationForm.register('nickname')}
            />
            <Select
              label="Platform"
              options={[
                { value: 'TikTok', label: 'TikTok' },
                { value: 'YouTube', label: 'YouTube' },
                { value: 'Lainnya', label: 'Lainnya' },
              ]}
              {...donationForm.register('platform')}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <CurrencyInput
              label="Nominal Donasi"
              error={donationForm.formState.errors.amount?.message}
              {...donationForm.register('amount')}
            />
            <WalletSelector
              label="Dompet Penerima"
              {...donationForm.register('walletId')}
            />
            <Input
              label="Tanggal"
              type="date"
              {...donationForm.register('date')}
            />
          </div>
          <div className="rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-3 py-2 text-[12px] text-[#787774] dark:border-[#343434] dark:bg-[#191919] dark:text-[#9B9B9B]">
            Kalkulasi otomatis ({formatRupiah(settings.pricePerMatch)}/match):{' '}
            <span className="font-semibold text-[#252525] dark:text-[#E6E6E6]">
              {previewMatch.matchCount} match
            </span>{' '}
            + sisa{' '}
            <span className="font-mono text-[#252525] dark:text-[#E6E6E6]">
              {formatRupiah(previewMatch.remainderRupiah)}
            </span>
          </div>
        </form>
      ) : null}

      {quickAddType === 'debt' ? (
        <form className="space-y-3" onSubmit={(e) => e.preventDefault()}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Jenis"
              options={[
                { value: 'UTANG', label: 'Utang (Kewajiban Saya)' },
                { value: 'PIUTANG', label: 'Piutang (Tagihan ke Pihak Lain)' },
              ]}
              {...debtForm.register('kind')}
            />
            <Input
              label="Nama Pihak"
              placeholder="Contoh: Budi Santoso"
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
            <Input label="Tanggal Pinjam" type="date" {...debtForm.register('loanDate')} />
            <Input label="Jatuh Tempo" type="date" {...debtForm.register('dueDate')} />
          </div>
          <Input label="Keterangan" placeholder="Opsional" {...debtForm.register('notes')} />
        </form>
      ) : null}

      {quickAddType === 'savings_contribution' ? (
        <form className="space-y-3" onSubmit={(e) => e.preventDefault()}>
          {eligibleGoals.length === 0 ? (
            <div className="rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-3 py-4 text-[13px] text-[#787774] dark:border-[#343434] dark:bg-[#191919] dark:text-[#9B9B9B]">
              Belum ada target tabungan aktif. Buat target tabungan terlebih dahulu di menu Target Tabungan.
            </div>
          ) : (
            <>
              <Select
                label="Target Tabungan"
                options={eligibleGoals.map((g) => ({
                  value: g.id,
                  label: `${g.name} (${g.category})`,
                }))}
                error={savingsContributionForm.formState.errors.goalId?.message}
                {...savingsContributionForm.register('goalId')}
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <WalletSelector
                  label="Dompet Sumber"
                  error={savingsContributionForm.formState.errors.walletId?.message}
                  {...savingsContributionForm.register('walletId')}
                />
                <Input
                  label="Tanggal Setoran"
                  type="date"
                  error={savingsContributionForm.formState.errors.contributionDate?.message}
                  {...savingsContributionForm.register('contributionDate')}
                />
              </div>
              <CurrencyInput
                label="Nominal Setoran"
                error={savingsContributionForm.formState.errors.amount?.message}
                {...savingsContributionForm.register('amount')}
              />
              <Input
                label="Catatan"
                placeholder="Opsional, misal alokasi dari proyek"
                {...savingsContributionForm.register('note')}
              />
              <div className="rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-3 py-2 text-[12px] text-[#787774] dark:border-[#343434] dark:bg-[#191919] dark:text-[#9B9B9B]">
                Saldo tersedia dompet:{' '}
                <span className="font-mono font-semibold text-[#252525] dark:text-[#E6E6E6]">
                  {formatRupiah(selectedWalletAvailable)}
                </span>
                {selectedGoalProgress ? (
                  <>
                    {' '}
                    · Sisa target:{' '}
                    <span className="font-mono font-semibold text-[#E87932]">
                      {formatRupiah(selectedGoalProgress.remainingAmount)}
                    </span>
                  </>
                ) : null}
              </div>
            </>
          )}
        </form>
      ) : null}
    </FormModal>
  );
}
