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
      <div className="flex items-center h-8 bg-sidebar border-b border-border shrink-0">
        {sessions.map((session) => (
          <div
            key={session.id}
            className={cn(
              'flex items-center gap-1.5 px-3 h-full cursor-pointer text-xs border-r border-border group',
              session.id === activeSessionId
                ? 'bg-background text-foreground'
                : 'text-muted-foreground hover:bg-accent/30'
            )}
            onClick={() => activateSession(session.id)}
          >
            <Terminal className="w-3 h-3" />
            <span>{session.name}</span>
            {!session.isConnected && (
              <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50" />
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                closeSession(session.id);
              }}
              className="p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-accent transition-opacity"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ))}
        <button
          onClick={createSession}
          className="px-2 h-full text-muted-foreground hover:text-foreground hover:bg-accent/30 transition-colors cursor-pointer"
          title="New Terminal"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Terminal content */}
      {sessions.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <Terminal className="w-8 h-8 opacity-30" />
          <p className="text-xs">No terminal sessions</p>
          <button
            onClick={createSession}
            className="text-xs text-primary hover:text-primary/80 cursor-pointer"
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
