import { Plus, Unplug, Trash2, Pencil, X, Loader2, RefreshCw, FolderOpen, Server } from 'lucide-react';
import { useConnectionStore } from '@/stores/connection-store';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { isLocalConnection } from '@/types/connection';
import { cn } from '@/lib/utils';
import { confirmCloseTabsForWorkspaceSwitch } from '@/lib/workspace-switch';
import type { ConnectionConfig } from '@/types/connection';

interface ConnectionSidebarProps {
  onNewConnection: () => void;
  onEditConnection: (config: ConnectionConfig) => void;
  onOpenLocalFolder: () => void;
}

export function ConnectionSidebar({ onNewConnection, onEditConnection, onOpenLocalFolder }: ConnectionSidebarProps) {
  const { savedConnections, connectionState, connect, disconnect, cancelConnect, deleteConnection } =
    useConnectionStore();
  const loadDirectory = useFileExplorerStore((s) => s.loadDirectory);
  const currentPath = useFileExplorerStore((s) => s.currentPath);

  const iconButtonClass =
    'p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent active:scale-90 transition-colors';

  return (
    <div className="flex flex-col h-full">
      <div className="flex h-10 items-center justify-between px-4 shrink-0 border-b border-border/50">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70">
          Connections
        </span>
        <button
          onClick={onNewConnection}
          className="grid h-7 w-7 -mr-1.5 place-items-center rounded-md text-muted-foreground/80 hover:text-foreground hover:bg-accent active:scale-90 cursor-pointer"
          title="New Connection"
          aria-label="New Connection"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2.5 space-y-1.5">
        {savedConnections.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-6 text-center text-muted-foreground">
            <div className="grid h-12 w-12 place-items-center rounded-2xl border border-border/60 bg-secondary/40">
              <Unplug className="w-5 h-5 opacity-60" strokeWidth={1.6} />
            </div>
            <p className="text-xs font-medium text-foreground/80 mt-3">No saved connections</p>
            <p className="text-[11px] leading-relaxed text-muted-foreground/60 mt-1">
              Add a server to connect over SSH, or open a local folder below
            </p>
            <button
              onClick={onNewConnection}
              className="text-[11px] font-medium text-primary hover:text-primary/80 mt-2.5 cursor-pointer"
            >
              Add a connection
            </button>
          </div>
        ) : (
          savedConnections.map((conn) => {
            const isLocal = isLocalConnection(conn);
            const isActive = connectionState?.connectionId === conn.id;
            const status = isActive ? connectionState?.status : undefined;
            const isConnecting = status === 'connecting';
            const isConnected = status === 'connected';
            const isError = status === 'error';
            const localFolder = conn.localPath ?? conn.workspacePath ?? conn.defaultPath ?? '';
            const subtitle = isConnecting
              ? isLocal
                ? 'Opening...'
                : 'Connecting...'
              : isError
                ? 'Click to retry'
                : isConnected
                  ? isLocal
                    ? 'Local folder'
                    : 'Connected'
                  : isLocal
                    ? localFolder || 'Local folder'
                    : `${conn.username}@${conn.host}`;

            return (
              <div
                key={conn.id}
                className={cn(
                  'group relative flex items-center gap-3 rounded-xl border px-3 py-2.5 cursor-pointer transition-all duration-200 select-none',
                  isConnected && 'border-emerald-500/20 bg-emerald-500/[0.06] hover:bg-emerald-500/[0.09]',
                  isConnecting && 'border-sky-500/20 bg-sky-500/[0.06]',
                  isError && 'border-red-500/20 bg-red-500/[0.06] hover:bg-red-500/[0.09]',
                  !status && 'border-transparent hover:border-border/70 hover:bg-accent/40'
                )}
                onClick={async () => {
                  if (status === 'connecting' || status === 'connected') return;

                  // If there's an error state, disconnect first to clean up
                  if (status === 'error') {
                    try {
                      await disconnect();
                    } catch {}
                  }

                  // Switching to another host/folder closes tabs from the old workspace.
                  if (connectionState?.connectionId !== conn.id && !confirmCloseTabsForWorkspaceSwitch()) {
                    return;
                  }

                  connect(conn);
                }}
                onContextMenu={(e) => e.preventDefault()}
              >
                {/* Icon with status badge */}
                <div className={cn(
                  'relative flex items-center justify-center w-9 h-9 rounded-[10px] shrink-0 transition-colors',
                  isConnected && 'bg-emerald-500/12 text-emerald-400',
                  isConnecting && 'bg-sky-500/12 text-sky-400',
                  isError && 'bg-red-500/12 text-red-400',
                  !status && 'bg-secondary text-muted-foreground group-hover:text-foreground'
                )}>
                  {isConnecting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isError ? (
                    <Unplug className="w-4 h-4" />
                  ) : isLocal ? (
                    <FolderOpen className="w-4 h-4" strokeWidth={1.8} />
                  ) : (
                    <Server className="w-4 h-4" strokeWidth={1.8} />
                  )}
                  {isConnected && (
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-sidebar shadow-[0_0_8px_emerald]" />
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className={cn(
                    'text-[13px] font-medium tracking-[-0.005em] truncate',
                    isError && 'text-red-400'
                  )}>
                    {conn.name}
                  </div>
                  <div
                    className={cn(
                      'text-[11px] truncate mt-0.5',
                      isConnecting
                        ? 'text-sky-400'
                        : isError
                          ? 'text-red-400/80'
                          : isConnected
                            ? 'text-emerald-400/90'
                            : 'text-muted-foreground',
                      !isLocal && 'font-normal'
                    )}
                    title={isLocal && !status ? localFolder : undefined}
                  >
                    {subtitle}
                  </div>
                  {isConnected && conn.workspacePath && (
                    <button
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (conn.workspacePath && conn.workspacePath !== currentPath) {
                          await loadDirectory(conn.workspacePath);
                        }
                      }}
                      className={cn(
                        'flex items-center gap-1 mt-1.5 px-1.5 py-0.5 -ml-1.5 rounded-md text-[11px] truncate max-w-full transition-colors cursor-pointer',
                        conn.workspacePath === currentPath
                          ? 'text-primary bg-primary/10'
                          : 'text-muted-foreground hover:text-foreground hover:bg-accent/60'
                      )}
                      title={conn.workspacePath}
                    >
                      <FolderOpen className="w-3 h-3 shrink-0" />
                      <span className="truncate">{conn.workspacePath.split('/').pop() || conn.workspacePath}</span>
                    </button>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-0.5 shrink-0">
                  {isConnecting && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        cancelConnect();
                      }}
                      className="p-1.5 rounded-md text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      title="Cancel"
                      aria-label="Cancel connection"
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
                      className="p-1.5 rounded-md text-muted-foreground hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                      title="Retry"
                      aria-label="Retry connection"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  )}

                  {!isConnecting && !isError && (
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
                      {isConnected && (
                        <button
                          onClick={(e) => { e.stopPropagation(); disconnect(); }}
                          className={iconButtonClass}
                          title="Disconnect"
                          aria-label="Disconnect"
                        >
                          <Unplug className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={(e) => { e.stopPropagation(); onEditConnection(conn); }}
                        className={iconButtonClass}
                        title="Edit"
                        aria-label="Edit connection"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteConnection(conn.id);
                        }}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-red-400 hover:bg-red-500/10 active:scale-90 transition-colors"
                        title="Remove"
                        aria-label="Remove connection"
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

      {/* Local folder shortcut */}
      <div className="shrink-0 p-2.5 pt-0">
        <button
          type="button"
          onClick={onOpenLocalFolder}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border/70 text-[11px] font-medium text-muted-foreground transition-colors hover:border-border hover:bg-accent/40 hover:text-foreground cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          Open Local Folder
        </button>
      </div>
    </div>
  );
}
