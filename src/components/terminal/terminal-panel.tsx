import { Plus, X, Terminal } from 'lucide-react';
import { useTerminalStore } from '@/stores/terminal-store';
import { useConnectionStore } from '@/stores/connection-store';
import { isLocalConnection } from '@/types/connection';
import { cn } from '@/lib/utils';
import { TerminalTab } from './terminal-tab';

export function TerminalPanel() {
  const { sessions, activeSessionId, error, createSession, closeSession, activateSession } =
    useTerminalStore();
  const isLocalActive = useConnectionStore((s) =>
    isLocalConnection(s.savedConnections.find((c) => c.id === s.connectionState?.connectionId))
  );

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Tab bar */}
      <div className="flex items-stretch h-10 bg-sidebar/75 border-b border-border/80 shrink-0 px-1">
        {sessions.map((session) => {
          const isActive = session.id === activeSessionId;
          return (
            <div
              key={session.id}
              className={cn(
                'relative flex items-center gap-2 px-3.5 h-full cursor-pointer text-xs font-medium tracking-[-0.005em] group border-r border-border/50 transition-colors duration-150',
                isActive
                  ? 'text-foreground bg-background'
                  : 'text-muted-foreground/75 hover:bg-accent/25 hover:text-foreground'
              )}
              onClick={() => activateSession(session.id)}
            >
              {isActive && (
                <>
                  <span className="absolute inset-x-0 top-0 h-[2px] bg-primary shadow-[0_0_12px_var(--glow)]" />
                  <span className="pointer-events-none absolute inset-0 bg-gradient-to-b from-primary/[0.07] via-transparent to-transparent" />
                </>
              )}
              <Terminal
                className={cn(
                  'relative w-3.5 h-3.5 transition-colors',
                  isActive ? 'text-primary' : 'text-muted-foreground/70'
                )}
                strokeWidth={1.8}
              />
              <span className="relative max-w-32 truncate">{session.name}</span>
              {!session.isConnected && (
                <span className="relative h-1.5 w-1.5 rounded-full bg-muted-foreground/40" title="Disconnected" />
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  closeSession(session.id);
                }}
                className={cn(
                  'relative grid h-5 w-5 shrink-0 place-items-center rounded-md transition-all duration-150 hover:bg-accent hover:text-foreground active:scale-90',
                  isActive
                    ? 'opacity-60 hover:opacity-100'
                    : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                )}
                aria-label={`Close ${session.name}`}
                title="Close terminal"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
        <button
          onClick={createSession}
          className="my-auto mx-1.5 grid h-7 w-7 place-items-center rounded-lg text-muted-foreground/80 hover:text-foreground hover:bg-accent active:scale-90 cursor-pointer transition-colors"
          title="New Terminal"
          aria-label="New Terminal"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Terminal content */}
      {sessions.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2.5 px-6 text-center text-muted-foreground">
          <div className="grid h-11 w-11 place-items-center rounded-2xl border border-border/60 bg-secondary/40">
            <Terminal className="w-4 h-4 opacity-60" strokeWidth={1.65} />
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
              onClick={createSession}
              className="mt-1 text-[11px] font-medium text-primary hover:text-primary/80 active:scale-95 cursor-pointer"
            >
              Open a terminal
            </button>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0">
          {sessions.map((session) => (
            <TerminalTab
              key={session.id}
              session={session}
              isActive={session.id === activeSessionId}
            />
          ))}
        </div>
      )}
    </div>
  );
}
