import { cn } from '@/lib/utils';
import { File, Folder, FolderOpen, ChevronRight } from 'lucide-react';
import type { FileNode } from '@/types/file';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useState, useEffect, useRef } from 'react';

interface FileTreeItemProps {
  node: FileNode;
  level: number;
  onFileClick: (node: FileNode) => void;
}

export function FileTreeItem({ node, level, onFileClick }: FileTreeItemProps) {
  const { expandedPaths, toggleExpanded, selectedPath, selectPath } = useFileExplorerStore();
  const isExpanded = expandedPaths.has(node.path);
  const isSelected = selectedPath === node.path;
  const isDir = node.isDir;
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const itemRef = useRef<HTMLDivElement>(null);

  // Auto-scroll into view when selected
  useEffect(() => {
    if (isSelected && itemRef.current) {
      itemRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [isSelected]);

  const handleClick = (e: React.MouseEvent) => {
    // Only handle left click
    if (e.button !== 0) return;

    e.preventDefault();
    selectPath(node.path);
    if (isDir) {
      toggleExpanded(node.path);
    } else {
      onFileClick(node);
    }
    setContextMenu(null);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    selectPath(node.path);
    setContextMenu({ x: e.clientX, y: e.clientY });
  };

  const closeContextMenu = () => {
    setContextMenu(null);
  };

  const handleNewFile = () => {
    const name = prompt('New file name:');
    if (name) {
      useFileExplorerStore.getState().createFile(node.path, name);
    }
    closeContextMenu();
  };

  const handleNewFolder = () => {
    const name = prompt('New folder name:');
    if (name) {
      useFileExplorerStore.getState().createDirectory(node.path, name);
    }
    closeContextMenu();
  };

  const handleRename = () => {
    const newName = prompt('Rename to:', node.name);
    if (newName && newName !== node.name) {
      const parentPath = node.path.substring(0, node.path.lastIndexOf('/'));
      useFileExplorerStore.getState().renameItem(node.path, `${parentPath}/${newName}`);
    }
    closeContextMenu();
  };

  const handleDelete = () => {
    if (confirm(`Delete "${node.name}"?`)) {
      useFileExplorerStore.getState().deleteItem(node.path, isDir);
    }
    closeContextMenu();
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
    <>
      <div
        ref={itemRef}
        className={cn(
          'flex items-center gap-1 py-0.5 pr-2 cursor-pointer hover:bg-accent/50 text-sm select-none',
          isSelected && 'bg-accent text-accent-foreground'
        )}
        style={{ paddingLeft: `${level * 12 + 8}px` }}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        title={node.name}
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

      {/* Context Menu */}
      {contextMenu && (
        <>
          {/* Backdrop to close menu */}
          <div
            className="fixed inset-0 z-40"
            onClick={closeContextMenu}
            onContextMenu={(e) => { e.preventDefault(); closeContextMenu(); }}
          />

          {/* Menu */}
          <div
            className="fixed z-50 min-w-32 bg-popover border border-border rounded-lg shadow-lg p-1 text-sm"
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
            {isDir && (
              <>
                <button
                  className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors"
                  onClick={handleNewFile}
                >
                  New File
                </button>
                <button
                  className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors"
                  onClick={handleNewFolder}
                >
                  New Folder
                </button>
                <div className="my-1 border-t border-border" />
              </>
            )}
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors"
              onClick={handleRename}
            >
              Rename
            </button>
            <div className="my-1 border-t border-border" />
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors text-destructive"
              onClick={handleDelete}
            >
              Delete
            </button>
          </div>
        </>
      )}
    </>
  );
}
