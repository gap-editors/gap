import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleX,
  Copy,
  Info,
  ListChecks,
  TriangleAlert,
} from 'lucide-react';
import { useWorkspaceProblems } from '@/hooks/use-problems';
import { useEditorStore } from '@/stores/editor-store';
import { useLspStore } from '@/stores/lsp-store';
import { useSettingsStore } from '@/stores/settings-store';
import {
  formatProblemLine,
  formatProblemsForClipboard,
  groupProblems,
  type ProblemItem,
  type ProblemSeverity,
} from '@/lib/problems';
import { copyText, clampMenuPosition, cn } from '@/lib/utils';
import { FileTypeIcon } from '@/components/common/file-type-icon';

function SeverityIcon({
  severity,
  className,
}: {
  severity: ProblemSeverity;
  className?: string;
}) {
  if (severity === 1) return <CircleX className={cn('text-red-400', className)} />;
  if (severity === 2) return <TriangleAlert className={cn('text-amber-400', className)} />;
  if (severity === 3) return <Info className={cn('text-sky-400', className)} />;
  return <Info className={cn('text-muted-foreground/70', className)} />;
}

function severityLabel(severity: ProblemSeverity): string {
  if (severity === 1) return 'Error';
  if (severity === 2) return 'Warning';
  if (severity === 3) return 'Info';
  return 'Hint';
}

function openProblem(problem: ProblemItem): void {
  void useEditorStore
    .getState()
    .openRemoteFile(problem.path, problem.fileName, problem.line, problem.column)
    .catch(() => {});
}

interface ProblemMenuState {
  x: number;
  y: number;
  problem: ProblemItem | null;
}

const menuItemClass =
  'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer';

export function ProblemsPanel() {
  const problems = useWorkspaceProblems();
  const groups = useMemo(() => groupProblems(problems), [problems]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [contextMenu, setContextMenu] = useState<ProblemMenuState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lspStatus = useLspStore((s) => s.status);
  const lspError = useLspStore((s) => s.error);
  const lspEnabled = useSettingsStore((s) => s.settings.languageServer.enabled);

  useEffect(() => {
    if (problems.length === 0) setContextMenu(null);
  }, [problems.length]);

  useEffect(
    () => () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    },
    []
  );

  // Close the context menu on outside click, Escape, scroll, resize or blur.
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return;
      close();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [contextMenu]);

  const showNotice = (message: string) => {
    setNotice(message);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice(null);
    }, 1600);
  };

  const copyWithNotice = async (text: string, successMessage: string) => {
    const copied = await copyText(text);
    showNotice(copied ? successMessage : 'Copy failed');
  };

  const copyAllProblems = () => {
    if (problems.length === 0) return;
    void copyWithNotice(formatProblemsForClipboard(problems), 'All problems copied');
  };

  const copyProblem = (problem: ProblemItem) => {
    void copyWithNotice(formatProblemLine(problem), 'Problem copied');
  };

  const toggleGroup = (path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (problems.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.target as HTMLElement | null;
    const row = target?.closest<HTMLElement>('[data-problem-id]');
    const problem = row
      ? problems.find((candidate) => candidate.id === row.dataset.problemId) ?? null
      : null;
    const pos = clampMenuPosition(e.clientX, e.clientY, 210, problem ? 76 : 42);
    setContextMenu({ ...pos, problem });
  };

  if (problems.length === 0) {
    let hint = 'The language server reported no problems.';
    if (!lspEnabled || lspStatus === 'off') {
      hint = 'Enable a Language Server in Settings → Language to collect diagnostics across files.';
    } else if (lspStatus === 'unsupported') {
      hint = lspError ?? 'Language servers are available for local folders only.';
    } else if (lspStatus === 'error') {
      hint = lspError ?? 'The language server reported an error.';
    } else if (lspStatus === 'starting') {
      hint = 'Waiting for the language server to report diagnostics…';
    }
    const quiet = lspStatus === 'ready' || lspStatus === 'starting';
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2.5 px-6 text-center text-muted-foreground">
        <div className="grid h-11 w-11 place-items-center rounded-2xl border border-border/60 bg-secondary/40">
          {quiet ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400/80" strokeWidth={1.75} />
          ) : (
            <CircleX className="h-4 w-4 opacity-60" strokeWidth={1.75} />
          )}
        </div>
        <p className="mt-0.5 text-xs font-medium text-foreground/80">No problems detected</p>
        <p className="max-w-[360px] text-[11px] leading-relaxed text-muted-foreground/65">{hint}</p>
      </div>
    );
  }

  return (
    <div className="relative h-full">
      <div
        className="h-full overflow-auto py-1"
        role="list"
        aria-label={`Problems (${problems.length})`}
        onContextMenu={handleContextMenu}
      >
        {groups.map((group) => {
          const isCollapsed = collapsed.has(group.path);
          return (
            <div key={group.path} className="mb-0.5">
              <button
                type="button"
                onClick={() => toggleGroup(group.path)}
                className="flex w-full items-center gap-1.5 px-3 py-1 text-left text-[11px] font-medium text-foreground/85 transition-colors hover:bg-accent/30 cursor-pointer"
                title={group.path}
                aria-expanded={!isCollapsed}
              >
                {isCollapsed ? (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                )}
                <FileTypeIcon fileName={group.fileName} size={13} className="shrink-0" />
                <span className="min-w-0 truncate">{group.relativePath}</span>
                <span className="ml-auto shrink-0 rounded-full bg-secondary px-1.5 py-px text-[10px] font-medium tabular-nums text-muted-foreground">
                  {group.problems.length}
                </span>
              </button>
              {!isCollapsed &&
                group.problems.map((problem) => {
                  const cleanMessage = problem.message.replace(/\s+/g, ' ').trim() || 'Problem';
                  const tooltip = `${severityLabel(problem.severity)} at ${problem.path}:${problem.line}:${problem.column}\n${problem.message}${
                    problem.source || problem.code
                      ? `\n[${[problem.source, problem.code].filter(Boolean).join(' ')}]`
                      : ''
                  }`;
                  return (
                    <button
                      key={problem.id}
                      type="button"
                      data-problem-id={problem.id}
                      onClick={() => openProblem(problem)}
                      title={tooltip}
                      className="group flex w-full items-center gap-2 py-[3px] pl-9 pr-3 text-left transition-colors hover:bg-accent/45 focus-visible:bg-accent/50 cursor-pointer"
                    >
                      <SeverityIcon
                        severity={problem.severity}
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      <span className="min-w-0 flex-1 truncate text-[12px] leading-5 text-foreground/90 group-hover:text-foreground">
                        {cleanMessage}
                      </span>
                      <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground/65">
                        Ln {problem.line}, Col {problem.column}
                      </span>
                    </button>
                  );
                })}
            </div>
          );
        })}
      </div>

      {contextMenu && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Problem actions"
          className="fixed z-[90] min-w-52 origin-top-left animate-in fade-in-0 zoom-in-95 rounded-xl border border-border bg-popover/95 p-1.5 shadow-2xl shadow-black/40 ring-1 ring-white/5 backdrop-blur-xl duration-150"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {contextMenu.problem && (
            <button
              type="button"
              role="menuitem"
              className={menuItemClass}
              onClick={() => {
                const problem = contextMenu.problem;
                setContextMenu(null);
                if (problem) copyProblem(problem);
              }}
            >
              <Copy className="h-3.5 w-3.5 shrink-0" />
              <span>Copy Problem</span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              setContextMenu(null);
              copyAllProblems();
            }}
          >
            <ListChecks className="h-3.5 w-3.5 shrink-0" />
            <span>Copy All Problems</span>
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute bottom-2.5 right-3 z-20 rounded-md border border-border/70 bg-popover/95 px-2.5 py-1 text-[11px] font-medium text-foreground shadow-lg backdrop-blur-md"
        >
          {notice}
        </div>
      )}
    </div>
  );
}
