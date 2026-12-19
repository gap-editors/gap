import { RefreshCw, HardDrive, FolderOpen, Folder, FilePlus2, FolderPlus, File, AlertTriangle, Loader2 } from 'lucide-react';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useConnectionStore } from '@/stores/connection-store';
import { isLocalConnection } from '@/types/connection';
import { pickAndOpenLocalFolder } from '@/lib/local-folder';
import { FileTreeItem } from './file-tree-item';
import { useEditorStore } from '@/stores/editor-store';
import { useFileTransferStore } from '@/stores/file-transfer-store';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import type { FileNode } from '@/types/file';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { emit } from '@tauri-apps/api/event';
import { cn, clampMenuPosition } from '@/lib/utils';

interface LocalPathInfo {
  path: string;
  is_dir: boolean;
}

// Inline input for creating new file/folder in the tree
const InlineCreateInput = React.forwardRef<HTMLInputElement, {
  type: 'file' | 'folder';
  level: number;
  onSubmit: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onCancel: () => void;
}>(({ type, level, onSubmit, onKeyDown, onCancel }, ref) => {
  return (
    <div
      className="flex items-center gap-1 py-0.5 pr-2 text-sm select-none"
      style={{ paddingLeft: `${level * 12 + 8}px` }}
    >
      <span className="w-3.5 shrink-0" />
      {type === 'folder' ? (
        <Folder className="w-4 h-4 text-blue-400 shrink-0" />
      ) : (
        <File className="w-4 h-4 text-muted-foreground shrink-0" />
      )}
      <input
        ref={ref}
        className="flex-1 min-w-0 h-6 px-1.5 text-[13px] bg-background border border-primary/50 ring-2 ring-primary/15 rounded-md outline-none placeholder:text-muted-foreground/50"
        placeholder={type === 'folder' ? 'folder name' : 'file name'}
        onKeyDown={onKeyDown}
        onBlur={(e) => {
          if (e.currentTarget.value.trim()) {
            onSubmit();
          } else {
            onCancel();
          }
        }}
      />
    </div>
  );
});
InlineCreateInput.displayName = 'InlineCreateInput';

export function FileExplorer() {
  const { rootNodes, children, currentPath, isLoading, error, expandedPaths, refresh, createFile, createDirectory, toggleExpanded, selectedPath, selectPath } =
    useFileExplorerStore();
  const connectionState = useConnectionStore((s) => s.connectionState);
  const savedConnections = useConnectionStore((s) => s.savedConnections);
  const isLocalActive = isLocalConnection(
    savedConnections.find((c) => c.id === connectionState?.connectionId)
  );
  const openRemoteFile = useEditorStore((s) => s.openRemoteFile);
  const uploadViaSftp = useFileTransferStore((s) => s.uploadViaSftp);

  // Inline creation state
  const [creatingIn, setCreatingIn] = useState<{ parentPath: string; type: 'file' | 'folder' } | null>(null);
  const createInputRef = useRef<HTMLInputElement>(null);
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);

  // Drag and drop state for Tauri v2
  const [isDraggingExternal, setIsDraggingExternal] = useState(false);
  const [dragOverPath, setDragOverPath] = useState<string | null>(null);
  const treeContainerRef = useRef<HTMLDivElement>(null);
  const autoExpandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auto-focus when creating
  useEffect(() => {
    if (creatingIn) {
      requestAnimationFrame(() => {
        createInputRef.current?.focus();
      });
    }
  }, [creatingIn]);

  // Auto-expand folder when hovering during drag for 1s
  useEffect(() => {
    if (autoExpandTimerRef.current) {
      clearTimeout(autoExpandTimerRef.current);
      autoExpandTimerRef.current = null;
    }

    if (isDraggingExternal && dragOverPath && !expandedPaths.has(dragOverPath)) {
      autoExpandTimerRef.current = setTimeout(() => {
        toggleExpanded(dragOverPath);
        autoExpandTimerRef.current = null;
      }, 1000);
    }

    return () => {
      if (autoExpandTimerRef.current) {
        clearTimeout(autoExpandTimerRef.current);
        autoExpandTimerRef.current = null;
      }
    };
  }, [isDraggingExternal, dragOverPath, expandedPaths]);

  // Set up Tauri drag-drop event listener
  useEffect(() => {
    const unlisten = getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type === 'enter') {
        setIsDraggingExternal(true);
        const pos = event.payload.position;
        const target = findDirectoryAtPosition(pos.x, pos.y);
        setDragOverPath(target);
      } else if (event.payload.type === 'over') {
        const pos = event.payload.position;
        const target = findDirectoryAtPosition(pos.x, pos.y);
        setDragOverPath(target);
      } else if (event.payload.type === 'drop') {
        setIsDraggingExternal(false);
        setDragOverPath(null);

        const paths: string[] = event.payload.paths;
        if (!paths || paths.length === 0) return;

        const pos = event.payload.position;
        const targetPath = findDirectoryAtPosition(pos.x, pos.y) || currentPath;
        if (!targetPath) return;

        handleExternalDrop(paths, targetPath);
      } else if (event.payload.type === 'leave') {
        setIsDraggingExternal(false);
        setDragOverPath(null);
      }
    });

    return () => {
      unlisten.then((fn) => fn());
    };
  }, [currentPath]);

  // Find which directory tree item is at a given screen position
  const findDirectoryAtPosition = (screenX: number, screenY: number): string | null => {
    const el = document.elementFromPoint(screenX, screenY);
    if (!el) return null;

    // Walk up to find the closest [data-tree-item] that represents a directory
    const treeItem = (el as HTMLElement).closest('[data-tree-item]') as HTMLElement | null;
    if (treeItem) {
      const path = treeItem.getAttribute('data-dir-path');
      if (path) return path;
    }

    // If dropped on blank area of the tree, use currentPath
    const container = (el as HTMLElement).closest('[data-tree-container]');
    if (container) return currentPath || null;

    return null;
  };

  // Conflict dialog state for upload
  const [conflictDialog, setConflictDialog] = useState<{
    conflicts: { localPath: string; remotePath: string; isDir: boolean; name: string }[];
    nonConflicts: { localPath: string; remotePath: string; isDir: boolean; name: string }[];
    targetPath: string;
  } | null>(null);

  // Generate a _copy name that doesn't conflict. Tries: a_copy.c, a_copy_2.c, a_copy_3.c, ...
  const generateCopyName = async (remotePath: string): Promise<string> => {
    const lastSlash = remotePath.lastIndexOf('/');
    const dir = remotePath.substring(0, lastSlash);
    const fileName = remotePath.substring(lastSlash + 1);

    const dotIndex = fileName.lastIndexOf('.');
    const baseName = dotIndex > 0 ? fileName.substring(0, dotIndex) : fileName;
    const ext = dotIndex > 0 ? fileName.substring(dotIndex) : '';

    // Try a_copy.ext
    let candidate = `${dir}/${baseName}_copy${ext}`;
    if (!(await invoke<boolean>('path_exists', { path: candidate }))) return candidate;

    // Try a_copy_2.ext, a_copy_3.ext, ...
    for (let i = 2; i <= 100; i++) {
      candidate = `${dir}/${baseName}_copy_${i}${ext}`;
      if (!(await invoke<boolean>('path_exists', { path: candidate }))) return candidate;
    }

    return `${dir}/${baseName}_copy_99${ext}`;
  };

  // Handle files dropped from the local filesystem
  const handleExternalDrop = async (localPaths: string[], targetPath: string) => {
    // Uploads are an SSH feature; local folders are edited in place.
    const { connectionState: current, savedConnections: connections } = useConnectionStore.getState();
    if (isLocalConnection(connections.find((c) => c.id === current?.connectionId))) return;
    try {
      const pathInfos = await invoke<LocalPathInfo[]>('check_local_paths', { paths: localPaths });

      const items = pathInfos.map(info => {
        const fileName = info.path.split('/').pop() || info.path.split('\\').pop() || 'unknown';
        const remotePath = `${targetPath}/${fileName}`;
        return { localPath: info.path, remotePath, isDir: info.is_dir, name: fileName };
      });

      // Check for conflicts
      const conflicts: typeof items = [];
      for (const item of items) {
        const exists = await invoke<boolean>('path_exists', { path: item.remotePath });
        if (exists) {
          conflicts.push(item);
        }
      }

      if (conflicts.length > 0) {
        const nonConflicts = items.filter(i => !conflicts.some(c => c.name === i.name));
        // Show conflict dialog
        setConflictDialog({ conflicts, nonConflicts, targetPath });
        return;
      }

      // No conflicts, upload directly
      for (const item of items) {
        await uploadViaSftp(item.localPath, item.remotePath, item.isDir);
      }
      refresh();
    } catch (error) {
      console.error('Upload failed:', error);
    }
  };

  // Handle conflict dialog resolution
  const handleConflictResolve = async (action: 'rename' | 'skip') => {
    if (!conflictDialog) return;
    const { conflicts, nonConflicts } = conflictDialog;
    setConflictDialog(null);

    // Upload non-conflicting items first
    for (const item of nonConflicts) {
      await uploadViaSftp(item.localPath, item.remotePath, item.isDir);
    }

    if (action === 'skip') {
      refresh();
      return;
    }

    // Upload conflicting items with _copy names
    for (const item of conflicts) {
      const newRemotePath = await generateCopyName(item.remotePath);
      await uploadViaSftp(item.localPath, newRemotePath, item.isDir);
    }
    refresh();
  };

  const handleCreateSubmit = async () => {
    if (!creatingIn) return;
    const name = createInputRef.current?.value.trim();
    if (!name) {
      setCreatingIn(null);
      return;
    }
    try {
      if (creatingIn.type === 'file') {
        await createFile(creatingIn.parentPath, name);
      } else {
        await createDirectory(creatingIn.parentPath, name);
      }
    } catch {
      // Error handled by store
    }
    setCreatingIn(null);
  };

  const handleCreateKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCreateSubmit();
    } else if (e.key === 'Escape') {
      setCreatingIn(null);
    }
  };

  const handleCreateInDirectory = async (parentPath: string, type: 'file' | 'folder') => {
    if (parentPath !== currentPath && !expandedPaths.has(parentPath)) {
      await toggleExpanded(parentPath);
    }
    setCreatingIn({ parentPath, type });
  };

  const findNodeByPath = (path: string): FileNode | null => {
    const search = (nodes: FileNode[]): FileNode | null => {
      for (const node of nodes) {
        if (node.path === path) return node;
        if (node.isDir && children[node.path]) {
          const found = search(children[node.path]);
          if (found) return found;
        }
      }
      return null;
    };
    return search(rootNodes);
  };

  const getTargetDirectory = (): string => {
    if (selectedPath) {
      if (selectedPath === currentPath) {
        return currentPath;
      }
      const selectedNode = findNodeByPath(selectedPath);
      if (selectedNode?.isDir) {
        return selectedPath;
      }
      const lastSlash = selectedPath.lastIndexOf('/');
      if (lastSlash > 0) {
        return selectedPath.substring(0, lastSlash);
      }
    }
    return currentPath;
  };

  const handleFileClick = (node: FileNode) => {
    openRemoteFile(node.path, node.name);
  };

  // Flatten the visible tree (respecting expanded folders) for keyboard navigation
  const visibleNodes = useMemo(() => {
    const flat: { node: FileNode; parentPath: string | null }[] = [];
    const walk = (nodes: FileNode[], parentPath: string | null) => {
      for (const node of nodes) {
        flat.push({ node, parentPath });
        if (node.isDir && expandedPaths.has(node.path)) {
          walk(children[node.path] ?? [], node.path);
        }
      }
    };
    walk(rootNodes, null);
    return flat;
  }, [rootNodes, children, expandedPaths]);

  const handleTreeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    // Let inline rename/create inputs handle their own keys (they bubble).
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;
    if (visibleNodes.length === 0) return;

    const currentIndex = visibleNodes.findIndex(({ node }) => node.path === selectedPath);
    const current = currentIndex >= 0 ? visibleNodes[currentIndex] : null;

    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        const next = visibleNodes[Math.min(visibleNodes.length - 1, currentIndex + 1)];
        if (next) selectPath(next.node.path);
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        const prev = visibleNodes[Math.max(0, currentIndex - 1)];
        if (prev) selectPath(prev.node.path);
        break;
      }
      case 'ArrowRight': {
        if (!current) break;
        e.preventDefault();
        if (current.node.isDir) {
          if (!expandedPaths.has(current.node.path)) {
            toggleExpanded(current.node.path);
          } else {
            const child = visibleNodes[currentIndex + 1];
            if (child && child.parentPath === current.node.path) selectPath(child.node.path);
          }
        }
        break;
      }
      case 'ArrowLeft': {
        if (!current) break;
        e.preventDefault();
        if (current.node.isDir && expandedPaths.has(current.node.path)) {
          toggleExpanded(current.node.path);
        } else if (current.parentPath) {
          selectPath(current.parentPath);
        }
        break;
      }
      case 'Enter': {
        if (!current) break;
        e.preventDefault();
        if (current.node.isDir) {
          toggleExpanded(current.node.path);
        } else {
          handleFileClick(current.node);
        }
        break;
      }
    }
  };

  // Close open menus/overlays with Escape
  useEffect(() => {
    if (!contextMenuPos && !conflictDialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (contextMenuPos) setContextMenuPos(null);
      if (conflictDialog) setConflictDialog(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextMenuPos, conflictDialog]);

  const renderItems = (): React.ReactNode[] => {
    const items: React.ReactNode[] = [];

    const addNodes = (nodes: FileNode[], level: number) => {
      for (const node of nodes) {
        items.push(
          <FileTreeItem
            key={node.path}
            node={node}
            level={level}
            onFileClick={handleFileClick}
            onCreateFile={(parentPath) => handleCreateInDirectory(parentPath, 'file')}
            onCreateFolder={(parentPath) => handleCreateInDirectory(parentPath, 'folder')}
            isDragOver={isDraggingExternal && dragOverPath === node.path && node.isDir}
          />
        );
        if (node.isDir && expandedPaths.has(node.path)) {
          const childNodes = children[node.path] ?? [];
          addNodes(childNodes, level + 1);
          if (creatingIn && creatingIn.parentPath === node.path) {
            items.push(
              <InlineCreateInput
                key={`create-${node.path}`}
                ref={createInputRef}
                type={creatingIn.type}
                level={level + 1}
                onSubmit={handleCreateSubmit}
                onKeyDown={handleCreateKeyDown}
                onCancel={() => setCreatingIn(null)}
              />
            );
          }
        }
      }
    };

    addNodes(rootNodes, 0);

    if (creatingIn && creatingIn.parentPath === currentPath) {
      items.push(
        <InlineCreateInput
          key="create-root"
          ref={createInputRef}
          type={creatingIn.type}
          level={0}
          onSubmit={handleCreateSubmit}
          onKeyDown={handleCreateKeyDown}
          onCancel={() => setCreatingIn(null)}
        />
      );
    }

    return items;
  };

  if (connectionState?.status !== 'connected') {
    return (
      <div className="flex flex-col h-full">
        <div className="flex h-10 shrink-0 items-center px-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70 border-b border-border/50">
          Explorer
        </div>
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground px-6 text-center">
          <div className="grid h-12 w-12 place-items-center rounded-2xl border border-border/60 bg-secondary/40">
            <HardDrive className="w-5 h-5 opacity-60" strokeWidth={1.6} />
          </div>
          <p className="text-xs font-medium text-foreground/80">No folder open</p>
          <p className="max-w-[200px] text-[11px] leading-relaxed text-muted-foreground/60">
            Open a folder on this computer, or connect to a server over SSH
          </p>
          <button
            type="button"
            onClick={() => { void pickAndOpenLocalFolder().catch(() => {}); }}
            className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground shadow-[0_8px_24px_-12px_var(--glow)] transition-all hover:bg-primary/90 active:scale-[0.98] cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Open Local Folder
          </button>
          <p className="text-[11px] text-muted-foreground/45">
            or add an SSH server in Connections
          </p>
        </div>
      </div>
    );
  }

  const handleOpenFolderClick = () => {
    if (isLocalActive) {
      void pickAndOpenLocalFolder().catch(() => {});
    } else {
      void emit('menu-open-folder');
    }
  };

  return (
    <div className="flex flex-col h-full select-none">
      <div className="flex h-10 items-center justify-between px-4 shrink-0 border-b border-border/50">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70">
          Explorer
        </span>
        <div className="flex items-center gap-0.5 -mr-1">
          {currentPath && (
            <>
              <button
                onClick={() => handleCreateInDirectory(getTargetDirectory(), 'file')}
                className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground/80 hover:text-foreground hover:bg-accent active:scale-90 cursor-pointer"
                title="New File"
                aria-label="New File"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => handleCreateInDirectory(getTargetDirectory(), 'folder')}
                className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground/80 hover:text-foreground hover:bg-accent active:scale-90 cursor-pointer"
                title="New Folder"
                aria-label="New Folder"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            onClick={handleOpenFolderClick}
            className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground/80 hover:text-foreground hover:bg-accent active:scale-90 cursor-pointer"
            title={isLocalActive ? 'Open Local Folder' : 'Open Folder'}
            aria-label="Open Folder"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={refresh}
            disabled={isLoading}
            className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground/80 hover:text-foreground hover:bg-accent active:scale-90 cursor-pointer disabled:opacity-60"
            title={isLoading ? 'Refreshing...' : 'Refresh'}
            aria-label="Refresh"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', isLoading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {currentPath && (
        <div className="flex items-center gap-1.5 mx-2.5 mt-2.5 h-7 px-2.5 rounded-lg bg-secondary/35 border border-border/45 text-[11px] text-muted-foreground shrink-0">
          <Folder className="w-3 h-3 shrink-0 text-primary/75" strokeWidth={1.8} />
          <span className="truncate font-mono tracking-[-0.01em]" title={currentPath}>{currentPath}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mx-2.5 mt-2.5 px-3 py-2 text-[11px] leading-relaxed text-destructive bg-destructive/10 border border-destructive/25 rounded-lg break-words"
        >
          {error}
        </div>
      )}

      <ScrollArea className="flex-1 h-0 mt-1.5">
        <div
          ref={treeContainerRef}
          data-tree-container
          tabIndex={0}
          aria-label="File explorer"
          onKeyDown={handleTreeKeyDown}
          className={cn(
            "py-1 min-h-full relative outline-none rounded-lg transition-shadow duration-150 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring/30",
            isDraggingExternal && dragOverPath === currentPath && "ring-2 ring-primary ring-inset bg-primary/5"
          )}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('[data-tree-item]')) return;
            if (!currentPath) return;
            selectPath(currentPath);
            (e.currentTarget as HTMLDivElement).focus({ preventScroll: true });
          }}
          onContextMenu={(e) => {
            if (!currentPath) return;
            if ((e.target as HTMLElement).closest('[data-tree-item]')) return;
            e.preventDefault();
            setContextMenuPos(clampMenuPosition(e.clientX, e.clientY, 172, 100));
          }}
        >
          {isLoading && rootNodes.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-12 text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              <span className="text-[11px]">Loading folder...</span>
            </div>
          ) : rootNodes.length === 0 && !creatingIn ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 px-6 text-center text-muted-foreground">
              <div className="grid h-12 w-12 place-items-center rounded-2xl border border-border/60 bg-secondary/40">
                <FolderOpen className="w-5 h-5 opacity-60" strokeWidth={1.6} />
              </div>
              <p className="text-xs font-medium text-foreground/80">No folder open</p>
              <p className="text-[11px] leading-relaxed text-muted-foreground/60 max-w-[190px]">
                Pick a remote folder to start browsing files
              </p>
              <button
                type="button"
                onClick={handleOpenFolderClick}
                className="text-[11px] font-medium text-primary hover:text-primary/80 cursor-pointer"
              >
                Open a folder
              </button>
            </div>
          ) : (
            renderItems()
          )}
        </div>
      </ScrollArea>

      {/* Blank area context menu */}
      {contextMenuPos && currentPath && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setContextMenuPos(null)} onContextMenu={(e) => { e.preventDefault(); setContextMenuPos(null); }} />
          <div
            role="menu"
            className="fixed z-50 min-w-40 origin-top-left animate-in fade-in-0 zoom-in-95 duration-150 bg-popover/95 backdrop-blur-xl border border-border rounded-xl shadow-2xl shadow-black/40 p-1.5 text-[13px] ring-1 ring-inset ring-white/5"
            style={{ left: contextMenuPos.x, top: contextMenuPos.y }}
          >
            <button
              role="menuitem"
              className="w-full text-left px-2.5 py-1.5 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors flex items-center gap-2"
              onClick={() => {
                setCreatingIn({ parentPath: currentPath, type: 'file' });
                setContextMenuPos(null);
              }}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              New File
            </button>
            <button
              role="menuitem"
              className="w-full text-left px-2.5 py-1.5 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors flex items-center gap-2"
              onClick={() => {
                setCreatingIn({ parentPath: currentPath, type: 'folder' });
                setContextMenuPos(null);
              }}
            >
              <FolderPlus className="w-3.5 h-3.5" />
              New Folder
            </button>
          </div>
        </>
      )}

      {/* Upload Conflict Dialog */}
      {conflictDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="upload-conflict-title">
          <div
            className="absolute inset-0 bg-black/55 backdrop-blur-[2px] animate-in fade-in-0 duration-200"
            onClick={() => setConflictDialog(null)}
          />
          <div className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl shadow-black/50 ring-1 ring-inset ring-white/5 animate-in fade-in-0 zoom-in-95 duration-200">
            <div className="p-5">
              <div className="flex items-start gap-3.5">
                <div className="shrink-0 grid h-10 w-10 place-items-center rounded-xl bg-amber-500/12 text-amber-400 ring-1 ring-inset ring-amber-500/20">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 id="upload-conflict-title" className="text-[15px] font-semibold tracking-tight">File Already Exists</h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                    The following {conflictDialog.conflicts.length === 1 ? 'file' : 'files'} already exist{conflictDialog.conflicts.length === 1 ? 's' : ''} in the target directory:
                  </p>
                  <div className="mt-2.5 max-h-32 overflow-y-auto rounded-lg border border-border/60 bg-secondary/40 px-2.5 py-1.5 space-y-0.5">
                    {conflictDialog.conflicts.map((item: { name: string }) => (
                      <div key={item.name} className="text-[11px] text-foreground/90 font-mono truncate">
                        {item.name}
                      </div>
                    ))}
                  </div>
                  <p className="mt-2.5 text-[11px] text-muted-foreground">
                    Upload with a <span className="text-foreground font-medium">_copy</span> suffix, or skip?
                  </p>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-border/60 bg-muted/30">
              <Button type="button" variant="secondary" onClick={() => setConflictDialog(null)}>
                Skip
              </Button>
              <Button type="button" onClick={() => handleConflictResolve('rename')}>
                Upload with _copy
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
