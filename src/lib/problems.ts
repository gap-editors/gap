import type { LspDiagnostic } from '@/lib/lsp-client';

export type ProblemSeverity = 1 | 2 | 3 | 4;

export interface ProblemItem {
  id: string;
  path: string;
  fileName: string;
  relativePath: string;
  /** 1-based line/column for display and editor jumps. */
  line: number;
  column: number;
  severity: ProblemSeverity;
  message: string;
  source?: string;
  code?: string;
}

export interface ProblemCounts {
  total: number;
  errors: number;
  warnings: number;
  infos: number;
  hints: number;
}

export interface ProblemGroup {
  path: string;
  fileName: string;
  relativePath: string;
  problems: ProblemItem[];
}

export function fileBaseName(filePath: string): string {
  const trimmed = filePath.replace(/[\\/]+$/, '');
  const parts = trimmed.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

/** Path relative to the connected workspace root (display only). */
export function relativePathFromRoot(filePath: string, rootPath: string): string {
  const path = filePath.replace(/\\/g, '/');
  const root = rootPath.replace(/\\/g, '/').replace(/\/+$/, '');
  if (!root) return path;
  if (path.toLowerCase() === root.toLowerCase()) return fileBaseName(path);
  if (path.toLowerCase().startsWith(`${root.toLowerCase()}/`)) {
    return path.slice(root.length + 1) || fileBaseName(path);
  }
  return path;
}

function normalizeSeverity(severity?: number): ProblemSeverity {
  return severity === 2 || severity === 3 || severity === 4 ? severity : 1;
}

/** Flatten all reported LSP diagnostics into a sorted, UI-friendly list. */
export function collectProblems(
  diagnosticsByPath: Record<string, LspDiagnostic[]>,
  rootPath: string
): ProblemItem[] {
  const problems: ProblemItem[] = [];
  for (const [path, diagnostics] of Object.entries(diagnosticsByPath)) {
    if (!Array.isArray(diagnostics) || diagnostics.length === 0) continue;
    const fileName = fileBaseName(path);
    const relativePath = relativePathFromRoot(path, rootPath);
    diagnostics.forEach((diagnostic, index) => {
      if (!diagnostic || typeof diagnostic.message !== 'string') return;
      const start = diagnostic.range?.start;
      if (!start) return;
      const line = Math.max(1, Math.floor(start.line) + 1);
      const column = Math.max(1, Math.floor(start.character) + 1);
      problems.push({
        id: `${path}|${line}|${column}|${index}`,
        path,
        fileName,
        relativePath,
        line,
        column,
        severity: normalizeSeverity(diagnostic.severity),
        message: diagnostic.message,
        source: diagnostic.source,
        code: diagnostic.code !== undefined ? String(diagnostic.code) : undefined,
      });
    });
  }
  problems.sort(
    (a, b) =>
      a.relativePath.localeCompare(b.relativePath, undefined, { sensitivity: 'base' }) ||
      a.path.localeCompare(b.path) ||
      a.line - b.line ||
      a.column - b.column
  );
  return problems;
}

export function countProblems(problems: ProblemItem[]): ProblemCounts {
  const counts: ProblemCounts = { total: problems.length, errors: 0, warnings: 0, infos: 0, hints: 0 };
  for (const problem of problems) {
    if (problem.severity === 1) counts.errors++;
    else if (problem.severity === 2) counts.warnings++;
    else if (problem.severity === 3) counts.infos++;
    else counts.hints++;
  }
  return counts;
}

export function groupProblems(problems: ProblemItem[]): ProblemGroup[] {
  const groups = new Map<string, ProblemGroup>();
  for (const problem of problems) {
    let group = groups.get(problem.path);
    if (!group) {
      group = {
        path: problem.path,
        fileName: problem.fileName,
        relativePath: problem.relativePath,
        problems: [],
      };
      groups.set(problem.path, group);
    }
    group.problems.push(problem);
  }
  return Array.from(groups.values());
}

const SEVERITY_NAMES: Record<ProblemSeverity, string> = {
  1: 'error',
  2: 'warning',
  3: 'info',
  4: 'hint',
};

/** Single-line text copied via "Copy Problem". */
export function formatProblemLine(problem: ProblemItem): string {
  const message = problem.message.replace(/\s+/g, ' ').trim();
  const meta = [problem.source, problem.code].filter(Boolean).join(' ');
  const location = `${problem.relativePath}:${problem.line}:${problem.column}`;
  return `${location}: ${SEVERITY_NAMES[problem.severity]}: ${message}${meta ? ` [${meta}]` : ''}`;
}

/** Newline-separated text copied via "Copy All Problems". */
export function formatProblemsForClipboard(problems: ProblemItem[]): string {
  return problems.map(formatProblemLine).join('\n');
}
