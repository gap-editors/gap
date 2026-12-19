import { useEffect, useState } from 'react';
import Editor from '@monaco-editor/react';
import { invoke } from '@tauri-apps/api/core';
import { ArrowUpRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { fileUriToPath, type DefinitionTarget } from '@/lib/lsp-client';
import { fileBaseName, relativePathFromRoot } from '@/lib/problems';
import { detectLanguage } from '@/lib/languages';
import { useEditorStore } from '@/stores/editor-store';
import { errorMessage, cn } from '@/lib/utils';
import { FileTypeIcon } from '@/components/common/file-type-icon';

/** Keep previews light; the full file remains available through "Open". */
const PEEK_MAX_FILE_SIZE = 2 * 1024 * 1024;

export interface PeekSourceFile {
  path: string;
  content: string;
  language: string;
}

interface DefinitionPeekProps {
  targets: DefinitionTarget[];
  index: number;
  onIndexChange: (index: number) => void;
  sourceFile: PeekSourceFile;
  workspaceRoot: string;
  theme: string;
  fontSize: number;
  fontFamily: string;
  onClose: () => void;
  onOpenTarget: (target: DefinitionTarget) => void;
}

type PreviewState =
  | { status: 'loading' }
  | { status: 'ready'; content: string; language: string }
  | { status: 'error'; message: string };

function PeekPreview({
  target,
  sourceFile,
  theme,
  fontSize,
  fontFamily,
}: {
  target: DefinitionTarget;
  sourceFile: PeekSourceFile;
  theme: string;
  fontSize: number;
  fontFamily: string;
}) {
  const targetPath = fileUriToPath(target.uri);
  const isSourceFile = targetPath === sourceFile.path;
  const language = isSourceFile
    ? sourceFile.language || detectLanguage(sourceFile.path)
    : detectLanguage(targetPath);
  const [state, setState] = useState<PreviewState>(() =>
    isSourceFile
      ? { status: 'ready', content: sourceFile.content, language }
      : { status: 'loading' }
  );

  useEffect(() => {
    if (isSourceFile) {
      setState({ status: 'ready', content: sourceFile.content, language });
      return;
    }
    // Prefer the live buffer of an open tab (including unsaved edits) over disk.
    const openTab = useEditorStore
      .getState()
      .tabs.find((tab) => tab.filePath === targetPath && !tab.isLoading && tab.content !== undefined);
    if (openTab) {
      setState({
        status: 'ready',
        content: openTab.content ?? '',
        language: openTab.language || language,
      });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    invoke<{
      content: string | null;
      size: number;
      isText: boolean;
      isBinary: boolean;
      tooLarge: boolean;
    }>('open_remote_file', { path: targetPath, maxSize: PEEK_MAX_FILE_SIZE })
      .then((result) => {
        if (cancelled) return;
        if (result.tooLarge) {
          setState({
            status: 'error',
            message: 'File is too large to preview. Use Open to view it in the editor.',
          });
        } else if (result.isBinary) {
          setState({ status: 'error', message: 'Binary files cannot be previewed.' });
        } else if (result.content === null) {
          setState({ status: 'error', message: 'This file cannot be previewed as text.' });
        } else {
          setState({ status: 'ready', content: result.content, language });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: 'error', message: errorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [isSourceFile, targetPath, language, sourceFile.content]);

  if (state.status === 'loading') {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-[11px] text-muted-foreground">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary/20 border-t-primary" />
        Loading definition…
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center text-[11px] leading-relaxed text-muted-foreground">
        {state.message}
      </div>
    );
  }

  return (
    <Editor
      key={`${target.uri}:${target.line}:${target.character}`}
      height="100%"
      language={state.language}
      value={state.content}
      theme={theme}
      onMount={(editor, monaco) => {
        const model = editor.getModel();
        if (!model) return;
        const line = Math.min(Math.max(1, target.line + 1), model.getLineCount());
        const column = Math.min(Math.max(1, target.character + 1), model.getLineMaxColumn(line));
        editor.setPosition({ lineNumber: line, column });
        editor.revealLineInCenter(line);
        editor.deltaDecorations([], [
          {
            range: new monaco.Range(line, 1, line, 1),
            options: { isWholeLine: true, className: 'peek-target-line' },
          },
        ]);
      }}
      options={{
        readOnly: true,
        domReadOnly: true,
        automaticLayout: true,
        fontSize: Math.max(11, fontSize - 1),
        fontFamily,
        lineHeight: Math.round(Math.max(11, fontSize - 1) * 1.6),
        minimap: { enabled: false },
        lineNumbers: 'on',
        lineNumbersMinChars: 3,
        lineDecorationsWidth: 8,
        folding: false,
        glyphMargin: false,
        scrollBeyondLastLine: false,
        overviewRulerLanes: 0,
        overviewRulerBorder: false,
        hideCursorInOverviewRuler: true,
        renderLineHighlight: 'none',
        scrollbar: {
          verticalScrollbarSize: 8,
          horizontalScrollbarSize: 8,
          useShadows: false,
        },
        wordWrap: 'off',
        contextmenu: false,
        links: false,
        stickyScroll: { enabled: false },
        padding: { top: 6, bottom: 6 },
        guides: { indentation: false, bracketPairs: false },
        matchBrackets: 'never',
        selectionHighlight: false,
        occurrencesHighlight: 'off',
      }}
      loading={
        <div className="flex h-full items-center justify-center">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-muted-foreground/25 border-t-muted-foreground" />
        </div>
      }
    />
  );
}

export function DefinitionPeek({
  targets,
  index,
  onIndexChange,
  sourceFile,
  workspaceRoot,
  theme,
  fontSize,
  fontFamily,
  onClose,
  onOpenTarget,
}: DefinitionPeekProps) {
  const safeIndex = targets.length > 0 ? Math.min(Math.max(0, index), targets.length - 1) : 0;
  const target = targets[safeIndex];
  if (!target) return null;
  const targetPath = fileUriToPath(target.uri);
  const fileName = fileBaseName(targetPath);
  const displayPath = relativePathFromRoot(targetPath, workspaceRoot);
  const line = target.line + 1;
  const column = target.character + 1;
  const iconButton =
    'grid h-6 w-6 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer disabled:opacity-40 disabled:pointer-events-none';

  return (
    <div
      role="dialog"
      aria-label="Definition preview"
      className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-border/80 bg-popover/95 shadow-[0_20px_60px_-12px_rgba(0,0,0,0.6)] backdrop-blur-md"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border/70 bg-sidebar/90 px-2.5">
        <FileTypeIcon fileName={fileName} size={14} className="shrink-0" />
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <span className="shrink-0 text-xs font-medium tracking-[-0.005em] text-foreground">
            {fileName}
          </span>
          <span
            className="truncate text-[11px] text-muted-foreground/70"
            title={targetPath}
          >
            {displayPath}
          </span>
        </div>
        <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground/70">
          Ln {line}, Col {column}
        </span>
        {targets.length > 1 && (
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              className={iconButton}
              title="Previous definition"
              aria-label="Previous definition"
              onClick={() => onIndexChange((safeIndex - 1 + targets.length) % targets.length)}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[32px] text-center text-[10px] tabular-nums text-muted-foreground">
              {safeIndex + 1}/{targets.length}
            </span>
            <button
              type="button"
              className={iconButton}
              title="Next definition"
              aria-label="Next definition"
              onClick={() => onIndexChange((safeIndex + 1) % targets.length)}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => onOpenTarget(target)}
          className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-border/60 bg-secondary/50 px-2 text-[10px] font-medium text-foreground/85 transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
          title="Open definition in editor"
          aria-label="Open definition in editor"
        >
          <ArrowUpRight className="h-3 w-3" />
          Open
        </button>
        <button
          type="button"
          className={iconButton}
          title="Close (Esc)"
          aria-label="Close definition preview"
          onClick={onClose}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Multiple definition targets */}
      {targets.length > 1 && (
        <div
          className="no-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border/60 bg-secondary/25 px-2 py-1.5"
          aria-label="Definition targets"
        >
          {targets.map((candidate, candidateIndex) => {
            const candidatePath = fileUriToPath(candidate.uri);
            const candidateName = fileBaseName(candidatePath);
            const candidateLine = candidate.line + 1;
            const isActive = candidateIndex === safeIndex;
            return (
              <button
                key={`${candidate.uri}:${candidate.line}:${candidate.character}:${candidateIndex}`}
                type="button"
                onClick={() => onIndexChange(candidateIndex)}
                title={`${candidatePath}:${candidateLine}:${candidate.character + 1}`}
                aria-pressed={isActive}
                className={cn(
                  'inline-flex max-w-[230px] shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] leading-none transition-colors cursor-pointer',
                  isActive
                    ? 'border-primary/40 bg-background text-foreground shadow-sm'
                    : 'border-transparent bg-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                )}
              >
                <span className="text-[10px] tabular-nums opacity-55">{candidateIndex + 1}</span>
                <span className="truncate font-medium">{candidateName}</span>
                <span className="text-[10px] tabular-nums opacity-55">:{candidateLine}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Inline preview editor */}
      <div className="relative min-h-0 flex-1 overflow-hidden bg-background">
        <PeekPreview
          key={`${target.uri}:${target.line}:${target.character}`}
          target={target}
          sourceFile={sourceFile}
          theme={theme}
          fontSize={fontSize}
          fontFamily={fontFamily}
        />
      </div>
    </div>
  );
}
