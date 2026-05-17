import { useRef, useEffect, useCallback } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import { useEditorStore } from '@/stores/editor-store';
import { useSettingsStore } from '@/stores/settings-store';
import type { EditorTab } from '@/types/editor';

interface MonacoEditorWrapperProps {
  tab: EditorTab;
}

export function MonacoEditorWrapper({ tab }: MonacoEditorWrapperProps) {
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const updateTabContent = useEditorStore((s) => s.updateTabContent);
  const settings = useSettingsStore((s) => s.settings.editor);

  const handleEditorMount: OnMount = useCallback((editor) => {
    editorRef.current = editor;

    editor.onDidChangeCursorPosition((e) => {
      // Could update cursor position in store if needed
    });
  }, []);

  const handleChange = useCallback(
    (value: string | undefined) => {
      if (value !== undefined) {
        updateTabContent(tab.id, value);
      }
    },
    [tab.id, updateTabContent]
  );

  if (tab.isLoading) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
          <span className="text-sm">Loading file...</span>
        </div>
      </div>
    );
  }

  return (
    <Editor
      height="100%"
      language={tab.language || 'plaintext'}
      theme="vs-dark"
      value={tab.content ?? ''}
      onChange={handleChange}
      onMount={handleEditorMount}
      options={{
        fontSize: settings.fontSize,
        fontFamily: settings.fontFamily,
        fontWeight: String(settings.fontWeight) as any,
        lineNumbers: settings.showLineNumbers ? 'on' : 'off',
        wordWrap: settings.wordWrap ? 'on' : 'off',
        tabSize: settings.tabSize,
        insertSpaces: settings.useSpaces,
        autoIndent: settings.autoIndent ? 'full' : 'none',
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        automaticLayout: true,
        readOnly: tab.isReadOnly,
        renderLineHighlight: 'line',
        bracketPairColorization: { enabled: true },
        padding: { top: 8 },
        smoothScrolling: true,
        cursorBlinking: 'smooth',
        cursorSmoothCaretAnimation: 'on',
      }}
      loading={
        <div className="flex items-center justify-center h-full text-muted-foreground">
          <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
        </div>
      }
    />
  );
}
