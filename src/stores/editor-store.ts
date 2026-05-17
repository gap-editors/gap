import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { EditorTab } from '@/types/editor';
import type { FileTypeInfo } from '@/types/file';

// Maximum file size to load (10MB)
const MAX_FILE_SIZE = 10 * 1024 * 1024;

interface EditorStore {
  tabs: EditorTab[];
  activeTabId: string | null;
  loadingTabs: Set<string>; // Track tabs being loaded for cancellation

  openFile: (filePath: string, fileName: string, content: string, language?: string) => void;
  closeTab: (tabId: string) => void;
  closeAllTabs: () => void;
  closeOtherTabs: (tabId: string) => void;
  closeTabsByPath: (filePath: string) => void;
  activateTab: (tabId: string) => void;
  updateTabContent: (tabId: string, content: string) => void;
  markTabAsSaved: (tabId: string) => void;
  saveCurrentFile: () => Promise<void>;
  openRemoteFile: (filePath: string, fileName: string) => Promise<void>;
  cancelLoading: (tabId: string) => void;
}

export const useEditorStore = create<EditorStore>((set, get) => ({
  tabs: [],
  activeTabId: null,
  loadingTabs: new Set(),

  openFile: (filePath, fileName, content, language) => {
    const { tabs } = get();
    const existing = tabs.find((t) => t.filePath === filePath);
    if (existing) {
      set({ activeTabId: existing.id });
      return;
    }

    const id = crypto.randomUUID();
    const tab: EditorTab = {
      id,
      filePath,
      fileName,
      content,
      originalContent: content,
      isModified: false,
      isLoading: false,
      isReadOnly: false,
      cursorLine: 0,
      cursorColumn: 0,
      openedAt: new Date().toISOString(),
      language,
    };

    set({
      tabs: [...tabs, tab],
      activeTabId: id,
    });
  },

  openRemoteFile: async (filePath, fileName) => {
    const { tabs, loadingTabs } = get();
    const existing = tabs.find((t) => t.filePath === filePath);
    if (existing) {
      set({ activeTabId: existing.id });
      return;
    }

    const id = crypto.randomUUID();
    const loadingTab: EditorTab = {
      id,
      filePath,
      fileName,
      content: undefined,
      originalContent: '',
      isModified: false,
      isLoading: true,
      isReadOnly: false,
      cursorLine: 0,
      cursorColumn: 0,
      openedAt: new Date().toISOString(),
    };

    // Add to loading set
    const newLoading = new Set(loadingTabs);
    newLoading.add(id);

    set({
      tabs: [...tabs, loadingTab],
      activeTabId: id,
      loadingTabs: newLoading,
    });

    try {
      // First check file type
      const typeInfo = await invoke<FileTypeInfo>('detect_file_type', { path: filePath });

      // Check if loading was cancelled
      if (!get().loadingTabs.has(id)) {
        return;
      }

      if (!typeInfo.canOpen) {
        set((state) => ({
          tabs: state.tabs.map((t) =>
            t.id === id
              ? { ...t, isLoading: false, isReadOnly: true, content: `[Binary file]\n\nThis file cannot be opened in the editor.\n\nType: ${typeInfo.description}` }
              : t
          ),
          loadingTabs: new Set([...state.loadingTabs].filter(x => x !== id)),
        }));
        return;
      }

      // Get file info to check size
      const fileInfo = await invoke<{ size: number }>('get_file_info', { path: filePath });

      // Check if loading was cancelled
      if (!get().loadingTabs.has(id)) {
        return;
      }

      if (fileInfo.size > MAX_FILE_SIZE) {
        const sizeMB = (fileInfo.size / (1024 * 1024)).toFixed(2);
        set((state) => ({
          tabs: state.tabs.map((t) =>
            t.id === id
              ? { ...t, isLoading: false, isReadOnly: true, content: `[File too large]\n\nThis file is ${sizeMB}MB which exceeds the 10MB limit.\n\nLarge files cannot be opened in the editor for performance reasons.` }
              : t
          ),
          loadingTabs: new Set([...state.loadingTabs].filter(x => x !== id)),
        }));
        return;
      }

      // Read file content
      const content = await invoke<string>('read_file', { path: filePath });

      // Check if loading was cancelled
      if (!get().loadingTabs.has(id)) {
        return;
      }

      const language = getLanguageFromPath(filePath);

      set((state) => ({
        tabs: state.tabs.map((t) =>
          t.id === id
            ? { ...t, content, originalContent: content, isLoading: false, language }
            : t
        ),
        loadingTabs: new Set([...state.loadingTabs].filter(x => x !== id)),
      }));
    } catch (e) {
      const errMsg = e && typeof e === 'object' && 'message' in e
        ? String((e as { message: string }).message)
        : String(e);

      set((state) => ({
        tabs: state.tabs.map((t) =>
          t.id === id
            ? { ...t, isLoading: false, isReadOnly: true, content: `[Error loading file]\n\n${errMsg}` }
            : t
        ),
        loadingTabs: new Set([...state.loadingTabs].filter(x => x !== id)),
      }));
    }
  },

  cancelLoading: (tabId: string) => {
    set((state) => {
      const newLoading = new Set(state.loadingTabs);
      newLoading.delete(tabId);
      return {
        loadingTabs: newLoading,
        tabs: state.tabs.map((t) =>
          t.id === tabId && t.isLoading
            ? { ...t, isLoading: false, isReadOnly: true, content: '[Loading cancelled]' }
            : t
        ),
      };
    });
  },

  closeTab: (tabId) => {
    const { tabs, activeTabId, loadingTabs } = get();
    const idx = tabs.findIndex((t) => t.id === tabId);
    const newTabs = tabs.filter((t) => t.id !== tabId);

    // Cancel loading if needed
    const newLoading = new Set(loadingTabs);
    newLoading.delete(tabId);

    let newActiveId = activeTabId;
    if (activeTabId === tabId) {
      if (newTabs.length > 0) {
        const newIdx = Math.min(idx, newTabs.length - 1);
        newActiveId = newTabs[newIdx].id;
      } else {
        newActiveId = null;
      }
    }

    set({ tabs: newTabs, activeTabId: newActiveId, loadingTabs: newLoading });
  },

  closeAllTabs: () => set({ tabs: [], activeTabId: null, loadingTabs: new Set() }),

  closeOtherTabs: (tabId) => {
    const { tabs, loadingTabs } = get();
    const tab = tabs.find((t) => t.id === tabId);
    if (tab) {
      // Cancel loading for other tabs
      const newLoading = new Set(loadingTabs);
      tabs.forEach(t => {
        if (t.id !== tabId && t.isLoading) {
          newLoading.delete(t.id);
        }
      });
      set({ tabs: [tab], activeTabId: tabId, loadingTabs: newLoading });
    }
  },

  closeTabsByPath: (filePath) => {
    const { tabs, activeTabId, loadingTabs } = get();
    const newTabs = tabs.filter((t) => t.filePath !== filePath);
    const newActiveId = newTabs.find((t) => t.id === activeTabId)?.id ?? newTabs[0]?.id ?? null;

    // Cancel loading for removed tabs
    const removedIds = tabs.filter(t => t.filePath === filePath).map(t => t.id);
    const newLoading = new Set(loadingTabs);
    removedIds.forEach(id => newLoading.delete(id));

    set({ tabs: newTabs, activeTabId: newActiveId, loadingTabs: newLoading });
  },

  activateTab: (tabId) => set({ activeTabId: tabId }),

  updateTabContent: (tabId, content) => {
    set((state) => ({
      tabs: state.tabs.map((t) => {
        if (t.id !== tabId) return t;
        const isModified = content !== t.originalContent;
        return { ...t, content, isModified, lastModified: isModified ? new Date().toISOString() : t.lastModified };
      }),
    }));
  },

  markTabAsSaved: (tabId) => {
    set((state) => ({
      tabs: state.tabs.map((t) => {
        if (t.id !== tabId) return t;
        return { ...t, isModified: false, originalContent: t.content ?? '' };
      }),
    }));
  },

  saveCurrentFile: async () => {
    const { tabs, activeTabId } = get();
    const tab = tabs.find((t) => t.id === activeTabId);
    if (!tab || !tab.content) return;

    await invoke('write_file', { path: tab.filePath, content: tab.content });
    get().markTabAsSaved(tab.id);
  },
}));

function getLanguageFromPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    js: 'javascript',
    jsx: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    json: 'json',
    html: 'html',
    htm: 'html',
    css: 'css',
    scss: 'scss',
    less: 'less',
    py: 'python',
    rb: 'ruby',
    go: 'go',
    rs: 'rust',
    java: 'java',
    cpp: 'cpp',
    c: 'c',
    h: 'c',
    hpp: 'cpp',
    cs: 'csharp',
    php: 'php',
    swift: 'swift',
    kt: 'kotlin',
    yaml: 'yaml',
    yml: 'yaml',
    xml: 'xml',
    md: 'markdown',
    sql: 'sql',
    sh: 'shell',
    bash: 'shell',
    zsh: 'shell',
    dockerfile: 'dockerfile',
    makefile: 'makefile',
    toml: 'ini',
    ini: 'ini',
    cfg: 'ini',
    conf: 'ini',
    dart: 'dart',
    lua: 'lua',
    r: 'r',
    vue: 'html',
    svelte: 'html',
  };
  return map[ext] ?? 'plaintext';
}
