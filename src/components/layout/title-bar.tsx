import { useConnectionStore } from '@/stores/connection-store';
import { cn } from '@/lib/utils';
import { Terminal, Folder } from 'lucide-react';
import { useLayoutStore } from '@/stores/layout-store';

export function TitleBar() {
  const connectionState = useConnectionStore((s) => s.connectionState);
  const { toggleSidebar, toggleTerminal } = useLayoutStore();

  return (
    <div
      className="h-10 bg-zinc-950 border-b border-border flex items-center px-3 select-none shrink-0"
      data-tauri-drag-region
    >
      <div className="flex items-center gap-2" data-tauri-drag-region>
        <span className="text-sm font-semibold text-foreground">Gap</span>
        <span className="text-xs text-muted-foreground">Remote SSH Editor</span>
      </div>

      <div className="flex-1" data-tauri-drag-region />

      {connectionState?.status === 'connected' && (
        <div className="flex items-center gap-1.5 mr-3">
          <span className="w-2 h-2 rounded-full bg-green-500" />
          <span className="text-xs text-muted-foreground">
            {connectionState.connectionId}
          </span>
        </div>
      )}

      <div className="flex items-center gap-0.5">
        <button
          onClick={toggleSidebar}
          className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-accent rounded transition-colors"
          title="Toggle Sidebar"
        >
          <Folder className="w-4 h-4" />
        </button>
        <button
          onClick={toggleTerminal}
          className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-accent rounded transition-colors"
          title="Toggle Terminal"
        >
          <Terminal className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
