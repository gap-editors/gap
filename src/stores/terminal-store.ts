import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { TerminalSession } from '@/types/terminal';

interface ShellOutputEvent {
  shell_id: string;
  data: string;
}

interface ShellClosedEvent {
  shell_id: string;
}

interface TerminalStore {
  sessions: TerminalSession[];
  activeSessionId: string | null;
  shellDataCallbacks: Map<string, (data: string) => void>;

  createSession: () => Promise<void>;
  closeSession: (id: string) => void;
  activateSession: (id: string) => void;
  resizeSession: (id: string, cols: number, rows: number) => void;
  writeToSession: (id: string, data: string) => void;
  registerDataCallback: (shellId: string, cb: (data: string) => void) => void;
  unregisterDataCallback: (shellId: string) => void;
}

export const useTerminalStore = create<TerminalStore>((set, get) => ({
  sessions: [],
  activeSessionId: null,
  shellDataCallbacks: new Map(),

  createSession: async () => {
    try {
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
      console.error('Failed to create terminal session:', e);
    }
  },

  closeSession: (id: string) => {
    const { sessions, activeSessionId } = get();
    const session = sessions.find((s) => s.id === id);
    if (session) {
      invoke('close_shell', { shellId: session.shellId }).catch(() => {});
      const { shellDataCallbacks } = get();
      shellDataCallbacks.delete(session.shellId);
    }

    const newSessions = sessions.filter((s) => s.id !== id);
    let newActiveId = activeSessionId;
    if (activeSessionId === id) {
      const idx = sessions.findIndex((s) => s.id === id);
      if (newSessions.length > 0) {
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
    if (session) {
      invoke('write_stdin', { shellId: session.shellId, data }).catch(() => {});
    }
  },

  registerDataCallback: (shellId: string, cb: (data: string) => void) => {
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
      cb(data);
    }
  });

  await listen<ShellClosedEvent>('shell-closed', (event) => {
    const { shell_id } = event.payload;
    const { sessions } = useTerminalStore.getState();
    const session = sessions.find((s) => s.shellId === shell_id);
    if (session) {
      useTerminalStore.setState((state) => ({
        sessions: state.sessions.map((s) =>
          s.id === session.id ? { ...s, isConnected: false } : s
        ),
      }));
    }
  });
}
