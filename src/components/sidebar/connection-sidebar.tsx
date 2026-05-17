import { Plus, Loader2, Unplug, Trash2, Pencil } from 'lucide-react';
import { useConnectionStore } from '@/stores/connection-store';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import type { ConnectionConfig } from '@/types/connection';

interface ConnectionSidebarProps {
  onNewConnection: () => void;
  onEditConnection: (config: ConnectionConfig) => void;
}

export function ConnectionSidebar({ onNewConnection, onEditConnection }: ConnectionSidebarProps) {
  const { savedConnections, connectionState, connect, disconnect, cancelConnect, deleteConnection } =
    useConnectionStore();

  const getStatusColor = (status?: string) => {
    switch (status) {
      case 'connected': return 'bg-green-500';
      case 'connecting': return 'bg-blue-500 animate-pulse';
      case 'error': return 'bg-red-500';
      case 'reconnecting': return 'bg-yellow-500 animate-pulse';
      default: return 'bg-zinc-600';
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-2 shrink-0">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Connections
        </span>
        <button
          onClick={onNewConnection}
          className="p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded transition-colors"
          title="New Connection"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {savedConnections.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
            <Unplug className="w-8 h-8 mb-2" />
            <p className="text-xs">No saved connections</p>
            <button
              onClick={onNewConnection}
              className="text-xs text-blue-400 hover:text-blue-300 mt-1"
            >
              Add a connection
            </button>
          </div>
        ) : (
          savedConnections.map((conn) => {
            const isActive = connectionState?.connectionId === conn.id;
            const status = isActive ? connectionState?.status : undefined;

            return (
              <div
                key={conn.id}
                className={cn(
                  'group flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-accent/50 transition-colors',
                  isActive && 'bg-accent/30'
                )}
              >
                <span className={cn('w-2 h-2 rounded-full shrink-0', getStatusColor(status))} />

                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{conn.name}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    {conn.username}@{conn.host}:{conn.sshPort}
                  </div>
                </div>

                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  {status === 'connected' && (
                    <button
                      onClick={(e) => { e.stopPropagation(); disconnect(); }}
                      className="p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded"
                      title="Disconnect"
                    >
                      <Unplug className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {status === 'connecting' && (
                    <button
                      onClick={(e) => { e.stopPropagation(); cancelConnect(); }}
                      className="p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded"
                      title="Cancel"
                    >
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    </button>
                  )}
                  {!status && (
                    <button
                      onClick={(e) => { e.stopPropagation(); connect(conn); }}
                      className="p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded"
                      title="Connect"
                    >
                      <Unplug className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={(e) => { e.stopPropagation(); onEditConnection(conn); }}
                    className="p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded"
                    title="Edit"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm(`Delete connection "${conn.name}"?`)) {
                        deleteConnection(conn.id);
                      }
                    }}
                    className="p-1 text-muted-foreground hover:text-destructive hover:bg-accent rounded"
                    title="Delete"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
