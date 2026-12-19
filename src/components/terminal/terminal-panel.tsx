import { Plus, X, Terminal } from 'lucide-react';
import { useTerminalStore } from '@/stores/terminal-store';
import { cn } from '@/lib/utils';
import { TerminalTab } from './terminal-tab';

export function TerminalPanel() {
  const { sessions, activeSessionId, createSession, closeSession, activateSession } =
    useTerminalStore();

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Tab bar */}
      <div className="flex items-center h-9 bg-sidebar/80 border-b border-border shrink-0 px-0.5">
        {sessions.map((session) => {
          const isActive = session.id === activeSessionId;
          return (
            <div
              key={session.id}
              className={cn(
                'relative flex items-center gap-1.5 px-3 h-full cursor-pointer text-[11px] font-medium group',
                isActive
                  ? 'text-foreground bg-background'
                  : 'text-muted-foreground/80 hover:bg-accent/25 hover:text-foreground'
              )}
              onClick={() => activateSession(session.id)}
            >
              {isActive && (
                <span className="absolute inset-x-0 top-0 h-px bg-primary shadow-[0_0_10px_var(--glow)]" />
              )}
              <Terminal className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span className="max-w-32 truncate">{session.name}</span>
              {!session.isConnected && (
                <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40" />
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  closeSession(session.id);
                }}
                className="p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-accent active:scale-90"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
        <button
          onClick={createSession}
          className="mx-1 grid h-6 w-6 place-items-center rounded-md text-muted-foreground/80 hover:text-foreground hover:bg-accent active:scale-90 cursor-pointer"
          title="New Terminal"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Terminal content */}
      {sessions.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2.5 text-muted-foreground">
          <div className="grid h-9 w-9 place-items-center rounded-xl border border-border/60 bg-secondary/40">
            <Terminal className="w-4 h-4 opacity-50" strokeWidth={1.75} />
          </div>
          <p className="text-[11px]">No terminal sessions</p>
          <button
            onClick={createSession}
            className="text-[11px] font-medium text-primary hover:text-primary/80 active:scale-95 cursor-pointer"
          >
            Open a terminal
          </button>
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
