import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { FileTypeIcon } from '@/components/common/file-type-icon';
import { useConnectionStore } from '@/stores/connection-store';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useEditorStore } from '@/stores/editor-store';
import { useRecentFilesStore } from '@/stores/recent-files-store';
import { setMenuDialogHandler } from '@/hooks/use-menu-events';
import type { FileEntry } from '@/types/file';
import { invoke } from '@tauri-apps/api/core';
import { cn } from '@/lib/utils';
import {
  Folder,
  FolderOpen,
  File,
  ChevronRight,
  ArrowUp,
  FolderOpenDot,
  FilePlus2,
  Loader2,
  CircleAlert,
} from 'lucide-react';

interface FilePickerProps {
  currentPath: string;
  onSelect: (path: string, name: string, isDirectory: boolean) => void;
  onNavigate: (path: string) => void;
  showFiles?: boolean;
  showDirectories?: boolean;
}

function FilePicker({ currentPath, onSelect, onNavigate, showFiles = true, showDirectories = true }: FilePickerProps) {
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [focusIndex, setFocusIndex] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);

  const loadDirectory = useCallback(async (path: string) => {
    setLoading(true);
    setSelectedPath(null);
    setFocusIndex(-1);
    setLoadError(null);
    try {
      const dirEntries = await invoke<FileEntry[]>('list_directory', { path });
      setEntries(dirEntries.sort((a, b) => {
        if (a.isDir && !b.isDir) return -1;
        if (!a.isDir && b.isDir) return 1;
        return a.name.localeCompare(b.name);
      }));
    } catch (e) {
      setEntries([]);
      setLoadError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDirectory(currentPath);
  }, [currentPath, loadDirectory]);

  const visibleEntries = useMemo(
    () => entries.filter((entry) => (entry.isDir ? showDirectories : showFiles)),
    [entries, showDirectories, showFiles]
  );

  const parts = currentPath.split('/').filter(Boolean);
  const breadcrumbs = currentPath === '/'
    ? [{ label: '/', path: '/' }]
    : [
        { label: '/', path: '/' },
        ...parts.map((part, idx) => ({
          label: part,
          path: '/' + parts.slice(0, idx + 1).join('/'),
        })),
      ];

  const goUp = () => {
    if (currentPath === '/' || currentPath === '') return;
    const parent = currentPath.split('/').slice(0, -1).join('/') || '/';
    onNavigate(parent);
  };

  const activateEntry = (entry: FileEntry) => {
    setSelectedPath(entry.path);
    if (entry.isDir) {
      onNavigate(entry.path);
    } else {
      onSelect(entry.path, entry.name, false);
    }
  };

  // Keep the keyboard-focused entry in view
  useEffect(() => {
    if (focusIndex < 0) return;
    listRef.current
      ?.querySelector(`[data-index="${focusIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [focusIndex]);

  const handleListKeyDown = (e: React.KeyboardEvent) => {
    if (visibleEntries.length === 0) {
      if (e.key === 'Backspace') {
        e.preventDefault();
        goUp();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Math.min(visibleEntries.length - 1, focusIndex + 1);
      setFocusIndex(next);
      setSelectedPath(visibleEntries[next].path);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.max(0, focusIndex - 1);
      setFocusIndex(next);
      setSelectedPath(visibleEntries[next].path);
    } else if (e.key === 'Enter') {
      // Nested buttons handle their own Enter activation via click.
      if ((e.target as HTMLElement).closest('button')) return;
      e.preventDefault();
      const idx = focusIndex >= 0
        ? focusIndex
        : visibleEntries.findIndex((entry) => entry.path === selectedPath);
      if (idx >= 0 && idx < visibleEntries.length) activateEntry(visibleEntries[idx]);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      goUp();
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Breadcrumb & navigation */}
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={goUp}
          disabled={currentPath === '/' || currentPath === ''}
          className="shrink-0"
          title="Parent folder (Backspace)"
          aria-label="Parent folder"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </Button>
        <div className="flex items-center gap-0.5 min-w-0 flex-1 overflow-x-auto no-scrollbar rounded-lg bg-secondary/40 border border-border/50 px-1 py-1">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <div key={crumb.path} className="flex items-center gap-0.5 shrink-0">
                {idx > 0 && (
                  <ChevronRight className="w-3 h-3 text-muted-foreground/40 shrink-0" />
                )}
                <button
                  type="button"
                  className={cn(
                    'text-xs px-1.5 py-0.5 rounded-md transition-colors whitespace-nowrap',
                    isLast
                      ? 'text-foreground font-medium bg-accent/70'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'
                  )}
                  onClick={() => onNavigate(crumb.path)}
                >
                  {crumb.label}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* File list */}
      <div className="border border-border/70 rounded-xl overflow-hidden bg-background/40">
        <ScrollArea className="h-72">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2.5 text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              <span className="text-[11px]">Loading folder...</span>
            </div>
          ) : loadError ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2.5 px-6 text-center">
              <CircleAlert className="w-5 h-5 text-destructive" />
              <span className="text-xs text-muted-foreground">Could not read this folder</span>
              <span className="text-[11px] text-muted-foreground/60 break-all">{loadError}</span>
            </div>
          ) : visibleEntries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2.5">
              <div className="grid h-10 w-10 place-items-center rounded-xl border border-border/60 bg-secondary/40">
                <Folder className="w-4 h-4 text-muted-foreground/60" strokeWidth={1.6} />
              </div>
              <span className="text-[11px] text-muted-foreground/70">Empty directory</span>
            </div>
          ) : (
            <div
              ref={listRef}
              tabIndex={0}
              aria-label="Directory contents"
              onKeyDown={handleListKeyDown}
              className="p-1.5 outline-none rounded-[inherit] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40"
            >
              {visibleEntries.map((entry, idx) => {
                const isSelected = selectedPath === entry.path;
                const isFocused = focusIndex === idx;
                return (
                  <button
                    key={entry.path}
                    type="button"
                    data-index={idx}
                    className={cn(
                      'w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer select-none',
                      isSelected
                        ? 'bg-accent text-accent-foreground'
                        : 'text-foreground/90 hover:bg-accent/50',
                      isFocused && 'ring-1 ring-inset ring-primary/40'
                    )}
                    onClick={() => {
                      setFocusIndex(idx);
                      activateEntry(entry);
                    }}
                  >
                    {entry.isDir ? (
                      <Folder className="w-4 h-4 text-primary shrink-0" strokeWidth={1.8} />
                    ) : (
                      <FileTypeIcon fileName={entry.name} size={15} />
                    )}
                    <span className="truncate flex-1 text-left tracking-[-0.003em]">{entry.name}</span>
                    {entry.isDir && (
                      <ChevronRight className="w-3 h-3 text-muted-foreground/40 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </div>
    </div>
  );
}

export function MenuDialog() {
  const [isOpen, setIsOpen] = useState(false);
  const [dialogType, setDialogType] = useState<'open-file' | 'open-folder' | 'new-file' | null>(null);
  const [currentPath, setCurrentPath] = useState('/');
  const [newFileName, setNewFileName] = useState('');

  const connectionState = useConnectionStore((s) => s.connectionState);
  const savedConnections = useConnectionStore((s) => s.savedConnections);
  const loadDirectory = useFileExplorerStore((s) => s.loadDirectory);
  const explorerCurrentPath = useFileExplorerStore((s) => s.currentPath);
  const openRemoteFile = useEditorStore((s) => s.openRemoteFile);
  const createFile = useFileExplorerStore((s) => s.createFile);
  const addRecentFile = useRecentFilesStore((s) => s.addRecentFile);

  useEffect(() => {
    setMenuDialogHandler((state) => {
      setIsOpen(state.isOpen);
      setDialogType(state.type);
      // Prefer the file explorer's current path (the folder user is browsing)
      const explorerPath = useFileExplorerStore.getState().currentPath;
      if (explorerPath) {
        setCurrentPath(explorerPath);
      } else if (connectionState?.workspacePath) {
        setCurrentPath(connectionState.workspacePath);
      } else {
        setCurrentPath('/');
      }
      setNewFileName('');
    });
  }, [connectionState, explorerCurrentPath]);

  const closeDialog = () => {
    setIsOpen(false);
    setDialogType(null);
  };

  const handleOpenFile = async (path: string, name: string, _isDirectory: boolean) => {
    if (!connectionState) return;
    await openRemoteFile(path, name);
    closeDialog();
  };

  const handleOpenFolder = async (path: string, _name: string, _isDirectory: boolean) => {
    if (!connectionState) return;
    const conn = savedConnections.find((c) => c.id === connectionState.connectionId);
    const connName = conn?.name || 'Unknown';
    const folderName = path.split('/').pop() || path;
    await loadDirectory(path);
    await addRecentFile(path, folderName, connectionState.connectionId, connName, true);
    closeDialog();
  };

  const handleCreateFile = async () => {
    if (!connectionState || !newFileName.trim()) return;
    const conn = savedConnections.find((c) => c.id === connectionState.connectionId);
    const connName = conn?.name || 'Unknown';
    const fullPath = currentPath === '/' ? `/${newFileName.trim()}` : `${currentPath}/${newFileName.trim()}`;
    await createFile(currentPath, newFileName.trim());
    await addRecentFile(fullPath, newFileName.trim(), connectionState.connectionId, connName, false);
    await openRemoteFile(fullPath, newFileName.trim());
    closeDialog();
    setNewFileName('');
  };

  const handleSelectAsFolder = () => {
    const folderName = currentPath.split('/').pop() || currentPath || '/';
    handleOpenFolder(currentPath, folderName, true);
  };

  if (!connectionState || connectionState.status !== 'connected') {
    return null;
  }

  const dialogIcon = dialogType === 'open-file'
    ? <File className="w-4 h-4" />
    : dialogType === 'open-folder'
    ? <FolderOpenDot className="w-4 h-4" />
    : <FilePlus2 className="w-4 h-4" />;

  const dialogTitle = dialogType === 'open-file'
    ? 'Open File'
    : dialogType === 'open-folder'
    ? 'Open Folder'
    : 'New File';

  const dialogDesc = dialogType === 'open-file'
    ? 'Select a file to open from the remote server.'
    : dialogType === 'open-folder'
    ? 'Navigate and select a folder to open.'
    : 'Create a new file in the current directory.';

  return (
    <Dialog open={isOpen} onOpenChange={(open) => {
      setIsOpen(open);
      if (!open) setDialogType(null);
    }}>
      <DialogContent className="sm:max-w-lg p-0 gap-0 overflow-hidden flex flex-col max-h-[min(88vh,760px)]">
        {/* Header */}
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-border/60 space-y-1.5 shrink-0">
          <DialogTitle className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/12 text-primary ring-1 ring-inset ring-primary/20">
              {dialogIcon}
            </span>
            {dialogTitle}
          </DialogTitle>
          <DialogDescription className="pl-[42px] text-xs text-muted-foreground">
            {dialogDesc}
          </DialogDescription>
        </DialogHeader>

        {/* Body */}
        <div className="px-6 py-4 overflow-y-auto min-h-0">
          {dialogType === 'new-file' ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Directory</Label>
                <div className="flex items-center gap-2 text-sm bg-secondary/40 border border-border/60 rounded-lg px-3 py-2.5">
                  <Folder className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-muted-foreground truncate font-mono text-xs">{currentPath || '/'}</span>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="filename">File Name</Label>
                <Input
                  id="filename"
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="example.txt"
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newFileName.trim()) {
                      e.preventDefault();
                      handleCreateFile();
                    }
                  }}
                />
                <p className="text-[11px] text-muted-foreground/70">
                  Press Enter to create and open the file.
                </p>
              </div>
            </div>
          ) : (
            <FilePicker
              currentPath={currentPath}
              onNavigate={setCurrentPath}
              onSelect={dialogType === 'open-file' ? handleOpenFile : (path, _name, isDir) => {
                if (isDir) {
                  setCurrentPath(path);
                }
              }}
              showFiles={dialogType === 'open-file'}
              showDirectories={true}
            />
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-border/60 bg-muted/30 shrink-0">
          <Button type="button" variant="ghost" onClick={closeDialog}>
            Cancel
          </Button>
          {dialogType === 'open-folder' && (
            <Button type="button" onClick={handleSelectAsFolder}>
              <FolderOpen className="w-3.5 h-3.5" />
              Open Folder
            </Button>
          )}
          {dialogType === 'new-file' && (
            <Button type="button" onClick={handleCreateFile} disabled={!newFileName.trim()}>
              <FilePlus2 className="w-3.5 h-3.5" />
              Create
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
