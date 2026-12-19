import { Code2, X, FolderOpen } from 'lucide-react';
import { useEditorStore } from '@/stores/editor-store';
import { EditorTabs } from './editor-tabs';
import { MonacoEditorWrapper } from './monaco-editor-wrapper';

export function EditorArea() {
  const tabs = useEditorStore((s) => s.tabs);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const cancelLoading = useEditorStore((s) => s.cancelLoading);

  const activeTab = tabs.find((t) => t.id === activeTabId);

  return (
    <div className="flex flex-col h-full bg-background relative">
      <EditorTabs />

      {activeTab ? (
        activeTab.isLoading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 text-muted-foreground">
            <div className="relative grid h-11 w-11 place-items-center">
              <div className="absolute inset-0 rounded-full border-2 border-primary/15" />
              <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-primary animate-spin" />
              <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_10px_var(--glow)]" />
            </div>
            <span className="text-[13px] font-medium tracking-tight">Loading {activeTab.fileName}...</span>
            <button
              onClick={() => cancelLoading(activeTab.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-md bg-secondary hover:bg-accent text-muted-foreground hover:text-foreground active:scale-95"
            >
              <X className="w-3 h-3" />
              Cancel
            </button>
          </div>
        ) : (
          <div key={activeTab.id} className="flex-1 min-h-0 animate-editor-in">
            <MonacoEditorWrapper tab={activeTab} />
          </div>
        )
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center relative overflow-hidden">
          {/* Ambient accent glow */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(45% 38% at 50% 44%, var(--selection) 0%, transparent 72%)',
            }}
          />

          <div className="relative flex flex-col items-center text-center max-w-xs px-6">
            <div className="grid h-16 w-16 place-items-center rounded-[18px] border border-border/70 bg-gradient-to-br from-secondary/90 to-card text-primary shadow-[0_12px_40px_-16px_var(--glow),inset_0_1px_0_rgba(255,255,255,0.06)]">
              <Code2 className="w-7 h-7" strokeWidth={1.5} />
            </div>
            <h2 className="mt-6 text-[15px] font-semibold tracking-[-0.015em] text-foreground">
              A quiet canvas
            </h2>
            <p className="mt-2 max-w-[270px] text-xs leading-[1.7] text-muted-foreground/80">
              Connect to a server and open a file from the explorer to begin editing.
            </p>
            <div className="mt-6 flex items-center gap-1.5 rounded-full border border-border/60 bg-secondary/40 px-3.5 py-1.5 text-[11px] tracking-[-0.005em] text-muted-foreground/75">
              <FolderOpen className="w-3 h-3" />
              <span>Start from the Explorer</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
