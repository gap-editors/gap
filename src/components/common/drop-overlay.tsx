import { Upload } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DropOverlayProps {
  isDragging: boolean;
}

export function DropOverlay({ isDragging }: DropOverlayProps) {
  if (!isDragging) return null;

  return (
    <div className="absolute inset-0 z-40 bg-background/80 backdrop-blur-sm flex items-center justify-center">
      <div className="flex flex-col items-center gap-3 p-8 border-2 border-dashed border-blue-500/50 rounded-xl">
        <Upload className="w-12 h-12 text-blue-400" />
        <p className="text-sm text-foreground font-medium">Release to upload files</p>
        <p className="text-xs text-muted-foreground">Files will be uploaded to the current directory</p>
      </div>
    </div>
  );
}
