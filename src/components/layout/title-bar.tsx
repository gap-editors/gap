import { useConnectionStore } from '@/stores/connection-store';
import { Terminal, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useLayoutStore } from '@/stores/layout-store';
import { cn, modKeyLabel } from '@/lib/utils';

export function TitleBar() {
  const connectionState = useConnectionStore((s) => s.connectionState);
  const savedConnections = useConnectionStore((s) => s.savedConnections);
  const { toggleSidebar, toggleTerminal, toggleOutline, sidebarVisible, outlineVisible } = useLayoutStore();

  const connectionLabel = connectionState
    ? savedConnections.find((c) => c.id === connectionState.connectionId)?.name ?? connectionState.connectionId
    : '';

  return (
    <div
      className="group/title h-11 bg-sidebar/70 backdrop-blur-xl border-b border-border flex items-center px-4 select-none shrink-0 relative"
      data-tauri-drag-region
    >
      {/* Subtle top highlight */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-foreground/[0.07] to-transparent"
        data-tauri-drag-region
      />

      <div className="flex items-center gap-2.5" data-tauri-drag-region>
        {/* Brand mark */}
        <div
          className="relative grid h-6 w-6 place-items-center rounded-[7px] bg-gradient-to-br from-primary to-primary/55 text-primary-foreground shadow-[0_2px_12px_-3px_var(--glow)] ring-1 ring-inset ring-white/10"
          data-tauri-drag-region
        >
          <span className="text-[13px] font-bold leading-none tracking-tighter" data-tauri-drag-region>
            G
          </span>
        </div>
        <span className="text-[13px] font-semibold tracking-tight text-foreground" data-tauri-drag-region>
          Gap
        </span>
        <span className="h-3 w-px bg-border" data-tauri-drag-region />
        <span className="text-[11px] font-medium tracking-wide text-muted-foreground/80" data-tauri-drag-region>
          Remote SSH Editor
        </span>
      </div>

      <div className="flex-1" data-tauri-drag-region />

      {connectionState?.status === 'connected' && (
        <div className="flex items-center gap-2 rounded-full border border-border/60 bg-secondary/50 px-2.5 py-1 mr-3 text-[11px] font-medium text-muted-foreground">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-40" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_emerald]" />
          </span>
          <span className="max-w-48 truncate" title={connectionLabel}>{connectionLabel}</span>
        </div>
      )}

      <div className="flex items-center gap-0.5 rounded-lg bg-background/40 p-0.5 ring-1 ring-inset ring-border/40">
        <button
          onClick={toggleSidebar}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent hover:shadow-sm active:scale-95"
          title={sidebarVisible ? `Hide Sidebar (${modKeyLabel()}B)` : `Show Sidebar (${modKeyLabel()}B)`}
          aria-label={sidebarVisible ? 'Hide Sidebar' : 'Show Sidebar'}
        >
          {sidebarVisible ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
        </button>
        <button
          onClick={toggleTerminal}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent hover:shadow-sm active:scale-95"
          title={`Toggle Terminal (${modKeyLabel()}J)`}
          aria-label="Toggle Terminal"
        >
          <Terminal className="w-4 h-4" />
        </button>
        <span className="mx-0.5 h-4 w-px bg-border/70" aria-hidden="true" />
        <button
          onClick={toggleOutline}
          className={cn(
            'p-1.5 rounded-md transition-all hover:bg-accent hover:shadow-sm active:scale-95',
            outlineVisible
              ? 'bg-accent/70 text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          )}
          title={outlineVisible ? 'Hide Outline' : 'Show Outline'}
          aria-label={outlineVisible ? 'Hide Outline' : 'Show Outline'}
          aria-pressed={outlineVisible}
        >
          {outlineVisible ? (
            <PanelRightClose className="w-4 h-4" />
          ) : (
            <PanelRightOpen className="w-4 h-4" />
          )}
        </button>
      </div>
    </div>
  );
}
