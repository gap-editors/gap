import { cn } from '@/lib/utils';
import { File, Folder, FolderOpen, ChevronRight, FilePlus2, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import type { FileNode } from '@/types/file';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useState, useEffect, useRef } from 'react';

interface FileTreeItemProps {
  node: FileNode;
  level: number;
  onFileClick: (node: FileNode) => void;
  onCreateFile?: (parentPath: string) => void;
  onCreateFolder?: (parentPath: string) => void;
  onRename?: (path: string, currentName: string) => void;
}

export function FileTreeItem({ node, level, onFileClick, onCreateFile, onCreateFolder, onRename }: FileTreeItemProps) {
  const { expandedPaths, toggleExpanded, selectedPath, selectPath, deleteItem } = useFileExplorerStore();
  const isExpanded = expandedPaths.has(node.path);
  const isSelected = selectedPath === node.path;
  const isDir = node.isDir;
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(node.name);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const itemRef = useRef<HTMLDivElement>(null);

  // Auto-scroll into view when selected
  useEffect(() => {
    if (isSelected && itemRef.current) {
      itemRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [isSelected]);

  // Focus rename input
  useEffect(() => {
    if (isRenaming && renameInputRef.current) {
      renameInputRef.current.focus();
      // Select name without extension
      const dotIndex = renameValue.lastIndexOf('.');
      renameInputRef.current.setSelectionRange(
        0,
        dotIndex > 0 ? dotIndex : renameValue.length
      );
    }
  }, [isRenaming, renameValue]);

  const handleClick = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (isRenaming) return;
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

  const handleStartRename = () => {
    closeContextMenu();
    setRenameValue(node.name);
    setIsRenaming(true);
  };

  const handleRenameSubmit = async () => {
    const newName = renameValue.trim();
    if (newName && newName !== node.name) {
      const parentPath = node.path.substring(0, node.path.lastIndexOf('/'));
      const newPath = `${parentPath}/${newName}`;
      await useFileExplorerStore.getState().renameItem(node.path, newPath);
    }
    setIsRenaming(false);
  };

  const handleRenameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleRenameSubmit();
    } else if (e.key === 'Escape') {
      setIsRenaming(false);
    }
  };

  const handleDelete = () => {
    closeContextMenu();
    // Use a more VSCode-like approach with a simple confirmation
    const confirmMsg = isDir
      ? `Are you sure you want to delete '${node.name}' and its contents?`
      : `Are you sure you want to delete '${node.name}'?`;
    if (confirm(confirmMsg)) {
      deleteItem(node.path, isDir);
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
    <>
      <div
        ref={itemRef}
        data-tree-item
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
        {isRenaming ? (
          <input
            ref={renameInputRef}
            className="flex-1 min-w-0 h-5 px-1 text-sm bg-transparent border border-ring rounded-sm outline-none"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={handleRenameKeyDown}
            onBlur={handleRenameSubmit}
          />
        ) : (
          <span className="truncate ml-0.5">{node.name}</span>
        )}
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={closeContextMenu}
            onContextMenu={(e) => { e.preventDefault(); closeContextMenu(); }}
          />
          <div
            className="fixed z-50 min-w-40 bg-popover border border-border rounded-lg shadow-lg p-1 text-sm"
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
            {isDir && (
              <>
                <button
                  className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors flex items-center gap-2"
                  onClick={() => {
                    onCreateFile?.(node.path);
                    closeContextMenu();
                  }}
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  New File
                </button>
                <button
                  className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors flex items-center gap-2"
                  onClick={() => {
                    onCreateFolder?.(node.path);
                    closeContextMenu();
                  }}
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  New Folder
                </button>
                <div className="my-1 border-t border-border" />
              </>
            )}
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors flex items-center gap-2"
              onClick={handleStartRename}
            >
              <Pencil className="w-3.5 h-3.5" />
              Rename
            </button>
            <div className="my-1 border-t border-border" />
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors flex items-center gap-2 text-destructive"
              onClick={handleDelete}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </>
      )}
    </>
  );
}
