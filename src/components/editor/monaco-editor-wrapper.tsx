import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor, { type BeforeMount, type OnMount } from '@monaco-editor/react';
import { useEditorStore } from '@/stores/editor-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useLayoutStore } from '@/stores/layout-store';
import { useSearchStore } from '@/stores/search-store';
import { EMPTY_LSP_DIAGNOSTICS, getLspClient, useLspStore } from '@/stores/lsp-store';
import { useWorkspaceRoot } from '@/hooks/use-problems';
import { configureMonaco } from '@/lib/monaco-setup';
import { resolveMonacoTheme } from '@/lib/editor-themes';
import { clearActiveEditor, revealInEditor, setActiveEditor } from '@/lib/editor-bridge';
import { fileBaseName } from '@/lib/problems';
import {
  diagnosticKey,
  extractDefinitionTargets,
  fileUriToPath,
  formatHoverMarkdown,
  lspCompletionKindToMonaco,
  lspDocumentationText,
  lspLanguageId,
  lspSeverityToMonaco,
  normalizeCompletionItems,
  pathToFileUri,
  type DefinitionTarget,
} from '@/lib/lsp-client';
import { cn } from '@/lib/utils';
import { DefinitionPeek, type PeekSourceFile } from './definition-peek';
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

interface PositionLike {
  lineNumber: number;
  column: number;
}

interface PeekState {
  targets: DefinitionTarget[];
  index: number;
  sourceFile: PeekSourceFile;
  top: number;
  left: number;
  width: number;
  height: number;
}

function MonacoEditorWrapperImpl({ tab }: MonacoEditorWrapperProps) {
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const peekRef = useRef<HTMLDivElement>(null);
  const tabRef = useRef(tab);
  tabRef.current = tab;

  const updateTabContent = useEditorStore((s) => s.updateTabContent);
  const updateCursorPosition = useEditorStore((s) => s.updateCursorPosition);
  const highlightLine = useEditorStore((s) => s.highlightLine);
  const clearHighlightLine = useEditorStore((s) => s.clearHighlightLine);
  const settings = useSettingsStore((s) => s.settings.editor);
  const editorTheme = useSettingsStore((s) => s.settings.theme.editorTheme);
  const activePanel = useLayoutStore((s) => s.activePanel);
  const searchHighlight = useSearchStore((s) => s.searchHighlight);
  const setSearchHighlight = useSearchStore((s) => s.setSearchHighlight);
  const lspReady = useLspStore((s) => s.status === 'ready');
  const workspaceRoot = useWorkspaceRoot();
  const decorationIdsRef = useRef<string[]>([]);
  const initialLineRef = useRef(tab.cursorLine);
  const [editorReady, setEditorReady] = useState(false);
  const effectiveTheme = useEffectiveTheme();
  const monacoTheme = resolveMonacoTheme(editorTheme, effectiveTheme);

  const lspUri = useMemo(() => pathToFileUri(tab.filePath), [tab.filePath]);
  const lspKey = diagnosticKey(lspUri);
  const lspDiagnostics = useLspStore(
    (s) => s.diagnostics[lspKey] ?? EMPTY_LSP_DIAGNOSTICS
  );
  const lspOpenUriRef = useRef<string | null>(null);
  const lspLastSentRef = useRef('');
  const lspChangeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---- Go-to-definition cursor affordance + inline peek state ----

  const [definitionLinkActive, setDefinitionLinkActive] = useState(false);
  const [peek, setPeek] = useState<PeekState | null>(null);
  const linkDecorationIdsRef = useRef<string[]>([]);
  const modifierDownRef = useRef(false);
  const lastHoverPositionRef = useRef<PositionLike | null>(null);
  const hoverSeqRef = useRef(0);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearDefinitionLink = useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    hoverSeqRef.current++;
    setDefinitionLinkActive(false);
    const editor = editorRef.current;
    if (editor && linkDecorationIdsRef.current.length > 0) {
      editor.deltaDecorations(linkDecorationIdsRef.current, []);
      linkDecorationIdsRef.current = [];
    }
  }, []);

  const navigateToTarget = useCallback(async (target: DefinitionTarget) => {
    setPeek(null);
    const targetPath = fileUriToPath(target.uri);
    if (targetPath === tabRef.current.filePath) {
      revealInEditor(target.line, target.character);
      return;
    }
    const targetName = fileBaseName(targetPath);
    try {
      // Cross-file jump loads through Gap so local/workspace tab state stays in sync.
      await useEditorStore
        .getState()
        .openRemoteFile(targetPath, targetName, target.line + 1, target.character + 1);
    } catch {
      // The editor store surfaces loading failures in the opened tab.
    }
  }, []);

  const openPeek = useCallback((targets: DefinitionTarget[], anchor: PositionLike) => {
    const editor = editorRef.current;
    const container = containerRef.current;
    if (!editor || !container) return;
    const containerWidth = container.clientWidth;
    const containerHeight = container.clientHeight;
    const width = Math.min(680, Math.max(260, containerWidth - 16));
    const height = Math.min(targets.length > 1 ? 330 : 292, Math.max(150, containerHeight - 16));
    let top = 48;
    let left = 24;
    try {
      const visible = editor.getScrolledVisiblePosition({
        lineNumber: anchor.lineNumber,
        column: anchor.column,
      });
      if (visible) {
        top = visible.top + visible.height + 6;
        left = visible.left + 12;
      }
    } catch {
      // Fall back to the default position when the cursor is outside the viewport.
    }
    top = Math.min(Math.max(8, top), Math.max(8, containerHeight - height - 8));
    left = Math.min(Math.max(8, left), Math.max(8, containerWidth - width - 8));
    const currentTab = tabRef.current;
    const model = editor.getModel();
    const sourceFile: PeekSourceFile = {
      path: currentTab.filePath,
      content: model?.getValue() ?? currentTab.content ?? '',
      language: currentTab.language || 'plaintext',
    };
    setPeek({ targets, index: 0, sourceFile, top, left, width, height });
  }, []);

  const resolveDefinitionsAt = useCallback(
    async (position: PositionLike): Promise<DefinitionTarget[]> => {
      const client = getLspClient();
      if (!client) return [];
      try {
        const result = await client.definition(
          lspUri,
          position.lineNumber - 1,
          position.column - 1
        );
        return extractDefinitionTargets(result);
      } catch {
        return [];
      }
    },
    [lspUri]
  );

  const goToDefinitionAt = useCallback(
    async (position: PositionLike, forcePeek = false) => {
      if (useLspStore.getState().status !== 'ready') return;
      const targets = await resolveDefinitionsAt(position);
      if (targets.length === 0) return;
      if (targets.length === 1 && !forcePeek) {
        await navigateToTarget(targets[0]);
        return;
      }
      clearDefinitionLink();
      openPeek(targets, position);
    },
    [resolveDefinitionsAt, navigateToTarget, openPeek, clearDefinitionLink]
  );

  const peekDefinitionAt = useCallback(
    (position: PositionLike) => goToDefinitionAt(position, true),
    [goToDefinitionAt]
  );

  const scheduleDefinitionLinkCheck = useCallback(
    (position: PositionLike, immediate = false) => {
      lastHoverPositionRef.current = position;
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      if (!modifierDownRef.current || useLspStore.getState().status !== 'ready') {
        clearDefinitionLink();
        return;
      }
      const run = async () => {
        hoverTimerRef.current = null;
        if (!modifierDownRef.current || useLspStore.getState().status !== 'ready') return;
        const seq = ++hoverSeqRef.current;
        const client = getLspClient();
        if (!client) return;
        try {
          const result = await client.definition(
            lspUri,
            position.lineNumber - 1,
            position.column - 1
          );
          if (seq !== hoverSeqRef.current || !modifierDownRef.current) return;
          const targets = extractDefinitionTargets(result);
          const editor = editorRef.current;
          const monaco = monacoRef.current;
          if (targets.length === 0 || !editor || !monaco) {
            setDefinitionLinkActive(false);
            if (editor && linkDecorationIdsRef.current.length > 0) {
              editor.deltaDecorations(linkDecorationIdsRef.current, []);
              linkDecorationIdsRef.current = [];
            }
            return;
          }
          const word = editor.getModel()?.getWordAtPosition(position);
          if (word) {
            linkDecorationIdsRef.current = editor.deltaDecorations(
              linkDecorationIdsRef.current,
              [
                {
                  range: new monaco.Range(
                    position.lineNumber,
                    word.startColumn,
                    position.lineNumber,
                    word.endColumn
                  ),
                  options: { inlineClassName: 'lsp-definition-link' },
                },
              ]
            );
          } else if (linkDecorationIdsRef.current.length > 0) {
            editor.deltaDecorations(linkDecorationIdsRef.current, []);
            linkDecorationIdsRef.current = [];
          }
          setDefinitionLinkActive(true);
        } catch {
          if (seq === hoverSeqRef.current) {
            setDefinitionLinkActive(false);
            const editor = editorRef.current;
            if (editor && linkDecorationIdsRef.current.length > 0) {
              editor.deltaDecorations(linkDecorationIdsRef.current, []);
              linkDecorationIdsRef.current = [];
            }
          }
        }
      };
      if (immediate) void run();
      else hoverTimerRef.current = setTimeout(() => void run(), 90);
    },
    [clearDefinitionLink, lspUri]
  );

  // Drop stale timers if the editor unmounts.
  useEffect(
    () => () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      hoverSeqRef.current++;
    },
    []
  );

  // Modifier-key hover: show pointer/underline on jumpable symbols.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Meta' && e.key !== 'Control') return;
      modifierDownRef.current = true;
      if (lastHoverPositionRef.current) {
        scheduleDefinitionLinkCheck(lastHoverPositionRef.current, true);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key !== 'Meta' && e.key !== 'Control') return;
      if (!e.metaKey && !e.ctrlKey) {
        modifierDownRef.current = false;
        clearDefinitionLink();
      }
    };
    const handleBlur = () => {
      modifierDownRef.current = false;
      clearDefinitionLink();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [scheduleDefinitionLinkCheck, clearDefinitionLink]);

  // Reset definition affordances/preview whenever the server stops.
  useEffect(() => {
    if (lspReady) return;
    modifierDownRef.current = false;
    lastHoverPositionRef.current = null;
    clearDefinitionLink();
    setPeek(null);
  }, [lspReady, clearDefinitionLink]);

  // Close the peek widget with Escape or by clicking outside it.
  useEffect(() => {
    if (!peek) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setPeek(null);
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (peekRef.current && e.target instanceof Node && peekRef.current.contains(e.target)) {
        return;
      }
      setPeek(null);
    };
    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handleMouseDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
    };
  }, [peek]);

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

  // Jump to an exact line/column requested by Problems, search or definition jumps.
  useEffect(() => {
    if (!editorReady || !highlightLine || highlightLine.tabId !== tab.id) return;
    const column = highlightLine.column && highlightLine.column > 0 ? highlightLine.column - 1 : 0;
    revealInEditor(highlightLine.lineNumber - 1, column);
    clearHighlightLine();
  }, [editorReady, highlightLine, tab.id, clearHighlightLine]);

  // Detach the editor bridge when this editor unmounts (e.g. switching tabs).
  useEffect(() => {
    return () => {
      const instance = editorRef.current;
      if (instance) clearActiveEditor(instance);
    };
  }, []);

  // ---- Optional Language Server integration ----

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
      for (const disposable of providerDisposables) disposable.dispose();
      client.didClose(uri);
      if (editorRef.current?.getModel() === model) {
        monaco.editor.setModelMarkers(model, 'lsp', []);
      }
    };
  }, [lspReady, editorReady, lspUri, tab.language, tab.fileName]);

  // Apply diagnostics from the shared LSP store (works across tab switches
  // and includes diagnostics reported for files not currently focused).
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco || !editorReady) return;
    const model = editor.getModel();
    if (!model) return;
    const markers = lspReady
      ? lspDiagnostics.map((diagnostic) => ({
          severity: lspSeverityToMonaco(diagnostic.severity),
          message: diagnostic.message,
          source: diagnostic.source ?? 'LSP',
          code: diagnostic.code !== undefined ? String(diagnostic.code) : undefined,
          startLineNumber: diagnostic.range.start.line + 1,
          startColumn: diagnostic.range.start.character + 1,
          endLineNumber: diagnostic.range.end.line + 1,
          endColumn: diagnostic.range.end.character + 1,
        }))
      : [];
    monaco.editor.setModelMarkers(model, 'lsp', markers);
  }, [lspDiagnostics, lspReady, editorReady]);

  // Keep Monaco sized to its container and paint synchronously on resize so
  // the minimap canvas is repainted in the same frame instead of flashing blank.
  useEffect(() => {
    const container = containerRef.current;
    if (!editorReady || !container) return;
    const syncLayout = () => {
      const editor = editorRef.current;
      if (!editor) return;
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width > 0 && height > 0) {
        editor.layout({ width, height });
        editor.render(false);
      }
    };
    syncLayout();
    const observer = new ResizeObserver(syncLayout);
    observer.observe(container);
    return () => observer.disconnect();
  }, [editorReady]);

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

    // Peek definition mirrors VS Code's inline editor widget (Alt+F12).
    editor.addAction({
      id: 'gap.peekDefinition',
      label: 'Peek Definition (Language Server)',
      contextMenuGroupId: 'navigation',
      contextMenuOrder: 1.6,
      keybindings: [monaco.KeyMod.Alt | monaco.KeyCode.F12],
      run: () => {
        if (useLspStore.getState().status !== 'ready') return;
        const position = editor.getPosition();
        if (position) void peekDefinitionAt(position);
      },
    });

    editor.onMouseUp((e) => {
      if (!e.event.leftButton) return;
      if (!(e.event.metaKey || e.event.ctrlKey)) return;
      if (!e.target.position) return;
      if (useLspStore.getState().status !== 'ready') return;
      e.event.preventDefault();
      editor.setPosition(e.target.position);
      void goToDefinitionAt(e.target.position);
    });

    editor.onMouseMove((e) => {
      const position = e.target.position;
      const modifierHeld = e.event.metaKey || e.event.ctrlKey;
      modifierDownRef.current = modifierHeld;
      if (!position) {
        lastHoverPositionRef.current = null;
        clearDefinitionLink();
        return;
      }
      lastHoverPositionRef.current = {
        lineNumber: position.lineNumber,
        column: position.column,
      };
      if (!modifierHeld) {
        clearDefinitionLink();
        return;
      }
      scheduleDefinitionLinkCheck({
        lineNumber: position.lineNumber,
        column: position.column,
      });
    });

    editor.onMouseLeave(() => {
      lastHoverPositionRef.current = null;
      clearDefinitionLink();
    });
  }, [
    activePanel,
    clearDefinitionLink,
    goToDefinitionAt,
    peekDefinitionAt,
    scheduleDefinitionLinkCheck,
    setSearchHighlight,
    tab.id,
    updateCursorPosition,
  ]);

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

  // Keep the options object stable across unrelated re-renders (e.g. while
  // dragging the terminal splitter). A fresh object makes @monaco-editor/react
  // call editor.updateOptions on every frame, which resets the minimap canvas.
  const editorOptions = useMemo(
    () => ({
      fontSize: settings.fontSize,
      fontFamily: settings.fontFamily,
      fontWeight: String(settings.fontWeight) as any,
      lineHeight: Math.round(settings.fontSize * 1.65),
      letterSpacing: 0.2,
      lineNumbers: settings.showLineNumbers ? ('on' as const) : ('off' as const),
      lineNumbersMinChars: 3,
      lineDecorationsWidth: 12,
      wordWrap: settings.wordWrap ? ('on' as const) : ('off' as const),
      tabSize: settings.tabSize,
      insertSpaces: settings.useSpaces,
      autoIndent: settings.autoIndent ? ('full' as const) : ('none' as const),
      autoClosingBrackets: settings.autoCompleteBrackets ? ('languageDefined' as const) : ('never' as const),
      autoClosingQuotes: settings.autoCompleteQuotes ? ('languageDefined' as const) : ('never' as const),
      quickSuggestions: { other: 'on' as const, comments: 'off' as const, strings: 'off' as const },
      suggestOnTriggerCharacters: true,
      snippetSuggestions: 'top' as const,
      tabCompletion: 'on' as const,
      acceptSuggestionOnEnter: 'on' as const,
      minimap: {
        enabled: settings.showMinimap,
        side: 'right' as const,
        showSlider: 'mouseover' as const,
        renderCharacters: true,
        maxColumn: 120,
      },
      scrollBeyondLastLine: false,
      automaticLayout: false,
      readOnly: tab.isReadOnly,
      renderLineHighlight: 'all' as const,
      renderWhitespace: 'selection' as const,
      matchBrackets: 'always' as const,
      cursorSurroundingLines: 2,
      bracketPairColorization: { enabled: true },
      'semanticHighlighting.enabled': true,
      guides: { bracketPairs: true, indentation: true, highlightActiveIndentation: true },
      folding: true,
      showFoldingControls: 'mouseover' as const,
      stickyScroll: { enabled: true, maxLineCount: 3 },
      padding: { top: 14, bottom: 14 },
      smoothScrolling: true,
      cursorBlinking: 'smooth' as const,
      cursorSmoothCaretAnimation: 'on' as const,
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
    }),
    [
      settings.fontSize,
      settings.fontFamily,
      settings.fontWeight,
      settings.showLineNumbers,
      settings.wordWrap,
      settings.tabSize,
      settings.useSpaces,
      settings.autoIndent,
      settings.autoCompleteBrackets,
      settings.autoCompleteQuotes,
      settings.showMinimap,
      tab.isReadOnly,
    ]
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
    <div
      ref={containerRef}
      className={cn(
        'relative h-full w-full overflow-hidden',
        definitionLinkActive && 'gap-lsp-link-hover'
      )}
    >
      <Editor
        height="100%"
        path={lspUri}
        language={tab.language || 'plaintext'}
        theme={monacoTheme}
        value={tab.content ?? ''}
        onChange={handleChange}
        beforeMount={handleBeforeMount}
        onMount={handleEditorMount}
        options={editorOptions}
        loading={
          <div className="flex items-center justify-center h-full text-muted-foreground">
            <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
          </div>
        }
      />

      {peek && (
        <div
          ref={peekRef}
          className="absolute z-[60]"
          style={{
            top: peek.top,
            left: peek.left,
            width: peek.width,
            height: peek.height,
          }}
        >
          <DefinitionPeek
            targets={peek.targets}
            index={peek.index}
            onIndexChange={(index) =>
              setPeek((prev) => (prev ? { ...prev, index } : prev))
            }
            sourceFile={peek.sourceFile}
            workspaceRoot={workspaceRoot}
            theme={monacoTheme}
            fontSize={settings.fontSize}
            fontFamily={settings.fontFamily}
            onClose={() => setPeek(null)}
            onOpenTarget={(target) => void navigateToTarget(target)}
          />
        </div>
      )}
    </div>
  );
}

export const MonacoEditorWrapper = memo(MonacoEditorWrapperImpl);
