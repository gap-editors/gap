import { useConnectionStore } from '@/stores/connection-store';
import { useLayoutStore } from '@/stores/layout-store';
import { cn } from '@/lib/utils';

export function StatusBar() {
  const connectionState = useConnectionStore((s) => s.connectionState);
  const showStatusBar = true;

  if (!showStatusBar) return null;

  return (
    <div className="h-7 bg-zinc-950 border-t border-border flex items-center px-3 text-xs text-muted-foreground select-none shrink-0">
      <div className="flex items-center gap-3">
        {connectionState?.status === 'connected' && (
          <>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-green-500" />
              Connected
            </span>
            {connectionState.currentPath && (
              <span className="text-muted-foreground/60">
                {connectionState.currentPath}
              </span>
            )}
          </>
        )}
        {connectionState?.status === 'connecting' && (
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
            Connecting...
          </span>
        )}
        {connectionState?.status === 'error' && (
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-500" />
            Error
          </span>
        )}
        {!connectionState && (
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-zinc-600" />
            No Connection
          </span>
        )}
      </div>
      <div className="flex-1" />
      <div className="flex items-center gap-3">
        <span>UTF-8</span>
      </div>
    </div>
  );
}
