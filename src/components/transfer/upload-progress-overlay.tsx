import { useEffect, useState } from 'react';
import { Upload, Download, X, Loader2, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { useFileTransferStore } from '@/stores/file-transfer-store';
import { Progress } from '@/components/ui/progress';
import { formatBytes, getTransferSpeed } from '@/types/file';
import { cn } from '@/lib/utils';

export function UploadProgressOverlay() {
  const { transfers, cancelTransfer, removeTransfer } = useFileTransferStore();
  const [now, setNow] = useState(() => Date.now());

  // Tick while completed transfers are still visible, then prune them so the overlay auto-dismisses.
  useEffect(() => {
    const hasCompleted = transfers.some((t) => t.status === 'completed');
    if (!hasCompleted) return;

    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      const expired = useFileTransferStore
        .getState()
        .transfers.filter(
          (tr) =>
            tr.status === 'completed' &&
            tr.completedAt &&
            t - new Date(tr.completedAt).getTime() >= 5000
        );
      if (expired.length > 0) {
        expired.forEach((tr) => useFileTransferStore.getState().removeTransfer(tr.id));
      }
    }, 500);

    return () => window.clearInterval(id);
  }, [transfers]);

  // Only show active/failed transfers and recently completed ones
  const visibleTransfers = transfers.filter(
    (t) =>
      t.status === 'inProgress' ||
      t.status === 'pending' ||
      (t.status === 'completed' &&
        t.completedAt &&
        now - new Date(t.completedAt).getTime() < 5000) ||
      t.status === 'failed'
  );

  if (visibleTransfers.length === 0) return null;

  return (
    <div className="absolute bottom-10 right-4 z-50 flex flex-col gap-2 w-80 pointer-events-none">
      {visibleTransfers.map((transfer) => {
        const isActive = transfer.status === 'inProgress' || transfer.status === 'pending';
        const percent =
          transfer.totalBytes > 0
            ? Math.min(100, Math.round((transfer.transferredBytes / transfer.totalBytes) * 100))
            : 0;
        const StatusIcon =
          transfer.status === 'completed'
            ? CheckCircle2
            : transfer.status === 'failed'
            ? XCircle
            : transfer.status === 'pending'
            ? Clock
            : Loader2;

        return (
          <div
            key={transfer.id}
            className="pointer-events-auto bg-popover/95 backdrop-blur-xl border border-border/80 rounded-xl p-3 shadow-2xl shadow-black/35 ring-1 ring-inset ring-white/5 animate-in fade-in-0 slide-in-from-bottom-2 duration-200"
          >
            <div className="flex items-start gap-2.5">
              <div
                className={cn(
                  'grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1 ring-inset',
                  transfer.direction === 'upload'
                    ? 'bg-primary/10 text-primary ring-primary/15'
                    : 'bg-emerald-500/10 text-emerald-400 ring-emerald-500/15'
                )}
              >
                {transfer.direction === 'upload' ? (
                  <Upload className="w-3.5 h-3.5" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium truncate flex-1" title={transfer.remotePath}>
                    {transfer.remotePath.split('/').pop()}
                  </span>
                  <StatusIcon
                    className={cn(
                      'w-3 h-3 shrink-0',
                      transfer.status === 'completed' && 'text-emerald-400',
                      transfer.status === 'failed' && 'text-red-400',
                      transfer.status === 'pending' && 'text-muted-foreground',
                      transfer.status === 'inProgress' && 'text-primary animate-spin'
                    )}
                  />
                </div>
                <div
                  className="text-[10px] text-muted-foreground/80 mt-0.5 truncate tabular-nums"
                  title={getStatusText(transfer)}
                >
                  {getStatusText(transfer)}
                </div>
                {isActive && (
                  <Progress value={percent} className="mt-2 [&_[data-slot=progress-track]]:h-1" />
                )}
              </div>
              <div className="flex items-center gap-0.5 shrink-0 -mr-1 -mt-1">
                {isActive ? (
                  <button
                    type="button"
                    onClick={() => cancelTransfer(transfer.id)}
                    className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                    title="Cancel transfer"
                    aria-label="Cancel transfer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => removeTransfer(transfer.id)}
                    className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                    title="Dismiss"
                    aria-label="Dismiss notification"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function getStatusText(transfer: import('@/types/file').FileTransfer): string {
  switch (transfer.status) {
    case 'pending':
      return 'Waiting...';
    case 'inProgress': {
      const progress = transfer.totalBytes > 0
        ? Math.round((transfer.transferredBytes / transfer.totalBytes) * 100)
        : 0;
      const speed = getTransferSpeed(transfer.transferredBytes, transfer.startedAt);
      return `${formatBytes(transfer.transferredBytes)} / ${formatBytes(transfer.totalBytes)} (${progress}%) - ${speed}`;
    }
    case 'completed':
      return `Completed - ${formatBytes(transfer.totalBytes)}`;
    case 'failed':
      return transfer.error ?? 'Failed';
    case 'cancelled':
      return 'Cancelled';
  }
}
