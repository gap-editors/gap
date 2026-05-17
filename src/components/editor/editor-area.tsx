import { Code2, Save } from 'lucide-react';
import { useEditorStore } from '@/stores/editor-store';
import { useSettingsStore } from '@/stores/settings-store';
import { EditorTabs } from './editor-tabs';
import { MonacoEditorWrapper } from './monaco-editor-wrapper';
import { Badge } from '@/components/ui/badge';

export function EditorArea() {
  const { tabs, activeTabId, saveCurrentFile } = useEditorStore();
  const settings = useSettingsStore((s) => s.settings.editor);

  const activeTab = tabs.find((t) => t.id === activeTabId);

  return (
    <div className="flex flex-col h-full bg-background">
      <EditorTabs />

      {activeTab ? (
        <div className="flex-1 min-h-0">
          <MonacoEditorWrapper key={activeTab.id} tab={activeTab} />
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
          <Code2 className="w-16 h-16 opacity-20" />
          <p className="text-sm">Open a file to start editing</p>
        </div>
      )}

      {activeTab && (
        <div className="h-6 bg-zinc-950 border-t border-border flex items-center px-3 text-xs text-muted-foreground shrink-0 gap-3">
          {activeTab.language && (
            <Badge variant="secondary" className="h-4 text-[10px] px-1.5 py-0">
              {activeTab.language}
            </Badge>
          )}
          {activeTab.isModified && (
            <span className="text-blue-400">Modified</span>
          )}
          <div className="flex-1" />
          <span>Ln {activeTab.cursorLine + 1}, Col {activeTab.cursorColumn + 1}</span>
          <span>UTF-8</span>
          <button
            onClick={saveCurrentFile}
            className="p-0.5 hover:text-foreground transition-colors"
            title="Save (Cmd+S)"
          >
            <Save className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}
