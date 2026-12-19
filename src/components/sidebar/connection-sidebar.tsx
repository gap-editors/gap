import { Plus, Unplug, Trash2, Pencil, X, Loader2, RefreshCw, FolderOpen } from 'lucide-react';
import { useConnectionStore } from '@/stores/connection-store';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { cn } from '@/lib/utils';
import type { ConnectionConfig } from '@/types/connection';

interface ConnectionSidebarProps {
  onNewConnection: () => void;
  onEditConnection: (config: ConnectionConfig) => void;
}

export function ConnectionSidebar({ onNewConnection, onEditConnection }: ConnectionSidebarProps) {
  const { savedConnections, connectionState, connect, disconnect, cancelConnect, deleteConnection } =
    useConnectionStore();
  const loadDirectory = useFileExplorerStore((s) => s.loadDirectory);
  const currentPath = useFileExplorerStore((s) => s.currentPath);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-2.5 shrink-0 border-b border-border/50">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70">
          Connections
        </span>
        <button
          onClick={onNewConnection}
          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent active:scale-90 cursor-pointer"
          title="New Connection"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {savedConnections.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 px-6 text-center text-muted-foreground">
            <div className="grid h-12 w-12 place-items-center rounded-2xl border border-border/60 bg-secondary/40">
              <Unplug className="w-5 h-5 opacity-60" strokeWidth={1.6} />
            </div>
            <p className="text-xs font-medium text-foreground/80 mt-3">No saved connections</p>
            <button
              onClick={onNewConnection}
              className="text-[11px] font-medium text-primary hover:text-primary/80 mt-1.5 cursor-pointer"
            >
              Add a connection
            </button>
          </div>
        ) : (
          savedConnections.map((conn) => {
            const isActive = connectionState?.connectionId === conn.id;
            const status = isActive ? connectionState?.status : undefined;
            const isConnecting = status === 'connecting';
            const isError = status === 'error';

            return (
              <div
                key={conn.id}
                className={cn(
                  'group relative flex items-center gap-3 px-4 py-2.5 cursor-pointer transition-all duration-200 select-none',
                  'hover:bg-accent/40',
                  isConnecting && 'bg-blue-500/5 hover:bg-blue-500/10',
                  isError && 'bg-red-500/5 hover:bg-red-500/10',
                  isActive && !isConnecting && !isError && 'bg-accent/20'
                )}
                onClick={async () => {
                  if (status === 'connecting' || status === 'connected') return;

                  // If there's an error state, disconnect first to clean up
                  if (status === 'error') {
                    try {
                      await disconnect();
                    } catch {}
                  }

                  connect(conn);
                }}
                onContextMenu={(e) => e.preventDefault()}
              >
                {/* Left indicator bar */}
                <div className={cn(
                  'absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-6 rounded-full transition-colors',
                  status === 'connected' && 'bg-green-500',
                  isConnecting && 'bg-blue-400',
                  isError && 'bg-red-400',
                  !status && 'bg-transparent group-hover:bg-zinc-600'
                )} />

                {/* Icon */}
                <div className={cn(
                  'flex items-center justify-center w-8 h-8 rounded-lg shrink-0 transition-colors',
                  status === 'connected' && 'bg-green-500/10 text-green-400',
                  isConnecting && 'bg-blue-500/10 text-blue-400',
                  isError && 'bg-red-500/10 text-red-400',
                  !status && 'bg-zinc-800 text-muted-foreground group-hover:bg-zinc-700'
                )}>
                  {isConnecting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isError ? (
                    <Unplug className="w-4 h-4" />
                  ) : (
                    <Unplug className="w-4 h-4" />
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className={cn(
                    'text-sm font-medium truncate',
                    isError && 'text-red-400'
                  )}>
                    {conn.name}
                  </div>
                  <div className="text-xs text-muted-foreground truncate">
                    {isConnecting ? (
                      <span className="text-blue-400">Connecting...</span>
                    ) : isError ? (
                      <span className="text-red-400/80">Click to retry</span>
                    ) : status === 'connected' ? (
                      <span className="text-green-400/80">Connected</span>
                    ) : (
                      `${conn.username}@${conn.host}`
                    )}
                  </div>
                  {status === 'connected' && conn.workspacePath && (
                    <button
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (conn.workspacePath && conn.workspacePath !== currentPath) {
                          await loadDirectory(conn.workspacePath);
                        }
                      }}
                      className={cn(
                        'flex items-center gap-1 mt-1 text-xs truncate hover:text-blue-400 transition-colors cursor-pointer',
                        conn.workspacePath === currentPath ? 'text-blue-400' : 'text-muted-foreground'
                      )}
                      title={conn.workspacePath}
                    >
                      <FolderOpen className="w-3 h-3 shrink-0" />
                      <span className="truncate">{conn.workspacePath.split('/').pop() || conn.workspacePath}</span>
                    </button>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1">
                  {isConnecting && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        cancelConnect();
                      }}
                      className="p-1.5 rounded-md text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      title="Cancel"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}

                  {isError && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        connect(conn);
                      }}
                      className="p-1.5 rounded-md text-muted-foreground hover:text-green-400 hover:bg-green-500/10 transition-colors"
                      title="Retry"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  )}

                  {!isConnecting && !isError && (
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      {status === 'connected' && (
                        <button
                          onClick={(e) => { e.stopPropagation(); disconnect(); }}
                          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                          title="Disconnect"
                        >
                          <Unplug className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        onClick={(e) => { e.stopPropagation(); onEditConnection(conn); }}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                        title="Edit"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteConnection(conn.id);
                        }}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
