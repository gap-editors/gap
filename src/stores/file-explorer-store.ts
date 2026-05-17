import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { FileNode } from '@/types/file';

interface FileExplorerStore {
  rootNodes: FileNode[];
  children: Record<string, FileNode[]>;
  currentPath: string;
  isLoading: boolean;
  error: string | null;
  expandedPaths: Set<string>;
  selectedPath: string | null;

  loadDirectory: (path: string) => Promise<void>;
  refresh: () => Promise<void>;
  navigateTo: (path: string) => Promise<void>;
  toggleExpanded: (path: string) => Promise<void>;
  selectPath: (path: string | null) => void;
  createDirectory: (parentPath: string, name: string) => Promise<void>;
  createFile: (parentPath: string, name: string) => Promise<void>;
  deleteItem: (path: string, isDirectory: boolean) => Promise<void>;
  renameItem: (oldPath: string, newPath: string) => Promise<void>;
  getChildren: (path: string) => FileNode[];
}

export const useFileExplorerStore = create<FileExplorerStore>((set, get) => ({
  rootNodes: [],
  children: {},
  currentPath: '',
  isLoading: false,
  error: null,
  expandedPaths: new Set(),
  selectedPath: null,

  loadDirectory: async (path: string) => {
    set({ isLoading: true, error: null });
    try {
      const nodes = await invoke<FileNode[]>('list_directory', { path });
      set((state) => ({
        rootNodes: nodes,
        currentPath: path,
        isLoading: false,
        children: { ...state.children, [path]: nodes },
      }));

      // Preload one level of subdirectories
      for (const node of nodes) {
        if (node.type === 'directory') {
          try {
            const subNodes = await invoke<FileNode[]>('list_directory', { path: node.path });
            set((state) => ({
              children: { ...state.children, [node.path]: subNodes },
            }));
          } catch {
            // Skip directories we can't read
          }
        }
      }
    } catch (e) {
      set({ isLoading: false, error: String(e) });
    }
  },

  refresh: async () => {
    const { currentPath, expandedPaths } = get();
    if (!currentPath) return;

    set({ isLoading: true, error: null });
    try {
      const nodes = await invoke<FileNode[]>('list_directory', { path: currentPath });
      const newChildren: Record<string, FileNode[]> = { [currentPath]: nodes };

      // Reload all expanded directories
      for (const path of expandedPaths) {
        try {
          newChildren[path] = await invoke<FileNode[]>('list_directory', { path });
        } catch {
          // Skip directories we can't read
        }
      }

      set({
        rootNodes: nodes,
        children: newChildren,
        isLoading: false,
      });
    } catch (e) {
      set({ isLoading: false, error: String(e) });
    }
  },

  navigateTo: async (path: string) => {
    set({ expandedPaths: new Set() });
    await get().loadDirectory(path);
  },

  toggleExpanded: async (path: string) => {
    const { expandedPaths } = get();
    const newExpanded = new Set(expandedPaths);
    if (newExpanded.has(path)) {
      newExpanded.delete(path);
    } else {
      newExpanded.add(path);
      // Load children if not cached
      const { children } = get();
      if (!children[path]) {
        try {
          const nodes = await invoke<FileNode[]>('list_directory', { path });
          set((state) => ({
            children: { ...state.children, [path]: nodes },
          }));
        } catch {
          // Can't load directory
        }
      }
    }
    set({ expandedPaths: newExpanded });
  },

  selectPath: (path: string | null) => set({ selectedPath: path }),

  createDirectory: async (parentPath: string, name: string) => {
    const fullPath = `${parentPath}/${name}`;
    await invoke('create_directory', { path: fullPath });
    await get().refresh();
  },

  createFile: async (parentPath: string, name: string) => {
    const fullPath = `${parentPath}/${name}`;
    await invoke('write_file', { path: fullPath, content: '' });
    await get().refresh();
  },

  deleteItem: async (path: string, isDirectory: boolean) => {
    if (isDirectory) {
      await invoke('delete_directory', { path });
    } else {
      await invoke('delete_file', { path });
    }
    await get().refresh();
  },

  renameItem: async (oldPath: string, newPath: string) => {
    await invoke('rename_path', { oldPath, newPath });
    await get().refresh();
  },

  getChildren: (path: string) => {
    return get().children[path] ?? [];
  },
}));
