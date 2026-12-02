import type { StatusTone } from '../../components/common/StatusBadge';
import type {
  SavingsAuditAction,
  SavingsCategory,
  SavingsGoalStatus,
  SavingsPriority,
} from '../../types/finance';

export const SAVINGS_CATEGORIES: SavingsCategory[] = [
  'Elektronik',
  'Kendaraan',
  'Pendidikan',
  'Liburan',
  'Kebutuhan pribadi',
  'Peralatan kerja',
  'Lainnya',
];

export const SAVINGS_STATUS_META: Record<
  SavingsGoalStatus,
  { label: string; tone: StatusTone }
> = {
  AKTIF: { label: 'Aktif', tone: 'accent' },
  TERCAPAI: { label: 'Target Tercapai', tone: 'success' },
  DITUNDA: { label: 'Ditunda', tone: 'warning' },
  DIBATALKAN: { label: 'Dibatalkan', tone: 'danger' },
  SELESAI: { label: 'Selesai', tone: 'success' },
  SUDAH_DIBELI: { label: 'Sudah Dibeli', tone: 'success' },
  DIARSIPKAN: { label: 'Diarsipkan', tone: 'neutral' },
};

export const SAVINGS_PRIORITY_META: Record<
  SavingsPriority,
  { label: string; tone: StatusTone }
> = {
  TINGGI: { label: 'Tinggi', tone: 'danger' },
  SEDANG: { label: 'Sedang', tone: 'warning' },
  RENDAH: { label: 'Rendah', tone: 'neutral' },
};

export const SAVINGS_AUDIT_ACTION_LABELS: Record<SavingsAuditAction, string> = {
  TARGET_DIBUAT: 'Target Dibuat',
  TARGET_DIUBAH: 'Target Diubah',
  STATUS_DIUBAH: 'Status Diubah',
  SETORAN_DITAMBAH: 'Setoran Ditambah',
  SETORAN_DIUBAH: 'Setoran Diedit',
  SETORAN_DIBATALKAN: 'Setoran Dibatalkan',
  ALOKASI_DILEPAS: 'Alokasi Dilepas',
  BARANG_DIBELI: 'Barang Dibeli',
  TARGET_DIARSIPKAN: 'Diarsipkan',
  TARGET_DIPULIHKAN: 'Dipulihkan',
  TARGET_DIHAPUS: 'Dihapus Permanen',
};
