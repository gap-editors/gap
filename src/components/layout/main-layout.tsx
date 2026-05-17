import { useState, useCallback, useEffect } from 'react';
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

  const handleNewConnection = useCallback(() => {
    setEditingConnection(null);
    setConnectionDialogOpen(true);
  }, []);

  const handleEditConnection = useCallback((config: ConnectionConfig) => {
    setEditingConnection(config);
    setConnectionDialogOpen(true);
  }, []);

  // Settings dialog via custom event
  const handleOpenSettings = useCallback(() => {
    setSettingsDialogOpen(true);
  }, []);

  // Register event listeners
  useEffect(() => {
    const handler = () => handleOpenSettings();
    window.addEventListener('open-settings', handler);
    return () => window.removeEventListener('open-settings', handler);
  }, [handleOpenSettings]);

  // Auto-load directory on connection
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

  // Drag and drop handlers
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

    // Refresh file list after upload
    useFileExplorerStore.getState().refresh();
  }, [connectionState]);

  return (
    <div
      className="flex flex-col h-screen w-screen bg-background text-foreground overflow-hidden"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <TitleBar />

      <div className="flex-1 min-h-0 relative flex">
        {/* Activity Bar */}
        <ActivityBar />

        {/* Sidebar */}
        {sidebarVisible && (
          <div className="w-64 bg-zinc-950 border-r border-border flex-shrink-0">
            {activePanel === 0 && <FileExplorer />}
            {activePanel === 1 && <SearchPanel />}
            {activePanel === 2 && (
              <ConnectionSidebar
                onNewConnection={handleNewConnection}
                onEditConnection={handleEditConnection}
              />
            )}
          </div>
        )}

        {/* Main content area */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex-1 min-h-0">
            <EditorArea />
          </div>

          {terminalVisible && (
            <div className="h-64 border-t border-border">
              <TerminalPanel />
            </div>
          )}
        </div>

        <DropOverlay isDragging={isDragging} />
        <UploadProgressOverlay />
      </div>

      <StatusBar />

      {/* Dialogs */}
      <ConnectionDialog
        open={connectionDialogOpen}
        onOpenChange={setConnectionDialogOpen}
        editConfig={editingConnection}
      />
      <SettingsDialog
        open={settingsDialogOpen}
        onOpenChange={setSettingsDialogOpen}
      />
    </div>
  );
}
