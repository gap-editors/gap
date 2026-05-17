import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { Workspace } from '@/types/workspace';

interface WorkspaceStore {
  currentWorkspace: Workspace | null;
  recentWorkspaces: Workspace[];
  isLoading: boolean;
  error: string | null;

  loadWorkspaces: () => Promise<void>;
  saveWorkspace: (workspace: Workspace) => Promise<void>;
  deleteWorkspace: (id: string) => Promise<void>;
  setCurrentWorkspace: (workspace: Workspace | null) => void;
}

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  currentWorkspace: null,
  recentWorkspaces: [],
  isLoading: false,
  error: null,

  loadWorkspaces: async () => {
    set({ isLoading: true });
    try {
      const workspaces = await invoke<Workspace[]>('load_workspaces');
      set({ recentWorkspaces: workspaces, isLoading: false });
    } catch (e) {
      set({ error: String(e), isLoading: false });
    }
  },

  saveWorkspace: async (workspace: Workspace) => {
    await invoke('save_workspace', { workspace });
    await get().loadWorkspaces();
  },

  deleteWorkspace: async (id: string) => {
    await invoke('delete_workspace', { id });
    await get().loadWorkspaces();
  },

  setCurrentWorkspace: (workspace: Workspace | null) => {
    set({ currentWorkspace: workspace });
  },
}));
