import { useMemo } from 'react';
import { useLspStore } from '@/stores/lsp-store';
import { useConnectionStore } from '@/stores/connection-store';
import { collectProblems, type ProblemItem } from '@/lib/problems';

/** Workspace root of the active connection (used for relative problem paths). */
export function useWorkspaceRoot(): string {
  return useConnectionStore((s) => {
    const active = s.savedConnections.find((c) => c.id === s.connectionState?.connectionId);
    return active?.workspacePath || active?.localPath || active?.defaultPath || '';
  });
}

/** All problems reported by the optional language server, across every file. */
export function useWorkspaceProblems(): ProblemItem[] {
  const diagnostics = useLspStore((s) => s.diagnostics);
  const workspaceRoot = useWorkspaceRoot();
  return useMemo(() => collectProblems(diagnostics, workspaceRoot), [diagnostics, workspaceRoot]);
}
