import { useState, useEffect, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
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
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  const loadDirectory = useCallback(async (path: string) => {
    setLoading(true);
    setSelectedPath(null);
    try {
      const dirEntries = await invoke<FileEntry[]>('list_directory', { path });
      setEntries(dirEntries.sort((a, b) => {
        if (a.isDir && !b.isDir) return -1;
        if (!a.isDir && b.isDir) return 1;
        return a.name.localeCompare(b.name);
      }));
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDirectory(currentPath);
  }, [currentPath, loadDirectory]);

  const goUp = () => {
    if (currentPath === '/' || currentPath === '') return;
    const parent = currentPath.split('/').slice(0, -1).join('/') || '/';
    onNavigate(parent);
  };

  const breadcrumbs = currentPath === '/'
    ? ['/']
    : currentPath.split('/').filter(Boolean);

  return (
    <div className="space-y-2">
      {/* Breadcrumb & navigation */}
      <div className="flex items-center gap-1.5">
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={goUp}
          disabled={currentPath === '/' || currentPath === ''}
          className="shrink-0"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </Button>
        <div className="flex items-center gap-0.5 min-w-0 flex-1 overflow-hidden">
          {breadcrumbs.map((part, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            const crumbPath = part === '/'
              ? '/'
              : '/' + breadcrumbs.slice(0, idx + 1).join('/');
            return (
              <div key={idx} className="flex items-center gap-0.5 min-w-0 shrink-0">
                {idx > 0 && (
                  <ChevronRight className="w-3 h-3 text-muted-foreground/50 shrink-0" />
                )}
                <button
                  className={cn(
                    'text-xs px-1.5 py-0.5 rounded transition-colors truncate',
                    isLast
                      ? 'text-foreground font-medium bg-accent/50'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent/30'
                  )}
                  onClick={() => onNavigate(crumbPath)}
                >
                  {part === '/' ? '/' : part}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* File list */}
      <div className="border border-border rounded-lg overflow-hidden">
        <ScrollArea className="h-72">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-foreground rounded-full animate-spin" />
            </div>
          ) : entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2">
              <Folder className="w-6 h-6 text-muted-foreground/30" />
              <span className="text-xs text-muted-foreground/50">Empty directory</span>
            </div>
          ) : (
            <div className="p-1">
              {entries.map((entry) => {
                const showEntry = (entry.isDir && showDirectories) || (!entry.isDir && showFiles);
                if (!showEntry) return null;
                const isSelected = selectedPath === entry.path;

                return (
                  <button
                    key={entry.path}
                    className={cn(
                      'w-full flex items-center gap-2 px-2 py-1 rounded-md text-sm transition-colors cursor-pointer select-none',
                      isSelected
                        ? 'bg-accent text-accent-foreground'
                        : 'hover:bg-accent/50 text-foreground'
                    )}
                    onClick={() => {
                      setSelectedPath(entry.path);
                      if (entry.isDir) {
                        onNavigate(entry.path);
                      } else {
                        onSelect(entry.path, entry.name, false);
                      }
                    }}
                  >
                    {entry.isDir ? (
                      <Folder className="w-4 h-4 text-blue-400 shrink-0" />
                    ) : (
                      <File className="w-4 h-4 text-muted-foreground shrink-0" />
                    )}
                    <span className="truncate">{entry.name}</span>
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

  const handleOpenFile = async (path: string, name: string, _isDirectory: boolean) => {
    if (!connectionState) return;
    const conn = savedConnections.find((c) => c.id === connectionState.connectionId);
    const connName = conn?.name || 'Unknown';
    await openRemoteFile(path, name);
    await addRecentFile(path, name, connectionState.connectionId, connName, false);
    setIsOpen(false);
    setDialogType(null);
  };

  const handleOpenFolder = async (path: string, _name: string, _isDirectory: boolean) => {
    if (!connectionState) return;
    const conn = savedConnections.find((c) => c.id === connectionState.connectionId);
    const connName = conn?.name || 'Unknown';
    const folderName = path.split('/').pop() || path;
    await loadDirectory(path);
    await addRecentFile(path, folderName, connectionState.connectionId, connName, true);
    setIsOpen(false);
    setDialogType(null);
  };

  const handleCreateFile = async () => {
    if (!connectionState || !newFileName.trim()) return;
    const conn = savedConnections.find((c) => c.id === connectionState.connectionId);
    const connName = conn?.name || 'Unknown';
    const fullPath = currentPath === '/' ? `/${newFileName.trim()}` : `${currentPath}/${newFileName.trim()}`;
    await createFile(currentPath, newFileName.trim());
    await addRecentFile(fullPath, newFileName.trim(), connectionState.connectionId, connName, false);
    await openRemoteFile(fullPath, newFileName.trim());
    setIsOpen(false);
    setDialogType(null);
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
    ? <File className="w-4 h-4 text-muted-foreground" />
    : dialogType === 'open-folder'
    ? <FolderOpenDot className="w-4 h-4 text-blue-400" />
    : <FilePlus2 className="w-4 h-4 text-muted-foreground" />;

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
      <DialogContent className="sm:max-w-md p-0 gap-0 overflow-hidden">
        {/* Header */}
        <div className="px-4 pt-4 pb-3 flex flex-col gap-2">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {dialogIcon}
              {dialogTitle}
            </DialogTitle>
            <DialogDescription>{dialogDesc}</DialogDescription>
          </DialogHeader>
        </div>

        {/* Body */}
        <div className="px-4 pb-3">
          {dialogType === 'new-file' ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Directory
                </Label>
                <div className="flex items-center gap-2 text-sm bg-muted/50 border border-border rounded-lg px-3 py-2">
                  <Folder className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="text-muted-foreground truncate">{currentPath || '/'}</span>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="filename" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  File Name
                </Label>
                <Input
                  id="filename"
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="example.txt"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newFileName.trim()) {
                      handleCreateFile();
                    }
                  }}
                />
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
        <div className="flex items-center justify-end gap-2 px-4 pt-2 pb-4">
          <button
            className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground rounded-md transition-colors"
            onClick={() => {
              setIsOpen(false);
              setDialogType(null);
            }}
          >
            Cancel
          </button>
          {dialogType === 'open-folder' && (
            <button
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600/90 hover:bg-blue-500 rounded-md transition-colors shadow-sm shadow-blue-500/20"
              onClick={handleSelectAsFolder}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Open Folder
            </button>
          )}
          {dialogType === 'new-file' && (
            <button
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600/90 hover:bg-blue-500 rounded-md transition-colors shadow-sm shadow-blue-500/20 disabled:opacity-50 disabled:pointer-events-none"
              onClick={handleCreateFile}
              disabled={!newFileName.trim()}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Create
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
