import { Code2, X } from 'lucide-react';
import { useEditorStore } from '@/stores/editor-store';
import { EditorTabs } from './editor-tabs';
import { MonacoEditorWrapper } from './monaco-editor-wrapper';

export function EditorArea() {
  const { tabs, activeTabId, cancelLoading } = useEditorStore();

  const activeTab = tabs.find((t) => t.id === activeTabId);

  return (
    <div className="flex flex-col h-full bg-background">
      <EditorTabs />

      {activeTab ? (
        activeTab.isLoading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
              <span className="text-sm">Loading {activeTab.fileName}...</span>
            </div>
            <button
              onClick={() => cancelLoading(activeTab.id)}
              className="flex items-center gap-1 px-3 py-1.5 text-xs bg-accent hover:bg-accent/80 rounded transition-colors"
            >
              <X className="w-3 h-3" />
              Cancel
            </button>
          </div>
        ) : (
          <div className="flex-1 min-h-0">
            <MonacoEditorWrapper key={activeTab.id} tab={activeTab} />
          </div>
        )
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
          <Code2 className="w-16 h-16 opacity-20" />
          <p className="text-sm">Open a file to start editing</p>
        </div>
      )}
    </div>
  );
}
