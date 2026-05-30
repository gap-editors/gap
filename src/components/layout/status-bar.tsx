import { useConnectionStore } from '@/stores/connection-store';
import { useEditorStore } from '@/stores/editor-store';
import { Badge } from '@/components/ui/badge';
import { Save } from 'lucide-react';

export function StatusBar() {
  const connectionState = useConnectionStore((s) => s.connectionState);
  const { tabs, activeTabId, saveCurrentFile } = useEditorStore();
  const activeTab = tabs.find((t) => t.id === activeTabId);

  return (
    <div className="h-6 bg-background border-t border-border flex items-center px-3 text-xs text-muted-foreground select-none shrink-0">
      {/* Left: Connection status */}
      <div className="flex items-center gap-3">
        {connectionState?.status === 'connected' && (
          <>
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
              {connectionState.currentPath || 'Connected'}
            </span>
          </>
        )}
        {connectionState?.status === 'connecting' && (
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
            Connecting...
          </span>
        )}
        {connectionState?.status === 'error' && (
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
            Connection Error
          </span>
        )}
        {!connectionState && (
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50" />
            No Connection
          </span>
        )}
      </div>

      <div className="flex-1" />

      {/* Right: Editor info */}
      {activeTab && !activeTab.isLoading && (
        <div className="flex items-center gap-3">
          {activeTab.language && (
            <Badge variant="secondary" className="h-4 text-[10px] px-1.5 py-0">
              {activeTab.language}
            </Badge>
          )}
          {activeTab.isModified && (
            <span className="text-primary">Modified</span>
          )}
          {activeTab.isReadOnly && (
            <span className="text-yellow-500">Read Only</span>
          )}
          <span className="text-muted-foreground/60">
            Ln {activeTab.cursorLine + 1}, Col {activeTab.cursorColumn + 1}
          </span>
          <span>UTF-8</span>
          {!activeTab.isReadOnly && (
            <button
              onClick={saveCurrentFile}
              className="p-0.5 hover:text-foreground transition-colors"
              title="Save (Cmd+S)"
            >
              <Save className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {!activeTab && (
        <span>UTF-8</span>
      )}
    </div>
  );
}
