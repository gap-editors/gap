import { useRef, useCallback, useEffect, useState } from 'react';
import Editor, { type BeforeMount, type OnMount } from '@monaco-editor/react';
import { useEditorStore } from '@/stores/editor-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useLayoutStore } from '@/stores/layout-store';
import { useSearchStore } from '@/stores/search-store';
import { getLspClient, useLspStore } from '@/stores/lsp-store';
import { configureMonaco } from '@/lib/monaco-setup';
import { resolveMonacoTheme } from '@/lib/editor-themes';
import { clearActiveEditor, revealInEditor, setActiveEditor } from '@/lib/editor-bridge';
import {
  extractDefinitionTargets,
  fileUriToPath,
  formatHoverMarkdown,
  lspCompletionKindToMonaco,
  lspDocumentationText,
  lspLanguageId,
  lspSeverityToMonaco,
  normalizeCompletionItems,
  pathToFileUri,
} from '@/lib/lsp-client';
import type { EditorTab } from '@/types/editor';
import type * as Monaco from 'monaco-editor';

// Resolve themeMode to effective dark/light, listening for system changes
function useEffectiveTheme(): 'dark' | 'light' {
  const themeMode = useSettingsStore((s) => s.settings.theme.themeMode);
  const [resolved, setResolved] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    if (themeMode === 'system') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return themeMode;
  });

  useEffect(() => {
    if (themeMode !== 'system') {
      setResolved(themeMode);
      return;
    }

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setResolved(mq.matches ? 'dark' : 'light');

    const handler = (e: MediaQueryListEvent) => setResolved(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [themeMode]);

  return resolved;
}

// Panel index for search panel
const SEARCH_PANEL_INDEX = 1;

interface MonacoEditorWrapperProps {
  tab: EditorTab;
}

export function MonacoEditorWrapper({ tab }: MonacoEditorWrapperProps) {
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null);
  const updateTabContent = useEditorStore((s) => s.updateTabContent);
  const updateCursorPosition = useEditorStore((s) => s.updateCursorPosition);
  const settings = useSettingsStore((s) => s.settings.editor);
  const editorTheme = useSettingsStore((s) => s.settings.theme.editorTheme);
  const activePanel = useLayoutStore((s) => s.activePanel);
  const searchHighlight = useSearchStore((s) => s.searchHighlight);
  const setSearchHighlight = useSearchStore((s) => s.setSearchHighlight);
  const lspReady = useLspStore((s) => s.status === 'ready');
  const decorationIdsRef = useRef<string[]>([]);
  const initialLineRef = useRef(tab.cursorLine);
  const [editorReady, setEditorReady] = useState(false);
  const effectiveTheme = useEffectiveTheme();

  const lspUri = pathToFileUri(tab.filePath);
  const lspOpenUriRef = useRef<string | null>(null);
  const lspLastSentRef = useRef('');
  const lspChangeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear or apply decorations based on active panel and search highlight
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco || !editorReady) return;

    // Always clear previous decorations first
    if (decorationIdsRef.current.length > 0) {
      editor.deltaDecorations(decorationIdsRef.current, []);
      decorationIdsRef.current = [];
    }

    // Only apply highlight when on search panel and we have a highlight to show
    if (activePanel === SEARCH_PANEL_INDEX && searchHighlight && searchHighlight.tabId === tab.id) {
      const lineNumber = searchHighlight.lineNumber;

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
    }
  }, [activePanel, searchHighlight, tab.id, editorReady]);

  // Handle scrolling and focus when highlight changes
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !editorReady) return;

    if (searchHighlight && searchHighlight.tabId === tab.id && activePanel === SEARCH_PANEL_INDEX) {
      const lineNumber = searchHighlight.lineNumber;
      editor.revealLineInCenter(lineNumber);
      editor.setPosition({ lineNumber, column: 1 });
      editor.focus();

      // Clear highlight after 3 seconds
      const timer = setTimeout(() => {
        setSearchHighlight(null);
      }, 3000);

      return () => clearTimeout(timer);
    }
  }, [searchHighlight, tab.id, activePanel, editorReady, setSearchHighlight]);

  // Detach the editor bridge when this editor unmounts (e.g. switching tabs).
  useEffect(() => {
    return () => {
      const instance = editorRef.current;
      if (instance) clearActiveEditor(instance);
    };
  }, []);

  // ---- Optional Language Server integration ----

  const goToDefinitionAt = useCallback(
    async (position: { lineNumber: number; column: number }) => {
      const editor = editorRef.current;
      if (!editor) return;
      const client = getLspClient();
      if (!client) return;
      try {
        const result = await client.definition(
          lspUri,
          position.lineNumber - 1,
          position.column - 1
        );
        const targets = extractDefinitionTargets(result);
        if (targets.length === 0) return;
        const target = targets[0];
        const targetPath = fileUriToPath(target.uri);
        if (targetPath === tab.filePath) {
          revealInEditor(target.line, target.character);
          return;
        }
        // Cross-file jump: load through Gap so local/workspace tab state stays in sync.
        const targetName = targetPath.split('/').pop() || targetPath;
        await useEditorStore.getState().openRemoteFile(targetPath, targetName, target.line + 1);
      } catch {
        // Server unavailable or no definition; stay in the editor.
      }
    },
    [lspUri, tab.filePath]
  );

  // Open the document in the language server and bridge diagnostics/hover/completion.
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const client = lspReady ? getLspClient() : null;
    if (!editor || !monaco || !editorReady || !client) return;
    const model = editor.getModel();
    if (!model) return;

    const uri = lspUri;
    lspOpenUriRef.current = uri;
    client.didOpen(uri, lspLanguageId(tab.language || 'plaintext', tab.fileName), model.getValue());
    lspLastSentRef.current = model.getValue();

    const disposeDiagnostics = client.onDiagnostics((params) => {
      if (params.uri !== uri && fileUriToPath(params.uri) !== fileUriToPath(uri)) return;
      const markers = params.diagnostics.map((diagnostic) => ({
        severity: lspSeverityToMonaco(diagnostic.severity),
        message: diagnostic.message,
        source: diagnostic.source ?? 'LSP',
        code: diagnostic.code !== undefined ? String(diagnostic.code) : undefined,
        startLineNumber: diagnostic.range.start.line + 1,
        startColumn: diagnostic.range.start.character + 1,
        endLineNumber: diagnostic.range.end.line + 1,
        endColumn: diagnostic.range.end.character + 1,
      }));
      monaco.editor.setModelMarkers(model, 'lsp', markers);
    });

    const providerDisposables: Array<{ dispose: () => void }> = [];
    const language = tab.language;
    if (language) {
      providerDisposables.push(
        monaco.languages.registerHoverProvider(language, {
          provideHover: async (targetModel: Monaco.editor.ITextModel, position: Monaco.Position) => {
            const activeClient = getLspClient();
            if (!activeClient || targetModel !== model) return null;
            try {
              const result = (await activeClient.hover(
                uri,
                position.lineNumber - 1,
                position.column - 1
              )) as {
                contents?: unknown;
                range?: {
                  start: { line: number; character: number };
                  end: { line: number; character: number };
                };
              } | null;
              if (!result || !result.contents) return null;
              const value = formatHoverMarkdown(result.contents);
              if (!value) return null;
              const range = result.range
                ? {
                    startLineNumber: result.range.start.line + 1,
                    startColumn: result.range.start.character + 1,
                    endLineNumber: result.range.end.line + 1,
                    endColumn: result.range.end.character + 1,
                  }
                : undefined;
              return { contents: [{ value }], range };
            } catch {
              return null;
            }
          },
        })
      );
      providerDisposables.push(
        monaco.languages.registerCompletionItemProvider(language, {
          triggerCharacters: ['.', ':', '>', '<', '/', '@', '"', "'"],
          provideCompletionItems: async (targetModel: Monaco.editor.ITextModel, position: Monaco.Position) => {
            const activeClient = getLspClient();
            if (!activeClient || targetModel !== model) return { suggestions: [] };
            try {
              const result = await activeClient.completion(
                uri,
                position.lineNumber - 1,
                position.column - 1
              );
              const items = normalizeCompletionItems(result);
              const word = targetModel.getWordUntilPosition(position);
              const defaultRange = {
                startLineNumber: position.lineNumber,
                endLineNumber: position.lineNumber,
                startColumn: word.startColumn,
                endColumn: word.endColumn,
              };
              return {
                suggestions: items.map((item) => {
                  const editRange =
                    item.textEdit?.range ?? item.textEdit?.replace ?? item.textEdit?.insert;
                  const range = editRange
                    ? {
                        startLineNumber: editRange.start.line + 1,
                        startColumn: editRange.start.character + 1,
                        endLineNumber: editRange.end.line + 1,
                        endColumn: editRange.end.character + 1,
                      }
                    : defaultRange;
                  const isSnippet = item.insertTextFormat === 2 || item.kind === 15;
                  return {
                    label: item.label,
                    kind: lspCompletionKindToMonaco(item.kind) as never,
                    detail: item.detail,
                    documentation: lspDocumentationText(item.documentation),
                    insertText: item.textEdit?.newText ?? item.insertText ?? item.label,
                    insertTextRules: isSnippet
                      ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
                      : undefined,
                    sortText: item.sortText,
                    filterText: item.filterText,
                    range,
                  };
                }),
              };
            } catch {
              return { suggestions: [] };
            }
          },
        })
      );
    }

    return () => {
      lspOpenUriRef.current = null;
      if (lspChangeTimerRef.current) {
        clearTimeout(lspChangeTimerRef.current);
        lspChangeTimerRef.current = null;
      }
      disposeDiagnostics();
      for (const disposable of providerDisposables) disposable.dispose();
      client.didClose(uri);
      if (editorRef.current?.getModel() === model) {
        monaco.editor.setModelMarkers(model, 'lsp', []);
      }
    };
  }, [lspReady, editorReady, lspUri, tab.language, tab.fileName]);

  // Debounced didChange notifications while the document is open in the server.
  useEffect(() => {
    if (!lspReady || !editorReady) return;
    const content = tab.content ?? '';
    if (lspOpenUriRef.current !== lspUri || content === lspLastSentRef.current) return;
    if (lspChangeTimerRef.current) clearTimeout(lspChangeTimerRef.current);
    lspChangeTimerRef.current = setTimeout(() => {
      lspChangeTimerRef.current = null;
      if (lspOpenUriRef.current !== lspUri) return;
      const client = getLspClient();
      if (!client) return;
      client.didChange(lspUri, content);
      lspLastSentRef.current = content;
    }, 300);
    return () => {
      if (lspChangeTimerRef.current) {
        clearTimeout(lspChangeTimerRef.current);
        lspChangeTimerRef.current = null;
      }
    };
  }, [tab.content, lspReady, editorReady, lspUri]);

  const handleEditorMount: OnMount = useCallback((editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    setActiveEditor(editor);
    setEditorReady(true);

    // Scroll to initial line if specified
    if (initialLineRef.current > 0) {
      const lineNumber = initialLineRef.current + 1;
      editor.revealLineInCenter(lineNumber);
      editor.setPosition({ lineNumber, column: 1 });
      editor.focus();

      // Apply initial highlight only if on search panel
      if (activePanel === SEARCH_PANEL_INDEX) {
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

        // Clear after 3 seconds
        setTimeout(() => {
          setSearchHighlight(null);
        }, 3000);
      }
    }

    editor.onDidChangeCursorPosition((e) => {
      // Monaco positions are 1-based; the store keeps 0-based values.
      updateCursorPosition(tab.id, e.position.lineNumber - 1, e.position.column - 1);
    });

    // Optional LSP go-to-definition (F12 / context menu / Cmd-or-Ctrl + click).
    editor.addAction({
      id: 'gap.goToDefinition',
      label: 'Go to Definition (Language Server)',
      contextMenuGroupId: 'navigation',
      contextMenuOrder: 1.5,
      keybindings: [monaco.KeyCode.F12],
      run: () => {
        if (useLspStore.getState().status !== 'ready') return;
        const position = editor.getPosition();
        if (position) void goToDefinitionAt(position);
      },
    });

    editor.onMouseUp((e) => {
      if (!(e.event.metaKey || e.event.ctrlKey)) return;
      if (!e.target.position) return;
      if (useLspStore.getState().status !== 'ready') return;
      e.event.preventDefault();
      editor.setPosition(e.target.position);
      void goToDefinitionAt(e.target.position);
    });
  }, [activePanel, setSearchHighlight, tab.id, updateCursorPosition, goToDefinitionAt]);

  const handleChange = useCallback(
    (value: string | undefined) => {
      if (value !== undefined) {
        updateTabContent(tab.id, value);
      }
    },
    [tab.id, updateTabContent]
  );

  // Register Gap themes, language services and snippets once before first mount.
  const handleBeforeMount: BeforeMount = useCallback(
    (monaco) => {
      configureMonaco(monaco);
    },
    []
  );

  if (tab.isLoading) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground">
        <div className="flex items-center gap-2.5">
          <div className="w-4 h-4 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
          <span className="text-[13px] font-medium tracking-tight">Loading file...</span>
        </div>
      </div>
    );
  }

  return (
    <Editor
      height="100%"
      path={lspUri}
      language={tab.language || 'plaintext'}
      theme={resolveMonacoTheme(editorTheme, effectiveTheme)}
      value={tab.content ?? ''}
      onChange={handleChange}
      beforeMount={handleBeforeMount}
      onMount={handleEditorMount}
      options={{
        fontSize: settings.fontSize,
        fontFamily: settings.fontFamily,
        fontWeight: String(settings.fontWeight) as any,
        lineHeight: Math.round(settings.fontSize * 1.65),
        letterSpacing: 0.2,
        lineNumbers: settings.showLineNumbers ? 'on' : 'off',
        lineNumbersMinChars: 3,
        lineDecorationsWidth: 12,
        wordWrap: settings.wordWrap ? 'on' : 'off',
        tabSize: settings.tabSize,
        insertSpaces: settings.useSpaces,
        autoIndent: settings.autoIndent ? 'full' : 'none',
        autoClosingBrackets: settings.autoCompleteBrackets ? 'languageDefined' : 'never',
        autoClosingQuotes: settings.autoCompleteQuotes ? 'languageDefined' : 'never',
        quickSuggestions: { other: 'on', comments: 'off', strings: 'off' },
        suggestOnTriggerCharacters: true,
        snippetSuggestions: 'top',
        tabCompletion: 'on',
        acceptSuggestionOnEnter: 'on',
        minimap: {
          enabled: settings.showMinimap,
          side: 'right',
          showSlider: 'mouseover',
          renderCharacters: true,
          maxColumn: 120,
        },
        scrollBeyondLastLine: false,
        automaticLayout: true,
        readOnly: tab.isReadOnly,
        renderLineHighlight: 'all',
        renderWhitespace: 'selection',
        matchBrackets: 'always',
        cursorSurroundingLines: 2,
        bracketPairColorization: { enabled: true },
        'semanticHighlighting.enabled': true,
        guides: { bracketPairs: true, indentation: true, highlightActiveIndentation: true },
        folding: true,
        showFoldingControls: 'mouseover',
        stickyScroll: { enabled: true, maxLineCount: 3 },
        padding: { top: 14, bottom: 14 },
        smoothScrolling: true,
        cursorBlinking: 'smooth',
        cursorSmoothCaretAnimation: 'on',
        fontLigatures: true,
        overviewRulerLanes: 0,
        overviewRulerBorder: false,
        hideCursorInOverviewRuler: true,
        glyphMargin: false,
        scrollbar: {
          verticalScrollbarSize: 10,
          horizontalScrollbarSize: 10,
          useShadows: false,
        },
      }}
      loading={
        <div className="flex items-center justify-center h-full text-muted-foreground">
          <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
        </div>
      }
    />
  );
}
