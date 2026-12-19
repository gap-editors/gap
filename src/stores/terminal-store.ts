import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { TerminalSession } from '@/types/terminal';
import { useConnectionStore } from './connection-store';
import { isLocalConnection } from '@/types/connection';

interface ShellOutputEvent {
  shell_id: string;
  data: string; // base64 encoded
}

interface ShellClosedEvent {
  shell_id: string;
}

interface TerminalStore {
  sessions: TerminalSession[];
  activeSessionId: string | null;
  shellDataCallbacks: Map<string, (data: Uint8Array) => void>;
  error: string | null;

  createSession: () => Promise<void>;
  closeSession: (id: string) => void;
  activateSession: (id: string) => void;
  resizeSession: (id: string, cols: number, rows: number) => void;
  writeToSession: (id: string, data: string) => void;
  registerDataCallback: (shellId: string, cb: (data: Uint8Array) => void) => void;
  unregisterDataCallback: (shellId: string) => void;
}

// Decode base64 to Uint8Array
function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const useTerminalStore = create<TerminalStore>((set, get) => ({
  sessions: [],
  activeSessionId: null,
  shellDataCallbacks: new Map(),
  error: null,

  createSession: async () => {
    set({ error: null });

    const { connectionState, savedConnections } = useConnectionStore.getState();
    const activeConnection = savedConnections.find((c) => c.id === connectionState?.connectionId);
    if (isLocalConnection(activeConnection)) {
      set({ error: 'Terminal sessions are only available for SSH connections.' });
      return;
    }

    try {
      // Start shell on the remote server
      const shellId = await invoke<string>('start_shell', { cols: 80, rows: 24 });
      const id = crypto.randomUUID();
      const session: TerminalSession = {
        id,
        name: `Terminal ${get().sessions.length + 1}`,
        shellId,
        isConnected: true,
        isLoading: false,
        createdAt: new Date().toISOString(),
      };
      set((state) => ({
        sessions: [...state.sessions, session],
        activeSessionId: id,
      }));
    } catch (e) {
      const errMsg = e && typeof e === 'object' && 'message' in e
        ? String((e as { message: string }).message)
        : String(e);
      set({ error: errMsg });
      console.error('Failed to create terminal session:', e);
    }
  },

  closeSession: (id: string) => {
    const { sessions, activeSessionId, shellDataCallbacks } = get();
    const session = sessions.find((s) => s.id === id);
    if (session) {
      // Close shell on remote server
      invoke('close_shell', { shellId: session.shellId }).catch(() => {});
      // Remove callback
      const newMap = new Map(shellDataCallbacks);
      newMap.delete(session.shellId);
      set({ shellDataCallbacks: newMap });
    }

    const newSessions = sessions.filter((s) => s.id !== id);
    let newActiveId = activeSessionId;
    if (activeSessionId === id) {
      if (newSessions.length > 0) {
        const idx = sessions.findIndex((s) => s.id === id);
        newActiveId = newSessions[Math.min(idx, newSessions.length - 1)].id;
      } else {
        newActiveId = null;
      }
    }

    set({ sessions: newSessions, activeSessionId: newActiveId });
  },

  activateSession: (id: string) => set({ activeSessionId: id }),

  resizeSession: (id: string, cols: number, rows: number) => {
    const session = get().sessions.find((s) => s.id === id);
    if (session) {
      invoke('resize_pty', { shellId: session.shellId, cols, rows }).catch(() => {});
    }
  },

  writeToSession: (id: string, data: string) => {
    const session = get().sessions.find((s) => s.id === id);
    if (session && session.isConnected) {
      invoke('write_stdin', { shellId: session.shellId, data }).catch((e) => {
        console.error('Failed to write to terminal:', e);
      });
    }
  },

  registerDataCallback: (shellId: string, cb: (data: Uint8Array) => void) => {
    const { shellDataCallbacks } = get();
    const newMap = new Map(shellDataCallbacks);
    newMap.set(shellId, cb);
    set({ shellDataCallbacks: newMap });
  },

  unregisterDataCallback: (shellId: string) => {
    const { shellDataCallbacks } = get();
    const newMap = new Map(shellDataCallbacks);
    newMap.delete(shellId);
    set({ shellDataCallbacks: newMap });
  },
}));

// Set up Tauri event listeners for terminal
let listenerInitialized = false;
export async function initTerminalListener() {
  if (listenerInitialized) return;
  listenerInitialized = true;

  await listen<ShellOutputEvent>('shell-output', (event) => {
    const { shell_id, data } = event.payload;
    const { shellDataCallbacks } = useTerminalStore.getState();
    const cb = shellDataCallbacks.get(shell_id);
    if (cb) {
      try {
        // Decode base64 to Uint8Array
        const decoded = decodeBase64(data);
        cb(decoded);
      } catch (e) {
        console.error('Error in terminal data callback:', e);
      }
    }
  });

  await listen<ShellClosedEvent>('shell-closed', (event) => {
    const { shell_id } = event.payload;
    const { sessions, shellDataCallbacks } = useTerminalStore.getState();
    const session = sessions.find((s) => s.shellId === shell_id);
    if (session) {
      // Update session as disconnected
      useTerminalStore.setState((state) => ({
        sessions: state.sessions.map((s) =>
          s.id === session.id ? { ...s, isConnected: false } : s
        ),
      }));
      // Remove callback
      const newMap = new Map(shellDataCallbacks);
      newMap.delete(shell_id);
      useTerminalStore.setState({ shellDataCallbacks: newMap });
    }
  });
}
