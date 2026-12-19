import { useEffect } from 'react';
import { useSettingsStore } from '@/stores/settings-store';
import { useConnectionStore } from '@/stores/connection-store';
import { syncLsp, stopLsp } from '@/stores/lsp-store';
import { isLocalConnection } from '@/types/connection';

/**
 * Keep the optional language server lifecycle in sync with the setting and
 * the active local workspace. Remote SSH sessions leave it in "unsupported".
 */
export function useLspLifecycle(): void {
  const settingsLoaded = useSettingsStore((s) => s.isLoaded);
  const enabled = useSettingsStore((s) => s.settings.languageServer.enabled);
  const command = useSettingsStore((s) => s.settings.languageServer.command);
  const args = useSettingsStore((s) => s.settings.languageServer.args);
  const connectionStatus = useConnectionStore((s) => s.connectionState?.status);
  const localPath = useConnectionStore((s) => {
    const active = s.savedConnections.find((c) => c.id === s.connectionState?.connectionId);
    if (!isLocalConnection(active)) return '';
    return active?.workspacePath || active?.localPath || active?.defaultPath || '';
  });

  useEffect(() => {
    if (!settingsLoaded) return;
    const timer = setTimeout(() => {
      void syncLsp({
        enabled,
        command,
        args,
        localPath: connectionStatus === 'connected' && localPath ? localPath : null,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [settingsLoaded, enabled, command, args, connectionStatus, localPath]);

  // Clean up the child process when the app unmounts.
  useEffect(() => () => stopLsp(), []);
}
