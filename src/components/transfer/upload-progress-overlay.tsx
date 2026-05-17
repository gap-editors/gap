import { Upload, Download, Check, X, AlertCircle, Ban } from 'lucide-react';
import { useFileTransferStore } from '@/stores/file-transfer-store';
import { Progress } from '@/components/ui/progress';
import { formatBytes, getTransferSpeed } from '@/types/file';
import { cn } from '@/lib/utils';

export function UploadProgressOverlay() {
  const { transfers, cancelTransfer, removeTransfer } = useFileTransferStore();

  // Only show active/completed transfers (hide old completed after a while)
  const visibleTransfers = transfers.filter(
    (t) =>
      t.status === 'inProgress' ||
      t.status === 'pending' ||
      (t.status === 'completed' && t.completedAt && Date.now() - new Date(t.completedAt).getTime() < 5000) ||
      t.status === 'failed'
  );

  if (visibleTransfers.length === 0) return null;

  return (
    <div className="absolute bottom-10 right-4 z-50 flex flex-col gap-2 w-72">
      {visibleTransfers.map((transfer) => (
        <div
          key={transfer.id}
          className="bg-card border border-border rounded-lg p-3 shadow-lg"
        >
          <div className="flex items-start gap-2">
            {transfer.direction === 'upload' ? (
              <Upload className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            ) : (
              <Download className="w-4 h-4 text-green-400 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 min-w-0">
              <div className="text-xs font-medium truncate">
                {transfer.remotePath.split('/').pop()}
              </div>
              <div className="text-[10px] text-muted-foreground mt-0.5">
                {getStatusText(transfer)}
              </div>
              {(transfer.status === 'inProgress' || transfer.status === 'pending') && (
                <Progress
                  value={transfer.totalBytes > 0 ? (transfer.transferredBytes / transfer.totalBytes) * 100 : 0}
                  className="h-1 mt-1.5"
                />
              )}
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              {(transfer.status === 'inProgress' || transfer.status === 'pending') && (
                <button
                  onClick={() => cancelTransfer(transfer.id)}
                  className="p-0.5 text-muted-foreground hover:text-foreground rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              {(transfer.status === 'completed' || transfer.status === 'failed' || transfer.status === 'cancelled') && (
                <button
                  onClick={() => removeTransfer(transfer.id)}
                  className="p-0.5 text-muted-foreground hover:text-foreground rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      ))}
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
