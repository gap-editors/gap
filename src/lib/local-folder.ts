import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { useConnectionStore } from '@/stores/connection-store';
import { confirmCloseTabsForWorkspaceSwitch } from '@/lib/workspace-switch';
import type { ConnectionConfig } from '@/types/connection';

/** Last path segment, tolerating both `/` and `\` separators. */
export function folderNameFromPath(folderPath: string): string {
  const parts = folderPath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? folderPath;
}

export function createLocalConnectionConfig(
  localPath: string,
  existing?: ConnectionConfig
): ConnectionConfig {
  return {
    id: existing?.id ?? crypto.randomUUID(),
    name: existing?.name ?? folderNameFromPath(localPath),
    host: 'localhost',
    port: 0,
    username: '',
    sshPort: 22,
    connectionTimeout: 30000,
    useAgent: false,
    savePassword: false,
    ...existing,
    kind: 'local',
    localPath,
    defaultPath: localPath,
    workspacePath: localPath,
  };
}

/** Open the native macOS/Windows/Linux folder picker; returns null when cancelled. */
export async function pickLocalFolder(title = 'Open Local Folder'): Promise<string | null> {
  try {
    const selected = await openDialog({ directory: true, multiple: false, title });
    if (typeof selected === 'string' && selected) return selected;
    if (Array.isArray(selected) && typeof selected[0] === 'string') return selected[0];
    return null;
  } catch {
    return null;
  }
}

/**
 * Switch the workspace to a local folder. Reuses an existing saved local
 * connection when one points at the same folder, otherwise saves a new one.
 */
export async function openLocalFolder(localPath: string): Promise<void> {
  const connectionStore = useConnectionStore.getState();
  const existing = connectionStore.savedConnections.find(
    (c) => c.kind === 'local' && (c.localPath === localPath || c.workspacePath === localPath || c.defaultPath === localPath)
  );

  // Open tabs belong to the previous workspace.
  if (!confirmCloseTabsForWorkspaceSwitch()) return;

  const config = createLocalConnectionConfig(localPath, existing);
  if (existing) {
    await connectionStore.updateConnection(config);
  } else {
    await connectionStore.addConnection(config);
  }
  await useConnectionStore.getState().connect(config);
}

/** Pick a folder with the native dialog and open it as a local workspace. */
export async function pickAndOpenLocalFolder(): Promise<void> {
  const folder = await pickLocalFolder();
  if (folder) await openLocalFolder(folder);
}
