import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '../ui/Button';

interface DatabaseErrorBannerProps {
  message: string | null;
  loading?: boolean;
  onRetry: () => void | Promise<void>;
}

export function DatabaseErrorBanner({
  message,
  loading = false,
  onRetry,
}: DatabaseErrorBannerProps) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="flex flex-col justify-between gap-3 rounded-[2px] border border-[#D44C47]/40 bg-[#D44C47]/10 px-4 py-3 text-[13px] sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D44C47]" aria-hidden="true" />
        <div>
          <p className="font-semibold text-[#252525] dark:text-[#E6E6E6]">
            Koneksi Database MySQL Bermasalah
          </p>
          <p className="mt-0.5 text-[12px] text-[#787774] dark:text-[#9B9B9B]">{message}</p>
        </div>
      </div>
      <Button
        variant="secondary"
        size="sm"
        disabled={loading}
        onClick={() => void onRetry()}
        className="shrink-0"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        {loading ? 'Memuat...' : 'Coba Lagi'}
      </Button>
    </div>
  );
}
