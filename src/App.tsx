import { useEffect } from 'react';
import { MainLayout } from '@/components/layout/main-layout';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { MenuDialog } from '@/components/menu-dialog';
import { initConnectionListener } from '@/stores/connection-store';
import { initTerminalListener } from '@/stores/terminal-store';
import { initTransferListener } from '@/stores/file-transfer-store';
import { registerSiblingsProvider } from '@/stores/editor-store';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useLayoutStore } from '@/stores/layout-store';
import { useConnectionStore } from '@/stores/connection-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useRecentFilesStore } from '@/stores/recent-files-store';
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts';
import { useAutoSave } from '@/hooks/use-auto-save';
import { useEditorExplorerSync } from '@/hooks/use-editor-explorer-sync';
import { useMenuEvents } from '@/hooks/use-menu-events';
import { useTheme } from '@/hooks/use-theme';
import { useLspLifecycle } from '@/hooks/use-lsp';

function AppContent() {
  const loadLayout = useLayoutStore((s) => s.loadLayout);
  const loadConnections = useConnectionStore((s) => s.loadConnections);
  const loadSettings = useSettingsStore((s) => s.loadSettings);
  const loadRecentFiles = useRecentFilesStore((s) => s.loadRecentFiles);

  useEffect(() => {
    // Register siblings provider for prefetching (avoids circular dependency)
    registerSiblingsProvider((filePath: string) => {
      const { children } = useFileExplorerStore.getState();
      const lastSlash = filePath.lastIndexOf('/');
      const dirPath = lastSlash > 0 ? filePath.substring(0, lastSlash) : '';
      if (!dirPath) return null;
      return children[dirPath] ?? null;
    });

    // Initialize listeners (non-blocking)
    initConnectionListener().catch(() => {});
    initTerminalListener().catch(() => {});
    initTransferListener().catch(() => {});

    // Load persisted state (non-blocking)
    loadLayout().catch(() => {});
    loadConnections().catch(() => {});
    loadSettings().catch(() => {});
    loadRecentFiles().catch(() => {});
  }, []);

  useKeyboardShortcuts();
  useAutoSave();
  useEditorExplorerSync();
  useMenuEvents();
  useTheme();
  useLspLifecycle();

  return (
    <>
      <MainLayout />
      <MenuDialog />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
