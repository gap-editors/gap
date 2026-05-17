import { useEffect } from 'react';
import { MainLayout } from '@/components/layout/main-layout';
import { initConnectionListener } from '@/stores/connection-store';
import { initTerminalListener } from '@/stores/terminal-store';
import { initTransferListener } from '@/stores/file-transfer-store';
import { useLayoutStore } from '@/stores/layout-store';
import { useConnectionStore } from '@/stores/connection-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts';

export default function App() {
  const loadLayout = useLayoutStore((s) => s.loadLayout);
  const loadConnections = useConnectionStore((s) => s.loadConnections);
  const loadSettings = useSettingsStore((s) => s.loadSettings);

  useEffect(() => {
    const init = async () => {
      await Promise.all([
        initConnectionListener(),
        initTerminalListener(),
        initTransferListener(),
        loadLayout(),
        loadConnections(),
        loadSettings(),
      ]);
    };
    init();
  }, []);

  useKeyboardShortcuts();

  return <MainLayout />;
}
