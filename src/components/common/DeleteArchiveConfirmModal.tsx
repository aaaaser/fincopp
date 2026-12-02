import { AlertTriangle, Archive, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';

interface DeleteArchiveConfirmModalProps {
  open: boolean;
  title: string;
  itemName: string;
  relatedAmountLabel: string;
  relatedAmountValue: string;
  secondaryAmountLabel?: string;
  secondaryAmountValue?: string;
  historyCountLabel: string;
  historyCount: number;
  canPermanentDelete: boolean;
  balanceImpactMessage: string;
  archiveNoticeMessage?: string;
  onConfirm: (reason: string) => Promise<boolean | void> | boolean | void;
  onCancel: () => void;
}

export function DeleteArchiveConfirmModal({
  open,
  title,
  itemName,
  relatedAmountLabel,
  relatedAmountValue,
  secondaryAmountLabel,
  secondaryAmountValue,
  historyCountLabel,
  historyCount,
  canPermanentDelete,
  balanceImpactMessage,
  archiveNoticeMessage,
  onConfirm,
  onCancel,
}: DeleteArchiveConfirmModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setReason('');
      setError('');
      setSubmitting(false);
    }
  }, [open, itemName]);

  const handleConfirm = async () => {
    if (submitting) return;
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setError('Alasan penghapusan wajib diisi minimal 3 karakter.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await onConfirm(trimmed);
      if (res === false) {
        setError('Penghapusan gagal diproses oleh server.');
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menghapus data dari database MySQL.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={title}
      subtitle={
        canPermanentDelete
          ? 'Konfirmasi penghapusan permanen data tanpa riwayat transaksi'
          : 'Konfirmasi pengarsipan data yang memiliki riwayat keuangan'
      }
      size="md"
      onClose={() => {
        if (!submitting) onCancel();
      }}
      footer={
        <>
          <Button variant="secondary" disabled={submitting} onClick={onCancel}>
            Batal
          </Button>
          <Button variant="danger" disabled={submitting} onClick={() => void handleConfirm()}>
            {canPermanentDelete ? (
              <>
                <Trash2 className="h-3.5 w-3.5" />
                {submitting ? 'Menghapus...' : 'Hapus Permanen'}
              </>
            ) : (
              <>
                <Archive className="h-3.5 w-3.5" />
                {submitting ? 'Mengarsipkan...' : 'Arsipkan Data'}
              </>
            )}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Peringatan Utama */}
        {canPermanentDelete ? (
          <div className="flex items-start gap-2.5 rounded-[2px] border border-[#D44C47]/40 bg-[#D44C47]/10 px-3.5 py-3 text-[13px]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D44C47]" />
            <div>
              <p className="font-semibold text-[#252525] dark:text-[#E6E6E6]">
                Data Akan Dihapus Permanen
              </p>
              <p className="mt-0.5 text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                Belum terdapat riwayat setoran, pembayaran, maupun transaksi terkait. Tindakan ini tidak dapat dibatalkan setelah dikonfirmasi.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 rounded-[2px] border border-[#CB912F]/40 bg-[#CB912F]/10 px-3.5 py-3 text-[13px]">
            <Archive className="mt-0.5 h-4 w-4 shrink-0 text-[#CB912F]" />
            <div>
              <p className="font-semibold text-[#252525] dark:text-[#E6E6E6]">
                Data Memiliki Riwayat Keuangan — Akan Diarsipkan
              </p>
              <p className="mt-0.5 text-[12px] text-[#787774] dark:text-[#9B9B9B]">
                {archiveNoticeMessage ??
                  'Data yang sudah memiliki riwayat keuangan tidak dapat dihapus permanen. Data akan dipindahkan ke Arsip (soft delete) agar seluruh histori transaksi tetap terjaga.'}
              </p>
            </div>
          </div>
        )}

        {/* Ringkasan Item & Dampak */}
        <div className="space-y-2.5 rounded-[2px] border border-[#E9E9E7] bg-[#F7F7F5] p-3.5 text-[13px] dark:border-[#343434] dark:bg-[#191919]">
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#787774] dark:text-[#9B9B9B]">Nama Data</span>
            <span className="text-right font-semibold text-[#252525] dark:text-[#E6E6E6]">
              {itemName}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#787774] dark:text-[#9B9B9B]">{relatedAmountLabel}</span>
            <span className="font-mono font-semibold text-[#252525] dark:text-[#E6E6E6]">
              {relatedAmountValue}
            </span>
          </div>
          {secondaryAmountLabel && secondaryAmountValue ? (
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#787774] dark:text-[#9B9B9B]">{secondaryAmountLabel}</span>
              <span className="font-mono font-medium text-[#E87932]">
                {secondaryAmountValue}
              </span>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#787774] dark:text-[#9B9B9B]">{historyCountLabel}</span>
            <span className="font-mono font-medium text-[#252525] dark:text-[#E6E6E6]">
              {historyCount} catatan
            </span>
          </div>
          <div className="border-t border-[#E9E9E7] pt-2.5 dark:border-[#343434]">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[#787774] dark:text-[#9B9B9B]">
              Dampak Terhadap Saldo
            </p>
            <p className="mt-1 text-[12px] text-[#252525] dark:text-[#E6E6E6]">
              {balanceImpactMessage}
            </p>
          </div>
        </div>

        {/* Alasan Penghapusan (Wajib) */}
        <Input
          label="Alasan Penghapusan / Pengarsipan *"
          placeholder="Contoh: Salah input, rencana dibatalkan, atau data sudah selesai"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (error && e.target.value.trim().length >= 3) {
              setError('');
            }
          }}
          error={error}
          autoFocus
        />
      </div>
    </Modal>
  );
}
