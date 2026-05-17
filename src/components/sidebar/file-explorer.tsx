import { RefreshCw, ChevronUp, HardDrive } from 'lucide-react';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useConnectionStore } from '@/stores/connection-store';
import { FileTreeItem } from './file-tree-item';
import { useEditorStore } from '@/stores/editor-store';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { FileNode } from '@/types/file';

export function FileExplorer() {
  const { rootNodes, children, currentPath, isLoading, error, expandedPaths, loadDirectory, refresh, navigateTo } =
    useFileExplorerStore();
  const connectionState = useConnectionStore((s) => s.connectionState);
  const openRemoteFile = useEditorStore((s) => s.openRemoteFile);

  const handleFileClick = (node: FileNode) => {
    openRemoteFile(node.path, node.name);
  };

  if (connectionState?.status !== 'connected') {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Explorer
        </div>
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <HardDrive className="w-8 h-8" />
          <p className="text-xs">No connection</p>
          <p className="text-xs text-muted-foreground/60">Connect to a server to browse files</p>
        </div>
      </div>
    );
  }

  // Flatten tree for rendering
  const renderItems = (): { node: FileNode; level: number }[] => {
    const items: { node: FileNode; level: number }[] = [];

    const addNodes = (nodes: FileNode[], level: number) => {
      for (const node of nodes) {
        items.push({ node, level });
        if (node.type === 'directory' && expandedPaths.has(node.path)) {
          const childNodes = children[node.path] ?? [];
          addNodes(childNodes, level + 1);
        }
      }
    };

    addNodes(rootNodes, 0);
    return items;
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-2 shrink-0">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Explorer
        </span>
        <div className="flex items-center gap-0.5">
          <button
            onClick={refresh}
            className="p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded transition-colors"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              const parentPath = currentPath.split('/').slice(0, -1).join('/') || '/';
              navigateTo(parentPath);
            }}
            className="p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded transition-colors"
            title="Navigate Up"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {currentPath && (
        <div className="px-3 py-1 text-xs text-muted-foreground/80 border-b border-border truncate">
          {currentPath}
        </div>
      )}

      {error && (
        <div className="px-3 py-2 text-xs text-destructive">{error}</div>
      )}

      <ScrollArea className="flex-1">
        <div className="py-0.5">
          {isLoading && rootNodes.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
              Loading...
            </div>
          ) : rootNodes.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
              Empty directory
            </div>
          ) : (
            renderItems().map(({ node, level }) => (
              <FileTreeItem
                key={node.path}
                node={node}
                level={level}
                onFileClick={handleFileClick}
              />
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
