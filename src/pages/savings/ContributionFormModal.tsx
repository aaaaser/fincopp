import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { CurrencyInput } from '../../components/forms/CurrencyInput';
import { FormModal } from '../../components/forms/FormModal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useFincopStore } from '../../hooks/useFincopStore';
import type { SavingsContribution } from '../../types/finance';
import { formatRupiah } from '../../utils/currency';

const contributionSchema = z.object({
  goalId: z.string().min(1, 'Pilih target tabungan'),
  walletId: z.string().min(1, 'Pilih dompet sumber'),
  contributionDate: z.string().min(1, 'Tanggal setoran wajib diisi'),
  amount: z.coerce.number().positive('Nominal setoran harus lebih dari Rp0'),
  note: z.string().optional(),
});

type ContributionFormValues = z.infer<typeof contributionSchema>;

interface ContributionFormModalProps {
  open: boolean;
  defaultGoalId?: string;
  defaultWalletId?: string;
  editingContribution?: SavingsContribution | null;
  onClose: () => void;
}

export function ContributionFormModal({
  open,
  defaultGoalId,
  defaultWalletId,
  editingContribution,
  onClose,
}: ContributionFormModalProps) {
  const {
    savingsGoals,
    wallets,
    getWalletAvailableBalance,
    addSavingsContribution,
    editSavingsContribution,
  } = useFincopStore();

  const activeWallets = wallets.filter((w) => w.isActive);
  const selectableGoals = savingsGoals.filter(
    (g) => g.status === 'AKTIF' || g.status === 'TERCAPAI' || g.status === 'DITUNDA'
  );

  const form = useForm({
    resolver: zodResolver(contributionSchema),
    defaultValues: {
      goalId: defaultGoalId || selectableGoals[0]?.id || '',
      walletId: defaultWalletId || activeWallets[0]?.id || '',
      contributionDate: '2026-12-01',
      amount: 0,
      note: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    if (editingContribution) {
      form.reset({
        goalId: editingContribution.goalId,
        walletId: editingContribution.walletId,
        contributionDate: editingContribution.contributionDate,
        amount: editingContribution.amount,
        note: editingContribution.note ?? '',
      });
    } else {
      form.reset({
        goalId: defaultGoalId || selectableGoals[0]?.id || '',
        walletId: defaultWalletId || activeWallets[0]?.id || '',
        contributionDate: '2026-12-01',
        amount: 0,
        note: '',
      });
    }
  }, [open, editingContribution, defaultGoalId, defaultWalletId]);

  const watchWalletId = form.watch('walletId');
  const availableOnSelected = getWalletAvailableBalance(watchWalletId);
  const maxAllowed =
    editingContribution && editingContribution.walletId === watchWalletId
      ? availableOnSelected + editingContribution.amount
      : availableOnSelected;

  const handleSubmit = form.handleSubmit(async (raw) => {
    const data = raw as ContributionFormValues;
    let ok = false;
    if (editingContribution) {
      ok = await editSavingsContribution(editingContribution.id, {
        walletId: data.walletId,
        amount: Number(data.amount),
        contributionDate: data.contributionDate,
        note: data.note?.trim() || undefined,
      });
    } else {
      ok = await addSavingsContribution({
        goalId: data.goalId,
        walletId: data.walletId,
        amount: Number(data.amount),
        contributionDate: data.contributionDate,
        note: data.note?.trim() || undefined,
      });
    }
    if (ok) onClose();
  });

  const submitting = form.formState.isSubmitting;

  return (
    <FormModal
      open={open}
      size="md"
      title={editingContribution ? 'Edit Setoran Tabungan' : 'Tambah Setoran Tabungan'}
      subtitle="Dana dicadangkan dari saldo tersedia dompet tanpa mencatat transaksi pengeluaran."
      onClose={() => {
        if (!submitting) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" disabled={submitting} onClick={onClose}>
            Batal
          </Button>
          <Button variant="primary" disabled={submitting} onClick={() => void handleSubmit()}>
            {submitting
              ? 'Menyimpan...'
              : editingContribution
                ? 'Simpan Perubahan'
                : 'Alokasikan Setoran'}
          </Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={handleSubmit}>
        <Select
          label="Target Tabungan"
          disabled={Boolean(editingContribution || defaultGoalId)}
          options={selectableGoals.map((g) => ({ value: g.id, label: g.name }))}
          error={form.formState.errors.goalId?.message}
          {...form.register('goalId')}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Dompet Sumber Alokasi"
            options={activeWallets.map((w) => ({
              value: w.id,
              label: `${w.name} (Tersedia: ${formatRupiah(getWalletAvailableBalance(w.id))})`,
            }))}
            error={form.formState.errors.walletId?.message}
            {...form.register('walletId')}
          />
          <Input
            label="Tanggal Setoran"
            type="date"
            error={form.formState.errors.contributionDate?.message}
            {...form.register('contributionDate')}
          />
        </div>

        <CurrencyInput
          label="Nominal Setoran"
          helperText={`Maksimal saldo tersedia pada dompet ini: ${formatRupiah(maxAllowed)}`}
          error={form.formState.errors.amount?.message}
          {...form.register('amount')}
        />

        <Input
          label="Catatan"
          placeholder="Contoh: Sisihan gaji atau bonus"
          {...form.register('note')}
        />
      </form>
    </FormModal>
  );
}
