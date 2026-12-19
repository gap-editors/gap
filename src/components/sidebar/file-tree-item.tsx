import { cn, clampMenuPosition } from '@/lib/utils';
import { Folder, FolderOpen, ChevronRight, FilePlus2, FolderPlus, Pencil, Trash2, AlertTriangle, Download } from 'lucide-react';
import { FileTypeIcon } from '@/components/common/file-type-icon';
import type { FileNode } from '@/types/file';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useFileTransferStore } from '@/stores/file-transfer-store';
import { Button } from '@/components/ui/button';
import { useState, useEffect, useRef, useCallback } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import { useEditorStore } from '@/stores/editor-store';

interface FileTreeItemProps {
  node: FileNode;
  level: number;
  onFileClick: (node: FileNode) => void;
  onCreateFile?: (parentPath: string) => void;
  onCreateFolder?: (parentPath: string) => void;
  isDragOver?: boolean;
}

export function FileTreeItem({ node, level, onFileClick, onCreateFile, onCreateFolder, isDragOver }: FileTreeItemProps) {
  const { expandedPaths, toggleExpanded, selectedPath, selectPath, deleteItem } = useFileExplorerStore();
  const downloadViaScp = useFileTransferStore((s) => s.downloadViaScp);
  const isExpanded = expandedPaths.has(node.path);
  const isSelected = selectedPath === node.path;
  const isDir = node.isDir;
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(node.name);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const itemRef = useRef<HTMLDivElement>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hover prefetch: start loading file content after 300ms hover
  const handleMouseEnter = useCallback(() => {
    if (isDir) return;
    hoverTimerRef.current = setTimeout(() => {
      useEditorStore.getState().prefetchFile(node.path);
    }, 300);
  }, [isDir, node.path]);

  const handleMouseLeave = useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  // Auto-scroll into view when selected
  useEffect(() => {
    if (isSelected && itemRef.current) {
      itemRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [isSelected]);

  // Clean up hover timer on unmount
  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);

  // Dismiss context menu / delete dialog with Escape
  useEffect(() => {
    if (!contextMenu && !showDeleteConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (contextMenu) setContextMenu(null);
      if (showDeleteConfirm) setShowDeleteConfirm(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextMenu, showDeleteConfirm]);

  // Focus rename input
  useEffect(() => {
    if (isRenaming && renameInputRef.current) {
      renameInputRef.current.focus();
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
    setContextMenu(clampMenuPosition(e.clientX, e.clientY, 190, 268));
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
        <FolderOpen className="w-4 h-4 text-primary/85 shrink-0" strokeWidth={1.8} />
      ) : (
        <Folder className="w-4 h-4 text-primary/85 shrink-0" strokeWidth={1.8} />
      );
    }
    return <FileTypeIcon fileName={node.name} size={14} />;
  };

  const menuItemClass =
    'w-full text-left px-2.5 py-1.5 rounded-md transition-colors flex items-center gap-2 text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground';

  return (
    <>
      <div
        ref={itemRef}
        data-tree-item
        data-dir-path={isDir ? node.path : undefined}
        className={cn(
          'flex items-center gap-1.5 mx-1.5 my-px min-h-[28px] py-1 pr-2 rounded-lg cursor-pointer text-[13px] tracking-[-0.003em] select-none transition-[background-color,box-shadow,color] duration-150',
          'hover:bg-accent/40',
          isSelected && 'bg-primary/[0.09] text-foreground ring-1 ring-inset ring-primary/25',
          isDragOver && isDir && 'bg-primary/12 ring-1 ring-inset ring-primary/50'
        )}
        style={{ paddingLeft: `${level * 12 + 8}px` }}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        title={node.name}
      >
        {isDir ? (
          <ChevronRight
            className={cn(
              'w-3.5 h-3.5 shrink-0 transition-transform duration-150 text-muted-foreground/70',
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
            className="flex-1 min-w-0 h-6 px-1.5 text-[13px] bg-background border border-primary/50 ring-2 ring-primary/15 rounded-md outline-none"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={handleRenameKeyDown}
            onBlur={handleRenameSubmit}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span className={cn('truncate ml-0.5', isSelected ? 'text-foreground' : 'text-foreground/85')}>
            {node.name}
          </span>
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
            role="menu"
            className="fixed z-50 min-w-44 origin-top-left animate-in fade-in-0 zoom-in-95 duration-150 bg-popover/95 backdrop-blur-xl border border-border rounded-xl shadow-2xl shadow-black/40 p-1.5 ring-1 ring-inset ring-white/5"
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
            {isDir && (
              <>
                <button
                  role="menuitem"
                  className={menuItemClass}
                  onClick={() => {
                    onCreateFile?.(node.path);
                    closeContextMenu();
                  }}
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  New File
                </button>
                <button
                  role="menuitem"
                  className={menuItemClass}
                  onClick={() => {
                    onCreateFolder?.(node.path);
                    closeContextMenu();
                  }}
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  New Folder
                </button>
                <div className="my-1 h-px bg-border/70" />
              </>
            )}
            <button role="menuitem" className={menuItemClass} onClick={handleDownload}>
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
            <button role="menuitem" className={menuItemClass} onClick={handleStartRename}>
              <Pencil className="w-3.5 h-3.5" />
              Rename
            </button>
            <div className="my-1 h-px bg-border/70" />
            <button
              role="menuitem"
              className="w-full text-left px-2.5 py-1.5 rounded-md transition-colors flex items-center gap-2 text-[13px] text-destructive hover:bg-destructive/10"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="delete-confirm-title">
          <div
            className="absolute inset-0 bg-black/55 backdrop-blur-[2px] animate-in fade-in-0 duration-200"
            onClick={() => setShowDeleteConfirm(false)}
          />
          <div className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl shadow-black/50 ring-1 ring-inset ring-white/5 animate-in fade-in-0 zoom-in-95 duration-200">
            <div className="p-5">
              <div className="flex items-start gap-3.5">
                <div className="shrink-0 grid h-10 w-10 place-items-center rounded-xl bg-destructive/12 text-destructive ring-1 ring-inset ring-destructive/20">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 id="delete-confirm-title" className="text-[15px] font-semibold tracking-tight">Confirm Delete</h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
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
            <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-border/60 bg-muted/30">
              <Button type="button" variant="secondary" onClick={() => setShowDeleteConfirm(false)} autoFocus>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleConfirmDelete}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
