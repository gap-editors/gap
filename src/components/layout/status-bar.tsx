import { useConnectionStore } from '@/stores/connection-store';
import { useEditorStore } from '@/stores/editor-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useLspStore, retryLsp } from '@/stores/lsp-store';
import { useLayoutStore } from '@/stores/layout-store';
import { useWorkspaceProblems } from '@/hooks/use-problems';
import { countProblems } from '@/lib/problems';
import { Badge } from '@/components/ui/badge';
import { getLanguageLabel } from '@/lib/languages';
import { cn } from '@/lib/utils';
import { CircleX, Save, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';

export function StatusBar() {
  const connectionState = useConnectionStore((s) => s.connectionState);
  const tabs = useEditorStore((s) => s.tabs);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const saveCurrentFile = useEditorStore((s) => s.saveCurrentFile);
  const openProblems = useLayoutStore((s) => s.openProblems);
  const lspEnabled = useSettingsStore((s) => s.settings.languageServer.enabled);
  const lspStatus = useLspStore((s) => s.status);
  const lspError = useLspStore((s) => s.error);
  const lspLabel = useLspStore((s) => s.serverLabel);
  const activeTab = tabs.find((t) => t.id === activeTabId);
  const problems = useWorkspaceProblems();
  const problemCounts = useMemo(() => countProblems(problems), [problems]);
  const showProblems =
    lspEnabled &&
    (lspStatus === 'ready' || lspStatus === 'starting' || lspStatus === 'error' || problemCounts.total > 0);

  const lspTitle =
    lspStatus === 'ready'
      ? `Language Server: ${lspLabel}`
      : lspStatus === 'starting'
        ? `Starting ${lspLabel || 'language server'}...`
        : lspStatus === 'error'
          ? `${lspError ?? 'Language server error'} · click to retry`
          : lspError ?? 'Language Server unavailable';

  return (
    <div className="h-7 bg-sidebar/80 backdrop-blur-md border-t border-border flex items-center px-4 text-[11px] font-medium text-muted-foreground select-none shrink-0 relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-foreground/[0.06] to-transparent" />

      {/* Left: Connection status */}
      <div className="flex items-center gap-3.5">
        {connectionState?.status === 'connected' && (
          <span className="flex items-center gap-1.5 text-emerald-400/90">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_7px_emerald]" />
            <span className="max-w-72 truncate" title={connectionState.currentPath || 'Connected'}>
              {connectionState.currentPath || 'Connected'}
            </span>
          </span>
        )}
        {connectionState?.status === 'connecting' && (
          <span className="flex items-center gap-1.5 text-sky-400">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400 animate-pulse shadow-[0_0_7px_skyblue]" />
            Connecting...
          </span>
        )}
        {connectionState?.status === 'error' && (
          <span className="flex items-center gap-1.5 text-red-400">
            <span className="h-1.5 w-1.5 rounded-full bg-red-400 shadow-[0_0_7px_red]" />
            Connection Error
          </span>
        )}
        {!connectionState && (
          <span className="flex items-center gap-1.5 text-muted-foreground/70">
            <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40" />
            No Connection
          </span>
        )}
        {showProblems && (
          <button
            type="button"
            onClick={openProblems}
            aria-label={`Open Problems panel: ${problemCounts.total} problem${problemCounts.total === 1 ? '' : 's'}`}
            title={`${problemCounts.total} problem${problemCounts.total === 1 ? '' : 's'} (${problemCounts.errors} errors, ${problemCounts.warnings} warnings) · click to open Problems`}
            className="-ml-1 inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 transition-colors hover:bg-accent/50 cursor-pointer"
          >
            <span
              className={cn(
                'inline-flex items-center gap-1',
                problemCounts.errors > 0 ? 'text-red-400' : 'text-muted-foreground/60'
              )}
            >
              <CircleX className="h-3 w-3" />
              <span className="tabular-nums">{problemCounts.errors}</span>
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1',
                problemCounts.warnings > 0 ? 'text-amber-400' : 'text-muted-foreground/60'
              )}
            >
              <TriangleAlert className="h-3 w-3" />
              <span className="tabular-nums">{problemCounts.warnings}</span>
            </span>
          </button>
        )}
      </div>

      <div className="flex-1" />

      {/* Right: LSP status + editor info */}
      <div className="flex items-center gap-3.5">
        {lspEnabled && lspStatus !== 'off' && (
          <button
            type="button"
            onClick={() => {
              if (lspStatus === 'error') retryLsp();
            }}
            title={lspTitle}
            aria-label={lspTitle}
            className={cn(
              'inline-flex h-[18px] items-center gap-1 rounded-md border px-1.5 text-[10px] font-medium tracking-wide transition-colors',
              lspStatus === 'ready' &&
                'border-emerald-500/25 bg-emerald-500/10 text-emerald-400',
              lspStatus === 'starting' &&
                'border-amber-500/25 bg-amber-500/10 text-amber-300',
              lspStatus === 'unsupported' &&
                'border-border/60 bg-secondary/50 text-muted-foreground/70 cursor-default',
              lspStatus === 'error' &&
                'border-red-500/25 bg-red-500/10 text-red-400 cursor-pointer hover:bg-red-500/15'
            )}
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                lspStatus === 'ready' && 'bg-emerald-400',
                lspStatus === 'starting' && 'bg-amber-400 animate-pulse',
                lspStatus === 'unsupported' && 'bg-muted-foreground/40',
                lspStatus === 'error' && 'bg-red-400'
              )}
            />
            LSP
          </button>
        )}

        {activeTab && !activeTab.isLoading ? (
          <>
            {activeTab.language && (
              <Badge variant="secondary" className="h-[18px] text-[10px] px-1.5 py-0 rounded-md font-medium tracking-[-0.005em]">
                {getLanguageLabel(activeTab.language)}
              </Badge>
            )}
            {activeTab.isModified && (
              <span className="text-primary">Modified</span>
            )}
            {activeTab.isReadOnly && (
              <span className="text-amber-400">Read Only</span>
            )}
            <span className="tabular-nums text-muted-foreground/70">
              Ln {activeTab.cursorLine + 1}, Col {activeTab.cursorColumn + 1}
            </span>
            <span className="text-muted-foreground/70">UTF-8</span>
            {!activeTab.isReadOnly && (
              <button
                onClick={saveCurrentFile}
                className="p-1 rounded hover:text-foreground hover:bg-accent active:scale-90"
                title="Save (Cmd+S)"
              >
                <Save className="w-3 h-3" />
              </button>
            )}
          </>
        ) : (
          <span className="text-muted-foreground/70">UTF-8</span>
        )}
      </div>
    </div>
  );
}
