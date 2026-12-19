import { useConnectionStore } from '@/stores/connection-store';
import { useEditorStore } from '@/stores/editor-store';
import { Badge } from '@/components/ui/badge';
import { getLanguageLabel } from '@/lib/languages';
import { Save } from 'lucide-react';

export function StatusBar() {
  const connectionState = useConnectionStore((s) => s.connectionState);
  const tabs = useEditorStore((s) => s.tabs);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const saveCurrentFile = useEditorStore((s) => s.saveCurrentFile);
  const activeTab = tabs.find((t) => t.id === activeTabId);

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
      </div>

      <div className="flex-1" />

      {/* Right: Editor info */}
      {activeTab && !activeTab.isLoading ? (
        <div className="flex items-center gap-3.5">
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
        </div>
      ) : (
        <span className="text-muted-foreground/70">UTF-8</span>
      )}
    </div>
  );
}
