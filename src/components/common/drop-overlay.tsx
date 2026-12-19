import { Upload } from 'lucide-react';

interface DropOverlayProps {
  isDragging: boolean;
}

export function DropOverlay({ isDragging }: DropOverlayProps) {
  if (!isDragging) return null;

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-background/70 backdrop-blur-md animate-in fade-in-0 duration-150">
      <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-primary/50 bg-card/85 px-10 py-8 shadow-2xl shadow-black/30 ring-1 ring-inset ring-white/5 animate-in fade-in-0 zoom-in-95 duration-200">
        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-primary/12 text-primary ring-1 ring-inset ring-primary/20">
          <Upload className="w-6 h-6" strokeWidth={1.8} />
        </div>
        <div className="text-center">
          <p className="text-sm font-semibold tracking-tight text-foreground">Release to upload files</p>
          <p className="mt-1 text-xs text-muted-foreground">Files will be uploaded to the current directory</p>
        </div>
      </div>
    </div>
  );
}
