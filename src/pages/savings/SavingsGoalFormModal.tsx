import { zodResolver } from '@hookform/resolvers/zod';
import { ImagePlus, Trash2 } from 'lucide-react';
import { useEffect, useState, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { CurrencyInput } from '../../components/forms/CurrencyInput';
import { FormModal } from '../../components/forms/FormModal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useFincopStore } from '../../hooks/useFincopStore';
import type {
  SavingsCategory,
  SavingsGoal,
  SavingsGoalStatus,
  SavingsPriority,
} from '../../types/finance';
import { formatRupiah } from '../../utils/currency';
import { SAVINGS_CATEGORIES } from './SavingsStatusHelpers';

const savingsGoalSchema = z
  .object({
    name: z.string().min(2, 'Nama target minimal 2 karakter'),
    imagePath: z.string().optional(),
    category: z.enum([
      'Elektronik',
      'Kendaraan',
      'Pendidikan',
      'Liburan',
      'Kebutuhan pribadi',
      'Peralatan kerja',
      'Lainnya',
    ]),
    description: z.string().min(3, 'Deskripsi singkat minimal 3 karakter'),
    targetAmount: z.coerce.number().positive('Target nominal harus lebih dari Rp0'),
    startDate: z.string().min(1, 'Tanggal mulai wajib diisi'),
    targetDate: z.string().min(1, 'Target tanggal tercapai wajib diisi'),
    priority: z.enum(['RENDAH', 'SEDANG', 'TINGGI']),
    notes: z.string().optional(),
    status: z.enum([
      'AKTIF',
      'TERCAPAI',
      'DITUNDA',
      'DIBATALKAN',
      'SELESAI',
      'SUDAH_DIBELI',
    ]),
  })
  .refine((data) => data.targetDate >= data.startDate, {
    message: 'Target tanggal tidak boleh sebelum tanggal mulai',
    path: ['targetDate'],
  });

type SavingsGoalFormValues = z.infer<typeof savingsGoalSchema>;

interface SavingsGoalFormModalProps {
  open: boolean;
  editingGoal: SavingsGoal | null;
  onClose: () => void;
  onSaved?: (goalId: string) => void;
}

export function SavingsGoalFormModal({
  open,
  editingGoal,
  onClose,
  onSaved,
}: SavingsGoalFormModalProps) {
  const { wallets, getWalletAvailableBalance, addSavingsGoal, updateSavingsGoal } =
    useFincopStore();
  const activeWallets = wallets.filter((w) => w.isActive);
  const [selectedWalletIds, setSelectedWalletIds] = useState<string[]>([]);
  const [imagePreview, setImagePreview] = useState<string>('');

  const form = useForm({
    resolver: zodResolver(savingsGoalSchema),
    defaultValues: {
      name: '',
      imagePath: '',
      category: 'Elektronik' as SavingsCategory,
      description: '',
      targetAmount: 0,
      startDate: '2026-12-01',
      targetDate: '2027-03-01',
      priority: 'SEDANG' as SavingsPriority,
      notes: '',
      status: 'AKTIF' as Exclude<SavingsGoalStatus, 'DIARSIPKAN'>,
    },
  });

  useEffect(() => {
    if (!open) return;
    if (editingGoal) {
      const editableStatus: Exclude<SavingsGoalStatus, 'DIARSIPKAN'> =
        editingGoal.status === 'DIARSIPKAN'
          ? editingGoal.previousStatus && editingGoal.previousStatus !== 'DIARSIPKAN'
            ? editingGoal.previousStatus
            : 'AKTIF'
          : editingGoal.status;
      form.reset({
        name: editingGoal.name,
        imagePath: editingGoal.imagePath ?? '',
        category: editingGoal.category,
        description: editingGoal.description,
        targetAmount: editingGoal.targetAmount,
        startDate: editingGoal.startDate,
        targetDate: editingGoal.targetDate,
        priority: editingGoal.priority,
        notes: editingGoal.notes ?? '',
        status: editableStatus,
      });
      setSelectedWalletIds(editingGoal.linkedWalletIds);
      setImagePreview(editingGoal.imagePath ?? '');
    } else {
      form.reset({
        name: '',
        imagePath: '',
        category: 'Elektronik',
        description: '',
        targetAmount: 0,
        startDate: '2026-12-01',
        targetDate: '2027-03-01',
        priority: 'SEDANG',
        notes: '',
        status: 'AKTIF',
      });
      setSelectedWalletIds(activeWallets[0] ? [activeWallets[0].id] : []);
      setImagePreview('');
    }
  }, [open, editingGoal]);

  const toggleWalletSelection = (walletId: string) => {
    setSelectedWalletIds((prev) =>
      prev.includes(walletId)
        ? prev.length > 1
          ? prev.filter((id) => id !== walletId)
          : prev
        : [...prev, walletId]
    );
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setImagePreview(result);
      form.setValue('imagePath', result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = form.handleSubmit(async (raw) => {
    const data = raw as SavingsGoalFormValues;
    const linked =
      selectedWalletIds.length > 0
        ? selectedWalletIds
        : activeWallets[0]
          ? [activeWallets[0].id]
          : [];

    if (editingGoal) {
      const ok = await updateSavingsGoal(editingGoal.id, {
        name: data.name.trim(),
        imagePath: data.imagePath?.trim() || undefined,
        category: data.category,
        description: data.description.trim(),
        targetAmount: Number(data.targetAmount),
        startDate: data.startDate,
        targetDate: data.targetDate,
        priority: data.priority,
        notes: data.notes?.trim() || undefined,
        status: data.status,
        linkedWalletIds: linked,
      });
      if (ok) {
        onClose();
        onSaved?.(editingGoal.id);
      }
    } else {
      const createdId = await addSavingsGoal({
        name: data.name.trim(),
        imagePath: data.imagePath?.trim() || undefined,
        category: data.category,
        description: data.description.trim(),
        targetAmount: Number(data.targetAmount),
        startDate: data.startDate,
        targetDate: data.targetDate,
        priority: data.priority,
        notes: data.notes?.trim() || undefined,
        status: data.status,
        linkedWalletIds: linked,
      });
      if (createdId) {
        onClose();
        onSaved?.(createdId);
      }
    }
  });

  const submitting = form.formState.isSubmitting;

  return (
    <FormModal
      open={open}
      size="lg"
      title={editingGoal ? `Edit Target: ${editingGoal.name}` : 'Buat Target Tabungan Baru'}
      subtitle="Dana tabungan dicadangkan sebagai alokasi dompet tanpa mengurangi saldo aktual."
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
              : editingGoal
                ? 'Simpan Perubahan'
                : 'Buat Target'}
          </Button>
        </>
      }
    >
      <form className="space-y-3.5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Nama Target / Barang"
            placeholder="Contoh: Kamera Mirrorless Sony"
            error={form.formState.errors.name?.message}
            {...form.register('name')}
          />
          <Select
            label="Kategori"
            options={SAVINGS_CATEGORIES.map((c) => ({ value: c, label: c }))}
            {...form.register('category')}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <CurrencyInput
            label="Target Nominal"
            error={form.formState.errors.targetAmount?.message}
            {...form.register('targetAmount')}
          />
          <Select
            label="Prioritas"
            options={[
              { value: 'TINGGI', label: 'Tinggi' },
              { value: 'SEDANG', label: 'Sedang' },
              { value: 'RENDAH', label: 'Rendah' },
            ]}
            {...form.register('priority')}
          />
          <Select
            label="Status"
            options={[
              { value: 'AKTIF', label: 'Aktif' },
              { value: 'DITUNDA', label: 'Ditunda' },
              { value: 'TERCAPAI', label: 'Tercapai' },
              { value: 'SELESAI', label: 'Selesai' },
              { value: 'SUDAH_DIBELI', label: 'Sudah Dibeli' },
              { value: 'DIBATALKAN', label: 'Dibatalkan' },
            ]}
            {...form.register('status')}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Tanggal Mulai"
            type="date"
            error={form.formState.errors.startDate?.message}
            {...form.register('startDate')}
          />
          <Input
            label="Target Tanggal Tercapai"
            type="date"
            error={form.formState.errors.targetDate?.message}
            {...form.register('targetDate')}
          />
        </div>

        <Input
          label="Deskripsi"
          placeholder="Jelaskan spesifikasi atau tujuan target tabungan"
          error={form.formState.errors.description?.message}
          {...form.register('description')}
        />

        {/* Foto barang opsional */}
        <div className="space-y-1.5">
          <label className="text-[12px] font-medium text-[#787774] dark:text-[#9B9B9B]">
            Foto Barang (Opsional)
          </label>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              placeholder="URL / path gambar atau unggah dari komputer"
              className="flex-1"
              value={form.watch('imagePath') ?? ''}
              onChange={(e) => {
                form.setValue('imagePath', e.target.value);
                setImagePreview(e.target.value);
              }}
            />
            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] px-3 text-[12px] font-medium text-[#252525] hover:bg-[#EFEFED] dark:border-[#343434] dark:bg-[#252525] dark:text-[#E6E6E6]">
              <ImagePlus className="h-3.5 w-3.5 text-[#E87932]" />
              <span>Pilih Gambar</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
            </label>
            {imagePreview ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setImagePreview('');
                  form.setValue('imagePath', '');
                }}
              >
                <Trash2 className="h-3.5 w-3.5 text-[#D44C47]" />
              </Button>
            ) : null}
          </div>
          {imagePreview ? (
            <div className="mt-1.5 flex items-center gap-3 rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] p-2 dark:border-[#343434] dark:bg-[#191919]">
              <img
                src={imagePreview}
                alt="Pratinjau barang target"
                className="h-12 w-16 rounded-[2px] object-cover"
              />
              <span className="text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                Pratinjau foto barang aktif
              </span>
            </div>
          ) : null}
        </div>

        {/* Dompet alokasi target */}
        <div className="space-y-1.5">
          <label className="text-[12px] font-medium text-[#787774] dark:text-[#9B9B9B]">
            Dompet Penyimpanan Alokasi Target (Pilih 1 atau lebih)
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {activeWallets.map((w) => {
              const checked = selectedWalletIds.includes(w.id);
              const avail = getWalletAvailableBalance(w.id);
              return (
                <label
                  key={w.id}
                  className={`flex cursor-pointer items-center justify-between rounded-[2px] border px-3 py-2 text-[13px] transition-colors ${
                    checked
                      ? 'border-[#E87932] bg-[#E87932]/5'
                      : 'border-[#E9E9E7] bg-[#FFFFFF] dark:border-[#343434] dark:bg-[#191919]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleWalletSelection(w.id)}
                      className="h-4 w-4 accent-[#E87932]"
                    />
                    <span className="font-medium">{w.name}</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#787774] tabular-nums dark:text-[#9B9B9B]">
                    Tersedia {formatRupiah(avail)}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <Input label="Catatan" placeholder="Opsional" {...form.register('notes')} />
      </form>
    </FormModal>
  );
}
