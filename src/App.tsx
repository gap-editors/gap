import { useEffect } from 'react';
import { MainLayout } from '@/components/layout/main-layout';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { initConnectionListener } from '@/stores/connection-store';
import { initTerminalListener } from '@/stores/terminal-store';
import { initTransferListener } from '@/stores/file-transfer-store';
import { useLayoutStore } from '@/stores/layout-store';
import { useConnectionStore } from '@/stores/connection-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts';
import { useAutoSave } from '@/hooks/use-auto-save';
import { useEditorExplorerSync } from '@/hooks/use-editor-explorer-sync';

function AppContent() {
  const loadLayout = useLayoutStore((s) => s.loadLayout);
  const loadConnections = useConnectionStore((s) => s.loadConnections);
  const loadSettings = useSettingsStore((s) => s.loadSettings);

  useEffect(() => {
    // Initialize listeners (non-blocking)
    initConnectionListener().catch(() => {});
    initTerminalListener().catch(() => {});
    initTransferListener().catch(() => {});

    // Load persisted state (non-blocking)
    loadLayout().catch(() => {});
    loadConnections().catch(() => {});
    loadSettings().catch(() => {});
  }, []);

  useKeyboardShortcuts();
  useAutoSave();
  useEditorExplorerSync();

  return <MainLayout />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
