import { useState, useCallback, useEffect, useRef } from 'react';
import { ActivityBar } from './activity-bar';
import { TitleBar } from './title-bar';
import { StatusBar } from './status-bar';
import { FileExplorer } from '@/components/sidebar/file-explorer';
import { ConnectionSidebar } from '@/components/sidebar/connection-sidebar';
import { SearchPanel } from '@/components/sidebar/search-panel';
import { EditorArea } from '@/components/editor/editor-area';
import { TerminalPanel } from '@/components/terminal/terminal-panel';
import { ConnectionDialog } from '@/components/connection/connection-dialog';
import { SettingsDialog } from '@/components/settings/settings-dialog';
import { UploadProgressOverlay } from '@/components/transfer/upload-progress-overlay';
import { DropOverlay } from '@/components/common/drop-overlay';
import { UnsavedDialog } from '@/components/editor/unsaved-dialog';
import { useLayoutStore } from '@/stores/layout-store';
import { useConnectionStore } from '@/stores/connection-store';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useFileTransferStore } from '@/stores/file-transfer-store';
import { defaultLayoutState } from '@/types/workspace';
import { pickAndOpenLocalFolder } from '@/lib/local-folder';
import { cn } from '@/lib/utils';
import type { ConnectionConfig } from '@/types/connection';

export function MainLayout() {
  const {
    activePanel,
    sidebarVisible,
    terminalVisible,
    sidebarWidth,
    terminalHeight,
    setSidebarWidth,
    setTerminalHeight,
  } = useLayoutStore();
  const connectionState = useConnectionStore((s) => s.connectionState);
  const loadDirectory = useFileExplorerStore((s) => s.loadDirectory);

  const [connectionDialogOpen, setConnectionDialogOpen] = useState(false);
  const [editingConnection, setEditingConnection] = useState<ConnectionConfig | null>(null);
  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Panel resize state (dimensions live in the layout store so they persist)
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [isResizingTerminal, setIsResizingTerminal] = useState(false);
  const isResizing = isResizingSidebar || isResizingTerminal;
  const containerRef = useRef<HTMLDivElement>(null);

  const handleNewConnection = useCallback(() => {
    setEditingConnection(null);
    setConnectionDialogOpen(true);
  }, []);

  const handleEditConnection = useCallback((config: ConnectionConfig) => {
    setEditingConnection(config);
    setConnectionDialogOpen(true);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setSettingsDialogOpen(true);
  }, []);

  const handleOpenLocalFolder = useCallback(() => {
    void pickAndOpenLocalFolder().catch(() => {});
  }, []);

  useEffect(() => {
    const handler = () => handleOpenSettings();
    window.addEventListener('open-settings', handler);
    return () => window.removeEventListener('open-settings', handler);
  }, [handleOpenSettings]);

  useEffect(() => {
    const unsub = useConnectionStore.subscribe((state, prev) => {
      if (state.connectionState?.status === 'connected' && prev.connectionState?.status !== 'connected') {
        const path = state.connectionState.currentPath;
        if (path) {
          loadDirectory(path);
        }
      }
    });
    return unsub;
  }, [loadDirectory]);

  // Sidebar resize handlers
  const handleSidebarMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizingSidebar(true);
  }, []);

  const handleTerminalMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizingTerminal(true);
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isResizingSidebar) {
        const newWidth = Math.max(150, Math.min(500, e.clientX - 48)); // 48 is activity bar width
        setSidebarWidth(newWidth);
      }
      if (isResizingTerminal && containerRef.current) {
        const containerRect = containerRef.current.getBoundingClientRect();
        const newHeight = Math.max(100, Math.min(500, containerRect.bottom - e.clientY));
        setTerminalHeight(newHeight);
      }
    };

    const handleMouseUp = () => {
      setIsResizingSidebar(false);
      setIsResizingTerminal(false);
    };

    if (isResizing) {
      const previousCursor = document.body.style.cursor;
      const previousUserSelect = document.body.style.userSelect;
      document.body.style.cursor = isResizingSidebar ? 'col-resize' : 'row-resize';
      document.body.style.userSelect = 'none';

      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      return () => {
        document.body.style.cursor = previousCursor;
        document.body.style.userSelect = previousUserSelect;
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isResizing, isResizingSidebar, isResizingTerminal, setSidebarWidth, setTerminalHeight]);

  const resetSidebarWidth = useCallback(() => {
    setSidebarWidth(defaultLayoutState.sidebarWidth);
  }, [setSidebarWidth]);

  const resetTerminalHeight = useCallback(() => {
    setTerminalHeight(defaultLayoutState.terminalHeight);
  }, [setTerminalHeight]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.types.includes('Files')) {
      setIsDragging(true);
    }
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (!connectionState || connectionState.status !== 'connected') return;

    // Uploading local files belongs to SSH connections; local folders are edited in place.
    const { savedConnections } = useConnectionStore.getState();
    const active = savedConnections.find((c) => c.id === connectionState.connectionId);
    if (active?.kind === 'local') return;

    const currentPath = useFileExplorerStore.getState().currentPath;
    if (!currentPath) return;

    const files = e.dataTransfer.files;
    const uploadFile = useFileTransferStore.getState().uploadFile;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      // @ts-ignore - path is available in Tauri
      if (file.path) {
        // @ts-ignore
        const remotePath = `${currentPath}/${file.name}`;
        // @ts-ignore
        await uploadFile(file.path, remotePath);
      }
    }

    useFileExplorerStore.getState().refresh();
  }, [connectionState]);

  const renderSidebarContent = () => {
    if (activePanel === 0) return <FileExplorer />;
    if (activePanel === 1) return <SearchPanel />;
    return (
      <ConnectionSidebar
        onNewConnection={handleNewConnection}
        onEditConnection={handleEditConnection}
        onOpenLocalFolder={handleOpenLocalFolder}
      />
    );
  };

  return (
    <div
      className="flex flex-col h-screen w-screen bg-background text-foreground overflow-hidden"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <TitleBar />

      <div
        className={cn(
          'flex-1 min-h-0 relative flex',
          isResizing && 'select-none'
        )}
        ref={containerRef}
      >
        {/* Activity Bar */}
        <ActivityBar />

        {/* Sidebar */}
        {sidebarVisible && (
          <>
            <div
              className={cn(
                'flex-shrink-0 h-full bg-sidebar border-r border-sidebar-border overflow-hidden select-none animate-sidebar-in',
                !isResizingSidebar && 'transition-[width] duration-200 ease-out'
              )}
              style={{ width: sidebarWidth }}
            >
              {renderSidebarContent()}
            </div>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize sidebar"
              title="Drag to resize · Double-click to reset"
              className="resize-x w-1 cursor-col-resize"
              onMouseDown={handleSidebarMouseDown}
              onDoubleClick={resetSidebarWidth}
            />
          </>
        )}

        {/* Main content */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Editor area */}
          <div className="flex-1 min-h-0">
            <EditorArea />
          </div>

          {/* Terminal */}
          {terminalVisible && (
            <>
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize terminal"
                title="Drag to resize · Double-click to reset"
                className="resize-y h-1 cursor-row-resize"
                onMouseDown={handleTerminalMouseDown}
                onDoubleClick={resetTerminalHeight}
              />
              <div
                className={cn(
                  'flex-shrink-0 border-t border-border overflow-hidden animate-terminal-in',
                  !isResizingTerminal && 'transition-[height] duration-200 ease-out'
                )}
                style={{ height: terminalHeight }}
              >
                <TerminalPanel />
              </div>
            </>
          )}
        </div>

        <DropOverlay isDragging={isDragging} />
        <UploadProgressOverlay />
      </div>

      <StatusBar />

      <ConnectionDialog
        open={connectionDialogOpen}
        onOpenChange={setConnectionDialogOpen}
        editConfig={editingConnection}
      />
      <SettingsDialog
        open={settingsDialogOpen}
        onOpenChange={setSettingsDialogOpen}
      />
      <UnsavedDialog />
    </div>
  );
}
