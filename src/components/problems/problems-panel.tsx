import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleX,
  Info,
  TriangleAlert,
} from 'lucide-react';
import { useWorkspaceProblems } from '@/hooks/use-problems';
import { useEditorStore } from '@/stores/editor-store';
import { useLspStore } from '@/stores/lsp-store';
import { useSettingsStore } from '@/stores/settings-store';
import { groupProblems, type ProblemItem, type ProblemSeverity } from '@/lib/problems';
import { FileTypeIcon } from '@/components/common/file-type-icon';
import { cn } from '@/lib/utils';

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

export function ProblemsPanel() {
  const problems = useWorkspaceProblems();
  const groups = useMemo(() => groupProblems(problems), [problems]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const lspStatus = useLspStore((s) => s.status);
  const lspError = useLspStore((s) => s.error);
  const lspEnabled = useSettingsStore((s) => s.settings.languageServer.enabled);

  const toggleGroup = (path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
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
    <div
      className="h-full overflow-auto py-1"
      role="list"
      aria-label={`Problems (${problems.length})`}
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
  );
}
