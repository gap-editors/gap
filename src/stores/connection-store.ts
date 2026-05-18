import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { ConnectionConfig, ConnectionState } from '@/types/connection';
import { useFileExplorerStore } from './file-explorer-store';

interface ConnectionStore {
  connectionState: ConnectionState | null;
  savedConnections: ConnectionConfig[];
  isConnecting: boolean;

  connect: (config: ConnectionConfig) => Promise<void>;
  disconnect: () => Promise<void>;
  cancelConnect: () => Promise<void>;

  loadConnections: () => Promise<void>;
  addConnection: (config: ConnectionConfig) => Promise<void>;
  updateConnection: (config: ConnectionConfig) => Promise<void>;
  deleteConnection: (id: string) => Promise<void>;
  getConnectionById: (id: string) => ConnectionConfig | undefined;
}

export const useConnectionStore = create<ConnectionStore>((set, get) => ({
  connectionState: null,
  savedConnections: [],
  isConnecting: false,

  connect: async (config: ConnectionConfig) => {
    // Reset state completely before connecting
    set({
      isConnecting: true,
      connectionState: {
        connectionId: config.id,
        status: 'connecting',
        error: undefined,
        breadcrumbs: [],
      },
    });

    try {
      // This will block until connection completes or fails
      // The Rust side will emit 'connection-status' events during the process
      await invoke('connect', { config });
      // On success, the event listener will update the state to 'connected'
    } catch (e: unknown) {
      // On error, the event listener may have already set error state
      // But set it here as a fallback
      const errMsg = e && typeof e === 'object' && 'message' in e
        ? String((e as {message: string}).message)
        : String(e);
      set((state) => {
        // Only update if still in connecting state (event might have already updated)
        if (state.connectionState?.status === 'connecting') {
          return {
            connectionState: {
              connectionId: config.id,
              status: 'error',
              error: errMsg,
              breadcrumbs: [],
            },
            isConnecting: false,
          };
        }
        return {};
      });
      throw e;
    }
  },

  disconnect: async () => {
    try {
      await invoke('disconnect');
    } finally {
      set({
        connectionState: null,
        isConnecting: false,
      });
    }
  },

  cancelConnect: async () => {
    try {
      await invoke('cancel_connection');
    } catch (e) {
      console.error('Cancel connection error:', e);
    }
    // Reset state immediately
    set({
      connectionState: null,
      isConnecting: false,
    });
  },

  loadConnections: async () => {
    const connections = await invoke<ConnectionConfig[]>('load_connections');
    for (const conn of connections) {
      if (conn.savePassword) {
        try {
          const password = await invoke<string | null>('load_password_from_keychain', {
            connectionId: conn.id,
          });
          if (password) {
            conn.password = password;
          }
        } catch {
          // Keychain access failed, password not available
        }
      }
    }
    set({ savedConnections: connections });
  },

  addConnection: async (config: ConnectionConfig) => {
    await invoke('save_connection', { config });
    if (config.savePassword && config.password) {
      await invoke('save_password_to_keychain', {
        connectionId: config.id,
        password: config.password,
      });
    }
    await get().loadConnections();
  },

  updateConnection: async (config: ConnectionConfig) => {
    await invoke('save_connection', { config });
    if (config.savePassword && config.password) {
      await invoke('save_password_to_keychain', {
        connectionId: config.id,
        password: config.password,
      });
    } else {
      try {
        await invoke('delete_password_from_keychain', { connectionId: config.id });
      } catch {
        // Password may not exist in keychain
      }
    }
    await get().loadConnections();
  },

  deleteConnection: async (id: string) => {
    await invoke('delete_connection', { id });
    try {
      await invoke('delete_password_from_keychain', { connectionId: id });
    } catch {
      // Password may not exist in keychain
    }
    await get().loadConnections();
  },

  getConnectionById: (id: string) => {
    return get().savedConnections.find((c) => c.id === id);
  },
}));

// Set up Tauri event listener for connection status
let listenerInitialized = false;
export async function initConnectionListener() {
  if (listenerInitialized) return;
  listenerInitialized = true;

  await listen<ConnectionState>('connection-status', (event) => {
    const state = event.payload;
    useConnectionStore.setState({
      connectionState: state,
      isConnecting: state.status === 'connecting',
    });

    // Auto-load workspace path when connected
    if (state.status === 'connected' && state.connectionId) {
      const connections = useConnectionStore.getState().savedConnections;
      const conn = connections.find(c => c.id === state.connectionId);
      if (conn?.workspacePath) {
        useFileExplorerStore.getState().loadDirectory(conn.workspacePath).catch(() => {});
      }
    }
  });
}
