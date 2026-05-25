import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { RecentItem } from '@/types/recent-files';

interface RecentFilesStore {
  recentItems: RecentItem[];
  isLoading: boolean;

  loadRecentFiles: () => Promise<void>;
  loadRecentFilesForConnection: (connectionId: string) => Promise<RecentItem[]>;
  addRecentFile: (
    path: string,
    name: string,
    connectionId: string,
    connectionName: string,
    isDirectory: boolean,
  ) => Promise<void>;
  clearRecentFiles: () => Promise<void>;
  clearRecentFilesForConnection: (connectionId: string) => Promise<void>;
}

export const useRecentFilesStore = create<RecentFilesStore>((set, get) => ({
  recentItems: [],
  isLoading: false,

  loadRecentFiles: async () => {
    set({ isLoading: true });
    try {
      const items = await invoke<RecentItem[]>('get_recent_files');
      set({ recentItems: items, isLoading: false });
    } catch {
      set({ isLoading: false });
    }
  },

  loadRecentFilesForConnection: async (connectionId: string) => {
    try {
      const items = await invoke<RecentItem[]>('get_recent_files_for_connection', { connectionId });
      return items;
    } catch {
      return [];
    }
  },

  addRecentFile: async (path, name, connectionId, connectionName, isDirectory) => {
    await invoke('add_recent_file', {
      path,
      name,
      connectionId,
      connectionName,
      isDirectory,
    });
    // Refresh the list
    await get().loadRecentFiles();
  },

  clearRecentFiles: async () => {
    await invoke('clear_recent_files');
    set({ recentItems: [] });
  },

  clearRecentFilesForConnection: async (connectionId: string) => {
    await invoke('clear_recent_files_for_connection', { connectionId });
    await get().loadRecentFiles();
  },
}));
