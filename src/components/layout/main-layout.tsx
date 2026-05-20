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
import type { ConnectionConfig } from '@/types/connection';

export function MainLayout() {
  const { activePanel, sidebarVisible, terminalVisible } = useLayoutStore();
  const connectionState = useConnectionStore((s) => s.connectionState);
  const loadDirectory = useFileExplorerStore((s) => s.loadDirectory);

  const [connectionDialogOpen, setConnectionDialogOpen] = useState(false);
  const [editingConnection, setEditingConnection] = useState<ConnectionConfig | null>(null);
  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Sidebar resize state
  const [sidebarWidth, setSidebarWidth] = useState(250);
  const [terminalHeight, setTerminalHeight] = useState(200);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [isResizingTerminal, setIsResizingTerminal] = useState(false);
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

    if (isResizingSidebar || isResizingTerminal) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isResizingSidebar, isResizingTerminal]);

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

      <div className="flex-1 min-h-0 relative flex" ref={containerRef}>
        {/* Activity Bar */}
        <ActivityBar />

        {/* Sidebar */}
        {sidebarVisible && (
          <>
            <div
              className="flex-shrink-0 h-full bg-zinc-950 border-r border-border overflow-hidden select-none"
              style={{ width: sidebarWidth }}
            >
              {renderSidebarContent()}
            </div>
            <div
              className="w-1 bg-transparent hover:bg-blue-500/50 transition-colors cursor-col-resize flex-shrink-0"
              onMouseDown={handleSidebarMouseDown}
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
                className="h-1 bg-transparent hover:bg-blue-500/50 transition-colors cursor-row-resize"
                onMouseDown={handleTerminalMouseDown}
              />
              <div
                className="flex-shrink-0 border-t border-border"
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
