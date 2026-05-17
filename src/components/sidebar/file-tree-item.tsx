import { cn } from '@/lib/utils';
import { File, Folder, FolderOpen, ChevronRight, Loader2 } from 'lucide-react';
import type { FileNode } from '@/types/file';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface FileTreeItemProps {
  node: FileNode;
  level: number;
  onFileClick: (node: FileNode) => void;
}

export function FileTreeItem({ node, level, onFileClick }: FileTreeItemProps) {
  const { expandedPaths, toggleExpanded, selectedPath, selectPath } = useFileExplorerStore();
  const isExpanded = expandedPaths.has(node.path);
  const isSelected = selectedPath === node.path;
  const isDir = node.type === 'directory';

  const handleClick = () => {
    selectPath(node.path);
    if (isDir) {
      toggleExpanded(node.path);
    } else {
      onFileClick(node);
    }
  };

  const getFileIcon = () => {
    if (isDir) {
      return isExpanded ? (
        <FolderOpen className="w-4 h-4 text-blue-400 shrink-0" />
      ) : (
        <Folder className="w-4 h-4 text-blue-400 shrink-0" />
      );
    }
    return <File className="w-4 h-4 text-muted-foreground shrink-0" />;
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <div
          className={cn(
            'flex items-center gap-1 py-0.5 pr-2 cursor-pointer hover:bg-accent/50 text-sm group',
            isSelected && 'bg-accent text-accent-foreground'
          )}
          style={{ paddingLeft: `${level * 12 + 8}px` }}
          onClick={handleClick}
        >
          {isDir ? (
            <ChevronRight
              className={cn(
                'w-3.5 h-3.5 shrink-0 transition-transform text-muted-foreground',
                isExpanded && 'rotate-90'
              )}
            />
          ) : (
            <span className="w-3.5 shrink-0" />
          )}
          {getFileIcon()}
          <span className="truncate ml-0.5">{node.name}</span>
        </div>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        {isDir && (
          <>
            <DropdownMenuItem
              onClick={(e) => {
                e.stopPropagation();
                const name = prompt('New file name:');
                if (name) {
                  useFileExplorerStore.getState().createFile(node.path, name);
                }
              }}
            >
              New File
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={(e) => {
                e.stopPropagation();
                const name = prompt('New folder name:');
                if (name) {
                  useFileExplorerStore.getState().createDirectory(node.path, name);
                }
              }}
            >
              New Folder
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem
          onClick={(e) => {
            e.stopPropagation();
            const newName = prompt('Rename to:', node.name);
            if (newName && newName !== node.name) {
              const parentPath = node.path.substring(0, node.path.lastIndexOf('/'));
              useFileExplorerStore.getState().renameItem(node.path, `${parentPath}/${newName}`);
            }
          }}
        >
          Rename
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onClick={(e) => {
            e.stopPropagation();
            if (confirm(`Delete "${node.name}"?`)) {
              useFileExplorerStore.getState().deleteItem(node.path, isDir);
            }
          }}
        >
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
