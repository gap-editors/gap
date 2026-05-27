import { useRef, useCallback, useEffect } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import { useEditorStore } from '@/stores/editor-store';
import { useSettingsStore } from '@/stores/settings-store';
import type { EditorTab } from '@/types/editor';

interface MonacoEditorWrapperProps {
  tab: EditorTab;
}

export function MonacoEditorWrapper({ tab }: MonacoEditorWrapperProps) {
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null);
  const updateTabContent = useEditorStore((s) => s.updateTabContent);
  const settings = useSettingsStore((s) => s.settings.editor);
  const highlightLine = useEditorStore((s) => s.highlightLine);
  const clearHighlightLine = useEditorStore((s) => s.clearHighlightLine);
  const decorationIdsRef = useRef<string[]>([]);
  const initialLineRef = useRef(tab.cursorLine);

  // Apply line highlight decoration
  const applyLineHighlight = useCallback((editor: Parameters<OnMount>[0], monaco: Parameters<OnMount>[1], lineNumber: number) => {
    // Clear previous decorations
    if (decorationIdsRef.current.length > 0) {
      editor.deltaDecorations(decorationIdsRef.current, []);
    }

    // Add new decoration for the highlighted line
    decorationIdsRef.current = editor.deltaDecorations([], [
      {
        range: new monaco.Range(lineNumber, 1, lineNumber, 1),
        options: {
          isWholeLine: true,
          className: 'highlighted-search-line',
          glyphMarginClassName: 'highlighted-search-line-glyph',
        },
      },
    ]);

    // Clear highlight after 2 seconds
    setTimeout(() => {
      clearHighlightLine();
    }, 2000);
  }, [clearHighlightLine]);

  // Handle highlight line changes
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;

    if (highlightLine && highlightLine.tabId === tab.id) {
      const lineNumber = highlightLine.lineNumber;
      editor.revealLineInCenter(lineNumber);
      editor.setPosition({ lineNumber, column: 1 });
      editor.focus();
      applyLineHighlight(editor, monaco, lineNumber);
    }
  }, [highlightLine, tab.id, applyLineHighlight]);

  const handleEditorMount: OnMount = useCallback((editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    // Scroll to initial line if specified
    if (initialLineRef.current > 0) {
      editor.revealLineInCenter(initialLineRef.current + 1);
      editor.setPosition({ lineNumber: initialLineRef.current + 1, column: 1 });
      editor.focus();
      applyLineHighlight(editor, monaco, initialLineRef.current + 1);
    }

    editor.onDidChangeCursorPosition(() => {
      // Could update cursor position in store if needed
    });
  }, [applyLineHighlight]);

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
        cursorSmoothCaretAnimation: 'off',
      }}
      loading={
        <div className="flex items-center justify-center h-full text-muted-foreground">
          <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
        </div>
      }
    />
  );
}
