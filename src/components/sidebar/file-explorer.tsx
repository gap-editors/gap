import { RefreshCw, HardDrive, FolderOpen, Folder, Loader2, FilePlus2, FolderPlus, File, AlertTriangle } from 'lucide-react';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useConnectionStore } from '@/stores/connection-store';
import { FileTreeItem } from './file-tree-item';
import { useEditorStore } from '@/stores/editor-store';
import { useFileTransferStore } from '@/stores/file-transfer-store';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { FileNode } from '@/types/file';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { cn } from '@/lib/utils';

interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  isFile: boolean;
  isSymlink: boolean;
}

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
        className="flex-1 min-w-0 h-5 px-1 text-sm bg-transparent border border-ring rounded-sm outline-none"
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
  const { rootNodes, children, currentPath, isLoading, error, expandedPaths, refresh, loadDirectory, createFile, createDirectory, toggleExpanded, selectedPath, selectPath } =
    useFileExplorerStore();
  const connectionState = useConnectionStore((s) => s.connectionState);
  const openRemoteFile = useEditorStore((s) => s.openRemoteFile);
  const uploadViaSftp = useFileTransferStore((s) => s.uploadViaSftp);
  const [showOpenDialog, setShowOpenDialog] = useState(false);
  const [openPath, setOpenPath] = useState('');
  const [suggestions, setSuggestions] = useState<FileEntry[]>([]);
  const [selectedSuggestion, setSelectedSuggestion] = useState(-1);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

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

  const handleOpenFolder = async () => {
    if (!openPath.trim()) return;
    await loadDirectory(openPath.trim());
    setShowOpenDialog(false);
    setOpenPath('');
    setSuggestions([]);
  };

  const parsePathInput = (input: string): { parent: string; partial: string } => {
    const lastSlash = input.lastIndexOf('/');
    if (lastSlash === -1) {
      return { parent: '', partial: input };
    }
    if (lastSlash === 0) {
      return { parent: '/', partial: input.slice(1) };
    }
    return {
      parent: input.slice(0, lastSlash),
      partial: input.slice(lastSlash + 1),
    };
  };

  const fetchSuggestions = useCallback(async (path: string) => {
    const { parent, partial } = parsePathInput(path);

    if (!parent && path !== '/' && !path.startsWith('/')) {
      setSuggestions([]);
      return;
    }

    setIsLoadingSuggestions(true);
    try {
      const entries = await invoke<FileEntry[]>('list_directory', { path: parent || '/' });
      const filtered = entries
        .filter(e => e.isDir && e.name.toLowerCase().startsWith(partial.toLowerCase()))
        .slice(0, 20);
      setSuggestions(filtered);
      setSelectedSuggestion(-1);
    } catch {
      setSuggestions([]);
    } finally {
      setIsLoadingSuggestions(false);
    }
  }, []);

  useEffect(() => {
    if (!showOpenDialog) return;

    const timer = setTimeout(() => {
      if (openPath) {
        fetchSuggestions(openPath);
      } else {
        setSuggestions([]);
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [openPath, showOpenDialog, fetchSuggestions]);

  useEffect(() => {
    if (showOpenDialog) {
      setSuggestions([]);
      setSelectedSuggestion(-1);
      const conn = useConnectionStore.getState().connectionState;
      if (conn?.currentPath) {
        setOpenPath(conn.currentPath);
      }
    }
  }, [showOpenDialog]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedSuggestion >= 0 && suggestions[selectedSuggestion]) {
        const selected = suggestions[selectedSuggestion];
        setOpenPath(selected.path + '/');
        setSuggestions([]);
      } else {
        handleOpenFolder();
      }
      return;
    }

    if (e.key === 'Escape') {
      if (suggestions.length > 0) {
        setSuggestions([]);
        setSelectedSuggestion(-1);
      } else {
        setShowOpenDialog(false);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setSelectedSuggestion(prev => (prev + 1) % suggestions.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setSelectedSuggestion(prev => (prev - 1 + suggestions.length) % suggestions.length);
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      if (selectedSuggestion >= 0 && suggestions[selectedSuggestion]) {
        const selected = suggestions[selectedSuggestion];
        setOpenPath(selected.path + '/');
        setSuggestions([]);
      } else if (suggestions.length > 0) {
        setOpenPath(suggestions[0].path + '/');
        setSuggestions([]);
      }
    }
  };

  const handleSuggestionClick = (entry: FileEntry) => {
    setOpenPath(entry.path + '/');
    setSuggestions([]);
    inputRef.current?.focus();
  };

  const handleSuggestionDoubleClick = (entry: FileEntry) => {
    loadDirectory(entry.path);
    setShowOpenDialog(false);
    setOpenPath('');
    setSuggestions([]);
  };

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

  return (
    <div className="flex flex-col h-full select-none">
      <div className="flex items-center justify-between px-4 py-2 shrink-0">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Explorer
        </span>
        <div className="flex items-center gap-0.5">
          {currentPath && (
            <>
              <button
                onClick={() => handleCreateInDirectory(getTargetDirectory(), 'file')}
                className="p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded transition-colors cursor-pointer"
                title="New File"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => handleCreateInDirectory(getTargetDirectory(), 'folder')}
                className="p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded transition-colors cursor-pointer"
                title="New Folder"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            onClick={() => setShowOpenDialog(true)}
            className="p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded transition-colors cursor-pointer"
            title="Open Folder"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={refresh}
            className="p-1 text-muted-foreground hover:text-foreground hover:bg-accent rounded transition-colors cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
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

      <ScrollArea className="flex-1 h-0">
        <div
          ref={treeContainerRef}
          data-tree-container
          className={cn(
            "py-0.5 min-h-full relative",
            isDraggingExternal && dragOverPath === currentPath && "ring-2 ring-blue-500 ring-inset bg-blue-500/5"
          )}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('[data-tree-item]')) return;
            if (!currentPath) return;
            selectPath(currentPath);
          }}
          onContextMenu={(e) => {
            if (!currentPath) return;
            if ((e.target as HTMLElement).closest('[data-tree-item]')) return;
            e.preventDefault();
            setContextMenuPos({ x: e.clientX, y: e.clientY });
          }}
        >
          {isLoading && rootNodes.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
              Loading...
            </div>
          ) : rootNodes.length === 0 && !creatingIn ? (
            <div className="flex flex-col items-center justify-center py-8 text-xs text-muted-foreground gap-2">
              <FolderOpen className="w-6 h-6 opacity-50" />
              <span>No folder open</span>
              <button
                onClick={() => setShowOpenDialog(true)}
                className="text-blue-400 hover:text-blue-300 cursor-pointer"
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
            className="fixed z-50 min-w-40 bg-popover border border-border rounded-lg shadow-lg p-1 text-sm"
            style={{ left: contextMenuPos.x, top: contextMenuPos.y }}
          >
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors flex items-center gap-2"
              onClick={() => {
                setCreatingIn({ parentPath: currentPath, type: 'file' });
                setContextMenuPos(null);
              }}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              New File
            </button>
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors flex items-center gap-2"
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

      {/* Open Folder Dialog */}
      {showOpenDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowOpenDialog(false)} />
          <div className="relative bg-zinc-900 border border-border rounded-lg shadow-xl w-full max-w-md mx-4 p-4">
            <h3 className="text-sm font-medium mb-3">Open Folder</h3>
            <div className="relative overflow-visible">
              <input
                ref={inputRef}
                type="text"
                value={openPath}
                onChange={(e) => setOpenPath(e.target.value)}
                placeholder="/home/user/project"
                className="w-full px-3 py-2 bg-zinc-800 border border-border rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                onKeyDown={handleKeyDown}
                autoFocus
              />

              {suggestions.length > 0 && (
                <div className="absolute z-[100] w-full mt-1 bg-zinc-800 border border-border rounded-lg shadow-xl max-h-80 overflow-y-auto">
                  {suggestions.map((entry, index) => (
                    <div
                      key={entry.path}
                      className={cn(
                        'flex items-center gap-2 px-3 py-2 cursor-pointer transition-colors',
                        index === selectedSuggestion
                          ? 'bg-blue-500/20 text-blue-400'
                          : 'hover:bg-zinc-700'
                      )}
                      onClick={() => handleSuggestionClick(entry)}
                      onDoubleClick={() => handleSuggestionDoubleClick(entry)}
                      title={entry.path}
                    >
                      <Folder className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="text-sm truncate">{entry.name}</span>
                    </div>
                  ))}
                </div>
              )}

              {isLoadingSuggestions && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                </div>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Press Tab or Enter to autocomplete, Enter to open, ↑↓ to navigate
            </p>
            <div className="flex justify-end gap-2 mt-3">
              <button
                onClick={() => setShowOpenDialog(false)}
                className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleOpenFolder}
                className="px-3 py-1.5 text-xs bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors"
              >
                Open
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload Conflict Dialog */}
      {conflictDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={() => setConflictDialog(null)} />
          <div className="relative bg-zinc-900 border border-border rounded-lg shadow-xl w-full max-w-sm mx-4">
            <div className="p-4">
              <div className="flex items-start gap-3">
                <div className="shrink-0 w-10 h-10 rounded-full bg-amber-500/10 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-medium">File Already Exists</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    The following {conflictDialog.conflicts.length === 1 ? 'file' : 'files'} already exist{conflictDialog.conflicts.length === 1 ? 's' : ''} in the target directory:
                  </p>
                  <div className="mt-2 max-h-32 overflow-y-auto space-y-0.5">
                    {conflictDialog.conflicts.map((item: { name: string }) => (
                      <div key={item.name} className="text-xs text-foreground font-mono truncate">
                        {item.name}
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Upload with <span className="text-foreground">_copy</span> suffix, or skip?
                  </p>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 px-4 py-3 border-t border-border bg-muted/30 rounded-b-lg">
              <button
                onClick={() => setConflictDialog(null)}
                className="px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors rounded hover:bg-accent"
              >
                Skip
              </button>
              <button
                onClick={() => handleConflictResolve('rename')}
                className="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors"
              >
                Upload with _copy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
