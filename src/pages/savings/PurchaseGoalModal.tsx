import { zodResolver } from '@hookform/resolvers/zod';
import { Info } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { CurrencyInput } from '../../components/forms/CurrencyInput';
import { FormModal } from '../../components/forms/FormModal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useFincopStore } from '../../hooks/useFincopStore';
import type { NonRecurringCategory, SavingsGoal } from '../../types/finance';
import { formatRupiah } from '../../utils/currency';

const purchaseSchema = z.object({
  title: z.string().min(2, 'Nama transaksi pengeluaran minimal 2 karakter'),
  category: z.enum([
    'Makanan',
    'Transportasi',
    'Belanja',
    'Hiburan',
    'Kebutuhan pribadi',
    'Lainnya',
  ]),
  purchaseDate: z.string().min(1, 'Tanggal pembelian wajib diisi'),
  actualAmount: z.coerce.number().positive('Nominal pembelian harus lebih dari Rp0'),
  paymentMode: z.enum(['ALLOCATED', 'SINGLE_WALLET']),
  walletId: z.string().optional(),
  topUpWalletId: z.string().optional(),
  notes: z.string().optional(),
});

type PurchaseFormValues = z.infer<typeof purchaseSchema>;

interface PurchaseGoalModalProps {
  open: boolean;
  goal: SavingsGoal | null;
  onClose: () => void;
}

export function PurchaseGoalModal({ open, goal, onClose }: PurchaseGoalModalProps) {
  const {
    wallets,
    savingsAllocations,
    getWalletName,
    getWalletAvailableBalance,
    markGoalAsPurchased,
  } = useFincopStore();

  const activeWallets = wallets.filter((w) => w.isActive);
  const goalAllocations = goal
    ? savingsAllocations.filter((a) => a.goalId === goal.id && a.allocatedAmount > 0)
    : [];
  const totalAllocated = goalAllocations.reduce((s, a) => s + a.allocatedAmount, 0);

  const form = useForm({
    resolver: zodResolver(purchaseSchema),
    defaultValues: {
      title: '',
      category: 'Belanja' as NonRecurringCategory,
      purchaseDate: '2026-12-01',
      actualAmount: 0,
      paymentMode: 'ALLOCATED' as 'ALLOCATED' | 'SINGLE_WALLET',
      walletId: activeWallets[0]?.id ?? '',
      topUpWalletId: activeWallets[0]?.id ?? '',
      notes: '',
    },
  });

  useEffect(() => {
    if (!open || !goal) return;
    form.reset({
      title: `Pembelian: ${goal.name}`,
      category:
        goal.category === 'Kebutuhan pribadi' ? 'Kebutuhan pribadi' : 'Belanja',
      purchaseDate: '2026-12-01',
      actualAmount: totalAllocated > 0 ? totalAllocated : goal.targetAmount,
      paymentMode: totalAllocated > 0 ? 'ALLOCATED' : 'SINGLE_WALLET',
      walletId: goalAllocations[0]?.walletId ?? activeWallets[0]?.id ?? '',
      topUpWalletId: activeWallets[0]?.id ?? '',
      notes: `Realisasi pembelian Target Tabungan "${goal.name}"`,
    });
  }, [open, goal?.id]);

  if (!goal) return null;

  const watchMode = form.watch('paymentMode');
  const watchActual = Number(form.watch('actualAmount') || 0);
  const shortage = Math.max(0, watchActual - totalAllocated);
  const surplus = Math.max(0, totalAllocated - watchActual);

  const handleSubmit = form.handleSubmit(async (raw) => {
    const data = raw as PurchaseFormValues;
    const ok = await markGoalAsPurchased(goal.id, {
      title: data.title.trim(),
      category: data.category,
      purchaseDate: data.purchaseDate,
      actualAmount: Number(data.actualAmount),
      paymentMode: data.paymentMode,
      walletId: data.walletId,
      topUpWalletId: data.topUpWalletId,
      notes: data.notes?.trim() || undefined,
    });
    if (ok) onClose();
  });

  const submitting = form.formState.isSubmitting;

  return (
    <FormModal
      open={open}
      size="lg"
      title={`Catat Pembelian: ${goal.name}`}
      subtitle="Transaksi pembelian dicatat ke modul Pengeluaran dan alokasi target dilepas tanpa pengurangan saldo ganda."
      onClose={() => {
        if (!submitting) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" disabled={submitting} onClick={onClose}>
            Batal
          </Button>
          <Button variant="primary" disabled={submitting} onClick={() => void handleSubmit()}>
            {submitting ? 'Memproses...' : 'Catat Pembelian & Tandai Dibeli'}
          </Button>
        </>
      }
    >
      <form className="space-y-3.5" onSubmit={handleSubmit}>
        <div className="rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] p-3 text-[12px] dark:border-[#343434] dark:bg-[#191919]">
          <p className="font-medium text-[#252525] dark:text-[#E6E6E6]">
            Alokasi Dana Target Saat Ini: {formatRupiah(totalAllocated)}
          </p>
          {goalAllocations.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap gap-3 text-[#787774] dark:text-[#9B9B9B]">
              {goalAllocations.map((a) => (
                <span key={a.id} className="font-mono">
                  {getWalletName(a.walletId)}: {formatRupiah(a.allocatedAmount)}
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-[#787774] dark:text-[#9B9B9B]">
              Belum ada alokasi tersisa; gunakan pembayaran dari dompet aktif.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Nama Transaksi Pengeluaran"
            error={form.formState.errors.title?.message}
            {...form.register('title')}
          />
          <Select
            label="Kategori Pengeluaran"
            options={[
              { value: 'Belanja', label: 'Belanja' },
              { value: 'Kebutuhan pribadi', label: 'Kebutuhan pribadi' },
              { value: 'Hiburan', label: 'Hiburan' },
              { value: 'Transportasi', label: 'Transportasi' },
              { value: 'Makanan', label: 'Makanan' },
              { value: 'Lainnya', label: 'Lainnya' },
            ]}
            {...form.register('category')}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <CurrencyInput
            label="Nominal Aktual Pembelian"
            error={form.formState.errors.actualAmount?.message}
            {...form.register('actualAmount')}
          />
          <Input
            label="Tanggal Pembelian"
            type="date"
            error={form.formState.errors.purchaseDate?.message}
            {...form.register('purchaseDate')}
          />
        </div>

        <Select
          label="Sumber Dana Pembayaran"
          options={[
            ...(totalAllocated > 0
              ? [
                  {
                    value: 'ALLOCATED',
                    label: 'Gunakan Dana Alokasi Target (Otomatis per Dompet)',
                  },
                ]
              : []),
            {
              value: 'SINGLE_WALLET',
              label: 'Bayar dari Satu Dompet & Lepaskan Alokasi Target',
            },
          ]}
          {...form.register('paymentMode')}
        />

        {watchMode === 'SINGLE_WALLET' ? (
          <Select
            label="Dompet Pembayaran"
            options={activeWallets.map((w) => {
              const goalAllocOnW =
                goalAllocations.find((a) => a.walletId === w.id)?.allocatedAmount ?? 0;
              return {
                value: w.id,
                label: `${w.name} (Dapat dipakai: ${formatRupiah(
                  getWalletAvailableBalance(w.id) + goalAllocOnW
                )})`,
              };
            })}
            {...form.register('walletId')}
          />
        ) : shortage > 0 ? (
          <Select
            label={`Dompet Tambahan untuk Kekurangan (${formatRupiah(shortage)})`}
            options={activeWallets.map((w) => ({
              value: w.id,
              label: `${w.name} (Tersedia: ${formatRupiah(getWalletAvailableBalance(w.id))})`,
            }))}
            {...form.register('topUpWalletId')}
          />
        ) : null}

        {watchMode === 'ALLOCATED' && surplus > 0 ? (
          <div className="flex items-start gap-2 rounded-[2px] border border-[#448361]/40 bg-[#448361]/10 px-3 py-2 text-[12px] text-[#448361]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Harga aktual lebih hemat {formatRupiah(surplus)} dari total alokasi. Sisa dana tersebut akan otomatis dikembalikan menjadi saldo tersedia dompet.
            </span>
          </div>
        ) : null}

        <Input label="Catatan" {...form.register('notes')} />
      </form>
    </FormModal>
  );
}
