import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { FileEntry, FileNode, FileNodeType } from '@/types/file';
import { useConnectionStore } from './connection-store';
import { useRecentFilesStore } from './recent-files-store';
import { errorMessage } from '@/lib/utils';

function entryToNode(entry: FileEntry): FileNode {
  let type: FileNodeType = 'unknown';
  if (entry.isDir) type = 'directory';
  else if (entry.isFile) type = 'file';
  else if (entry.isSymlink) type = 'symlink';
  return { ...entry, type };
}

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
      const entries = await invoke<FileEntry[]>('list_directory', { path });
      const nodes = entries.map(entryToNode);
      set((state) => ({
        rootNodes: nodes,
        currentPath: path,
        isLoading: false,
        children: { ...state.children, [path]: nodes },
      }));

      // Save workspace path to current connection and add to recent files
      const connectionState = useConnectionStore.getState().connectionState;
      if (connectionState?.connectionId) {
        const savedConnections = useConnectionStore.getState().savedConnections;
        const conn = savedConnections.find(c => c.id === connectionState.connectionId);
        if (conn) {
          if (conn.workspacePath !== path) {
            const updatedConn = { ...conn, workspacePath: path };
            await useConnectionStore.getState().updateConnection(updatedConn);
          }
          // Add to recent files
          const name = path.split('/').filter(Boolean).pop() || path;
          await useRecentFilesStore.getState().addRecentFile(
            path,
            name,
            connectionState.connectionId,
            conn.name,
            true,
          );
        }
      }

      // Preload one level of subdirectories
      for (const node of nodes) {
        if (node.isDir) {
          try {
            const subEntries = await invoke<FileEntry[]>('list_directory', { path: node.path });
            const subNodes = subEntries.map(entryToNode);
            set((state) => ({
              children: { ...state.children, [node.path]: subNodes },
            }));
          } catch {
            // Skip directories we can't read
          }
        }
      }
    } catch (e) {
      set({ isLoading: false, error: errorMessage(e) });
    }
  },

  refresh: async () => {
    const { currentPath, expandedPaths } = get();
    if (!currentPath) return;

    set({ isLoading: true, error: null });
    try {
      const entries = await invoke<FileEntry[]>('list_directory', { path: currentPath });
      const nodes = entries.map(entryToNode);
      const newChildren: Record<string, FileNode[]> = { [currentPath]: nodes };

      // Reload all expanded directories
      for (const path of expandedPaths) {
        try {
          const subEntries = await invoke<FileEntry[]>('list_directory', { path });
          newChildren[path] = subEntries.map(entryToNode);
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
      set({ isLoading: false, error: errorMessage(e) });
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
          const subEntries = await invoke<FileEntry[]>('list_directory', { path });
	          const nodes = subEntries.map(entryToNode);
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
