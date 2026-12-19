import { CircleX, Info, Plus, Terminal as TerminalIcon, TriangleAlert, X } from 'lucide-react';
import { useLayoutStore } from '@/stores/layout-store';
import { useTerminalStore } from '@/stores/terminal-store';
import { useConnectionStore } from '@/stores/connection-store';
import { isLocalConnection } from '@/types/connection';
import { useWorkspaceProblems } from '@/hooks/use-problems';
import { countProblems } from '@/lib/problems';
import { cn } from '@/lib/utils';
import { TerminalTab } from '@/components/terminal/terminal-tab';
import { ProblemsPanel } from '@/components/problems/problems-panel';
import type { BottomPanelTab } from '@/types/workspace';

function PanelTabButton({
  active,
  onClick,
  icon,
  label,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  children?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'relative flex h-full items-center gap-1.5 border-r border-border/45 px-3 text-xs font-medium tracking-[-0.005em] transition-colors cursor-pointer',
        active
          ? 'bg-background text-foreground'
          : 'text-muted-foreground/75 hover:bg-accent/25 hover:text-foreground'
      )}
    >
      {active && (
        <>
          <span className="absolute inset-x-0 top-0 h-[2px] bg-primary shadow-[0_0_12px_var(--glow)]" />
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-b from-primary/[0.07] via-transparent to-transparent" />
        </>
      )}
      <span className={cn('relative transition-colors', active ? 'text-primary' : 'text-muted-foreground/70')}>
        {icon}
      </span>
      <span className="relative">{label}</span>
      {children}
    </button>
  );
}

export function BottomPanel() {
  const bottomPanelTab = useLayoutStore((s) => s.bottomPanelTab);
  const setBottomPanelTab = useLayoutStore((s) => s.setBottomPanelTab);
  const { sessions, activeSessionId, error, createSession, closeSession, activateSession } =
    useTerminalStore();
  const isLocalActive = useConnectionStore((s) =>
    isLocalConnection(s.savedConnections.find((c) => c.id === s.connectionState?.connectionId))
  );
  const problems = useWorkspaceProblems();
  const counts = countProblems(problems);

  const selectTab = (tab: BottomPanelTab) => setBottomPanelTab(tab);
  const newTerminal = () => {
    selectTab('terminal');
    void createSession();
  };

  return (
    <div className="flex h-full flex-col bg-background">
      {/* Panel-level tabs: Problems / Terminal */}
      <div className="flex h-9 shrink-0 items-stretch border-b border-border/80 bg-sidebar/75">
        <div className="flex shrink-0 items-stretch" role="tablist" aria-label="Bottom panel">
          <PanelTabButton
            active={bottomPanelTab === 'problems'}
            onClick={() => selectTab('problems')}
            icon={<TriangleAlert className="h-3.5 w-3.5" strokeWidth={1.8} />}
            label="Problems"
          >
            {counts.total > 0 && (
              <span
                className={cn(
                  'relative ml-0.5 inline-flex h-[16px] min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums',
                  counts.errors > 0
                    ? 'bg-red-500/15 text-red-400'
                    : counts.warnings > 0
                      ? 'bg-amber-500/15 text-amber-400'
                      : 'bg-secondary text-muted-foreground'
                )}
              >
                {counts.total > 99 ? '99+' : counts.total}
              </span>
            )}
          </PanelTabButton>
          <PanelTabButton
            active={bottomPanelTab === 'terminal'}
            onClick={() => selectTab('terminal')}
            icon={<TerminalIcon className="h-3.5 w-3.5" strokeWidth={1.8} />}
            label="Terminal"
          />
        </div>

        <div className="my-1.5 w-px shrink-0 bg-border/60" />

        {bottomPanelTab === 'problems' ? (
          <div className="flex min-w-0 flex-1 items-center gap-3 px-3 text-[11px] font-medium select-none">
            <span
              className={cn(
                'inline-flex items-center gap-1',
                counts.errors > 0 ? 'text-red-400' : 'text-muted-foreground/55'
              )}
              title={`${counts.errors} error${counts.errors === 1 ? '' : 's'}`}
            >
              <CircleX className="h-3 w-3" />
              <span className="tabular-nums">{counts.errors}</span>
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1',
                counts.warnings > 0 ? 'text-amber-400' : 'text-muted-foreground/55'
              )}
              title={`${counts.warnings} warning${counts.warnings === 1 ? '' : 's'}`}
            >
              <TriangleAlert className="h-3 w-3" />
              <span className="tabular-nums">{counts.warnings}</span>
            </span>
            {counts.infos + counts.hints > 0 && (
              <span
                className="inline-flex items-center gap-1 text-sky-400"
                title={`${counts.infos + counts.hints} info/hint`}
              >
                <Info className="h-3 w-3" />
                <span className="tabular-nums">{counts.infos + counts.hints}</span>
              </span>
            )}
          </div>
        ) : (
          <div className="min-w-0 flex-1" />
        )}
      </div>

      {/* Terminal session tab strip — separate hierarchy from panel tabs, with its own active underline */}
      {bottomPanelTab === 'terminal' && (
        <div className="flex h-8 shrink-0 items-stretch border-b border-border/60 bg-sidebar/45">
          {sessions.length === 0 ? (
            <div className="flex min-w-0 flex-1 items-center">
              <button
                type="button"
                onClick={newTerminal}
                className="flex h-full items-center gap-1.5 px-3 text-[11px] font-medium text-muted-foreground/70 transition-colors hover:bg-accent/25 hover:text-foreground cursor-pointer"
                title="New Terminal"
                aria-label="New Terminal"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Terminal</span>
              </button>
            </div>
          ) : (
            <>
              <div
                className="no-scrollbar flex min-w-0 flex-1 items-stretch overflow-x-auto"
                role="tablist"
                aria-label="Terminal sessions"
              >
                {sessions.map((session) => {
                  const isActive = session.id === activeSessionId;
                  return (
                    <div
                      key={session.id}
                      role="tab"
                      aria-selected={isActive}
                      className={cn(
                        'group relative flex h-full shrink-0 items-center gap-1.5 border-r border-border/40 px-3 text-[11px] font-medium tracking-[-0.005em] transition-colors duration-150 cursor-pointer',
                        isActive
                          ? 'bg-background text-foreground'
                          : 'text-muted-foreground/75 hover:bg-accent/25 hover:text-foreground'
                      )}
                      onClick={() => activateSession(session.id)}
                    >
                      {isActive && (
                        <>
                          <span className="absolute inset-x-0 top-0 h-[2px] bg-primary shadow-[0_0_10px_var(--glow)]" />
                          <span className="pointer-events-none absolute inset-0 bg-gradient-to-b from-primary/[0.06] via-transparent to-transparent" />
                        </>
                      )}
                      <TerminalIcon
                        className={cn(
                          'relative h-3.5 w-3.5 transition-colors',
                          isActive ? 'text-primary' : 'text-muted-foreground/70'
                        )}
                        strokeWidth={1.8}
                      />
                      <span className="relative max-w-32 truncate">{session.name}</span>
                      {!session.isConnected && (
                        <span
                          className="relative h-1.5 w-1.5 rounded-full bg-muted-foreground/40"
                          title="Disconnected"
                        />
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeSession(session.id);
                        }}
                        className={cn(
                          'relative grid h-5 w-5 shrink-0 place-items-center rounded-md transition-all duration-150 hover:bg-accent hover:text-foreground active:scale-90 cursor-pointer',
                          isActive
                            ? 'opacity-60 hover:opacity-100'
                            : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                        )}
                        aria-label={`Close ${session.name}`}
                        title="Close terminal"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="flex shrink-0 items-center border-l border-border/40 px-1">
                <button
                  type="button"
                  onClick={newTerminal}
                  className="grid h-6 w-6 place-items-center rounded-md text-muted-foreground/80 transition-colors hover:bg-accent hover:text-foreground active:scale-90 cursor-pointer"
                  title="New Terminal"
                  aria-label="New Terminal"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Panel content — terminal stays mounted so sessions/history survive tab switches */}
      <div className="relative min-h-0 flex-1" role="tabpanel">
        <div
          className={cn('h-full', bottomPanelTab === 'terminal' ? 'block' : 'hidden')}
          aria-hidden={bottomPanelTab !== 'terminal'}
        >
          {sessions.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2.5 px-6 text-center text-muted-foreground">
              <div className="grid h-11 w-11 place-items-center rounded-2xl border border-border/60 bg-secondary/40">
                <TerminalIcon className="h-4 w-4 opacity-60" strokeWidth={1.65} />
              </div>
              <p className="mt-0.5 text-xs font-medium text-foreground/80">No terminal sessions</p>
              {error ? (
                <p className="max-w-[280px] text-[11px] leading-relaxed text-amber-400/90">{error}</p>
              ) : (
                <p className="text-[11px] leading-relaxed text-muted-foreground/60">
                  {isLocalActive
                    ? 'Run commands in an interactive local shell'
                    : 'Run commands on the server in an interactive shell'}
                </p>
              )}
              {!error && (
                <button
                  type="button"
                  onClick={newTerminal}
                  className="mt-1 text-[11px] font-medium text-primary hover:text-primary/80 active:scale-95 cursor-pointer"
                >
                  Open a terminal
                </button>
              )}
            </div>
          ) : (
            <div className="h-full min-h-0">
              {sessions.map((session) => (
                <TerminalTab
                  key={session.id}
                  session={session}
                  isActive={bottomPanelTab === 'terminal' && session.id === activeSessionId}
                />
              ))}
            </div>
          )}
        </div>

        {bottomPanelTab === 'problems' && (
          <div className="h-full">
            <ProblemsPanel />
          </div>
        )}
      </div>
    </div>
  );
}
