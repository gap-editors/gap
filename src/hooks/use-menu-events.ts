import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { useConnectionStore } from '@/stores/connection-store';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useEditorStore } from '@/stores/editor-store';
import { useRecentFilesStore } from '@/stores/recent-files-store';
import { openLocalFolder, pickLocalFolder } from '@/lib/local-folder';

interface MenuDialogState {
  isOpen: boolean;
  type: 'open-file' | 'open-folder' | 'new-file' | null;
}

let setMenuDialogState: ((state: MenuDialogState) => void) | null = null;

export function setMenuDialogHandler(handler: (state: MenuDialogState) => void) {
  setMenuDialogState = handler;
}

export function useMenuEvents() {
  const connectionState = useConnectionStore((s) => s.connectionState);
  const savedConnections = useConnectionStore((s) => s.savedConnections);
  const loadDirectory = useFileExplorerStore((s) => s.loadDirectory);
  const openRemoteFile = useEditorStore((s) => s.openRemoteFile);
  const addRecentFile = useRecentFilesStore((s) => s.addRecentFile);

  useEffect(() => {
    const unlistenOpenFile = listen('menu-open-file', async () => {
      if (!connectionState || connectionState.status !== 'connected') {
        return;
      }
      setMenuDialogState?.({ isOpen: true, type: 'open-file' });
    });

    const unlistenOpenFolder = listen('menu-open-folder', async () => {
      const { connectionState: current, savedConnections: connections } = useConnectionStore.getState();
      const active = connections.find((c) => c.id === current?.connectionId);

      // For a remote SSH session keep the remote folder browser; otherwise
      // (no connection or a local folder) use the native local folder picker.
      if (current?.status === 'connected' && active?.kind !== 'local') {
        setMenuDialogState?.({ isOpen: true, type: 'open-folder' });
        return;
      }

      const folder = await pickLocalFolder();
      if (!folder) return;
      try {
        await openLocalFolder(folder);
      } catch {
        // Connection errors are reflected in the connection state / sidebar.
      }
    });

    const unlistenNewFile = listen('menu-new-file', async () => {
      if (!connectionState || connectionState.status !== 'connected') {
        return;
      }
      setMenuDialogState?.({ isOpen: true, type: 'new-file' });
    });

    const unlistenClearRecent = listen('menu-clear-recent', async () => {
      await useRecentFilesStore.getState().clearRecentFiles();
    });

    const unlistenOpenRecent = listen<string>('menu-open-recent', async (event) => {
      const path = event.payload;
      if (!path) return;

      const recentItems = useRecentFilesStore.getState().recentItems;
      const item = recentItems.find((i) => i.path === path);
      if (!item) return;

      // Ensure we're connected to the right connection
      if (connectionState?.connectionId !== item.connectionId) {
        const conn = savedConnections.find((c) => c.id === item.connectionId);
        if (conn) {
          try {
            await useConnectionStore.getState().connect(conn);
          } catch {
            return;
          }
        }
      }

      if (item.isDirectory) {
        await loadDirectory(item.path);
      } else {
        await openRemoteFile(item.path, item.name);
      }
    });

    return () => {
      unlistenOpenFile.then((f) => f());
      unlistenOpenFolder.then((f) => f());
      unlistenNewFile.then((f) => f());
      unlistenClearRecent.then((f) => f());
      unlistenOpenRecent.then((f) => f());
    };
  }, [connectionState, savedConnections, loadDirectory, openRemoteFile, addRecentFile]);
}
