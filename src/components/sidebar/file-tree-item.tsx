import { cn } from '@/lib/utils';
import { File, Folder, FolderOpen, ChevronRight, FilePlus2, FolderPlus, Pencil, Trash2, AlertTriangle, Download } from 'lucide-react';
import type { FileNode } from '@/types/file';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useFileTransferStore } from '@/stores/file-transfer-store';
import { useState, useEffect, useRef } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';

interface FileTreeItemProps {
  node: FileNode;
  level: number;
  onFileClick: (node: FileNode) => void;
  onCreateFile?: (parentPath: string) => void;
  onCreateFolder?: (parentPath: string) => void;
  onDragOverChange?: (path: string | null) => void;
}

export function FileTreeItem({ node, level, onFileClick, onCreateFile, onCreateFolder, onDragOverChange }: FileTreeItemProps) {
  const { expandedPaths, toggleExpanded, selectedPath, selectPath, deleteItem, refresh } = useFileExplorerStore();
  const downloadViaScp = useFileTransferStore((s) => s.downloadViaScp);
  const uploadViaSftp = useFileTransferStore((s) => s.uploadViaSftp);
  const isExpanded = expandedPaths.has(node.path);
  const isSelected = selectedPath === node.path;
  const isDir = node.isDir;
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(node.name);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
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

  const handleDeleteClick = () => {
    closeContextMenu();
    setShowDeleteConfirm(true);
  };

  const handleConfirmDelete = () => {
    deleteItem(node.path, isDir);
    setShowDeleteConfirm(false);
  };

  const handleDownload = async () => {
    closeContextMenu();

    try {
      if (isDir) {
        // For directories, ask user to select a folder to save to
        const selectedPath = await open({
          directory: true,
          multiple: false,
          title: `Select folder to save '${node.name}'`,
        });

        if (selectedPath) {
          const localPath = `${selectedPath}/${node.name}`;
          await downloadViaScp(node.path, localPath, true);
        }
      } else {
        // For files, ask user to select save location
        // Extract extension for filter, but don't force it
        const ext = node.name.includes('.') ? node.name.split('.').pop() : '';
        const selectedPath = await save({
          defaultPath: node.name,
          filters: ext ? [
            {
              name: `${ext.toUpperCase()} Files`,
              extensions: [ext],
            },
            {
              name: 'All Files',
              extensions: ['*'],
            },
          ] : undefined,
          title: `Save '${node.name}'`,
        });

        if (selectedPath) {
          await downloadViaScp(node.path, selectedPath, false);
        }
      }
    } catch (error) {
      console.error('Download failed:', error);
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
          isSelected && 'bg-accent text-accent-foreground',
          isDragOver && isDir && 'bg-blue-500/20 ring-1 ring-blue-500'
        )}
        style={{ paddingLeft: `${level * 12 + 8}px` }}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        onDragEnter={(e) => {
          if (!isDir) return;
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(true);
          onDragOverChange?.(node.path);
        }}
        onDragOver={(e) => {
          if (!isDir) return;
          e.preventDefault();
          e.stopPropagation();
        }}
        onDragLeave={(e) => {
          if (!isDir) return;
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(false);
          onDragOverChange?.(null);
        }}
        onDrop={async (e) => {
          if (!isDir) return;
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(false);
          onDragOverChange?.(null);

          // Handle file drop from external
          if (e.dataTransfer.types.includes('Files')) {
            const files = Array.from(e.dataTransfer.files);
            for (const file of files) {
              // @ts-ignore - path is available in Tauri
              if (file.path) {
                // @ts-ignore
                const localPath = file.path;
                // @ts-ignore
                const remotePath = `${node.path}/${file.name}`;
                // @ts-ignore
                const isDirectory = file.type === '' && file.size === 0;
                await uploadViaSftp(localPath, remotePath, isDirectory);
              }
            }
            refresh();
          }
        }}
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
              onClick={handleDownload}
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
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
              onClick={handleDeleteClick}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </>
      )}

      {/* Delete Confirmation Dialog */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setShowDeleteConfirm(false)}
          />
          <div className="relative bg-zinc-900 border border-border rounded-lg shadow-xl w-full max-w-sm mx-4">
            <div className="p-4">
              <div className="flex items-start gap-3">
                <div className="shrink-0 w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5 text-destructive" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-medium">Confirm Delete</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {isDir ? (
                      <>
                        Are you sure you want to delete <span className="text-foreground font-medium">'{node.name}'</span> and all its contents? This action cannot be undone.
                      </>
                    ) : (
                      <>
                        Are you sure you want to permanently delete <span className="text-foreground font-medium">'{node.name}'</span>? This action cannot be undone.
                      </>
                    )}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 px-4 py-3 border-t border-border bg-muted/30 rounded-b-lg">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors rounded hover:bg-accent"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-3 py-1.5 text-sm bg-destructive hover:bg-destructive/90 text-white rounded transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
