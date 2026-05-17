import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { ConnectionConfig, ConnectionState, ConnectionStatus } from '@/types/connection';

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
    set({ isConnecting: true });
    try {
      await invoke('connect', { config });
      set({
        connectionState: {
          connectionId: config.id,
          status: 'connecting',
          breadcrumbs: [],
        },
      });
    } catch (e) {
      set({
        connectionState: {
          connectionId: config.id,
          status: 'error',
          error: String(e),
          breadcrumbs: [],
        },
        isConnecting: false,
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
    await invoke('cancel_connect');
    set({ isConnecting: false });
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
  });
}
