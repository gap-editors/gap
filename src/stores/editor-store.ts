import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { EditorTab } from '@/types/editor';
import type { FileTypeInfo } from '@/types/file';
import { useConnectionStore } from './connection-store';
import { useRecentFilesStore } from './recent-files-store';

// Maximum file size to load (10MB)
const MAX_FILE_SIZE = 10 * 1024 * 1024;

interface PendingClose {
  tabId: string;
  action: 'close' | 'closeOthers' | 'closeAll';
}

interface EditorStore {
  tabs: EditorTab[];
  activeTabId: string | null;
  loadingTabs: Set<string>;
  pendingClose: PendingClose | null;
  autoSaveTimers: Map<string, ReturnType<typeof setTimeout>>;
  highlightLine: { tabId: string; lineNumber: number } | null;

  openFile: (filePath: string, fileName: string, content: string, language?: string) => void;
  closeTab: (tabId: string) => void;
  closeTabForce: (tabId: string) => void;
  closeAllTabs: () => void;
  closeOtherTabs: (tabId: string) => void;
  closeTabsByPath: (filePath: string) => void;
  activateTab: (tabId: string) => void;
  updateTabContent: (tabId: string, content: string) => void;
  markTabAsSaved: (tabId: string) => void;
  saveCurrentFile: () => Promise<void>;
  saveTab: (tabId: string) => Promise<void>;
  openRemoteFile: (filePath: string, fileName: string, lineNumber?: number) => Promise<void>;
  cancelLoading: (tabId: string) => void;
  confirmClose: (save: boolean) => Promise<void>;
  cancelPendingClose: () => void;
  setupAutoSave: (tabId: string) => void;
  clearAutoSave: (tabId: string) => void;
  setHighlightLine: (tabId: string, lineNumber: number) => void;
  clearHighlightLine: () => void;
}

export const useEditorStore = create<EditorStore>((set, get) => ({
  tabs: [],
  activeTabId: null,
  loadingTabs: new Set(),
  pendingClose: null,
  autoSaveTimers: new Map(),
  highlightLine: null,

  setHighlightLine: (tabId: string, lineNumber: number) => {
    set({ highlightLine: { tabId, lineNumber } });
  },

  clearHighlightLine: () => {
    set({ highlightLine: null });
  },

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

    get().setupAutoSave(id);
  },

  openRemoteFile: async (filePath, fileName, lineNumber) => {
    const { tabs, loadingTabs } = get();
    const existing = tabs.find((t) => t.filePath === filePath);
    if (existing) {
      set({ activeTabId: existing.id });
      // Jump to line if specified
      if (lineNumber && lineNumber > 0) {
        get().setHighlightLine(existing.id, lineNumber);
      }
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
      cursorLine: lineNumber ? lineNumber - 1 : 0,
      cursorColumn: 0,
      openedAt: new Date().toISOString(),
    };

    const newLoading = new Set(loadingTabs);
    newLoading.add(id);

    set({
      tabs: [...tabs, loadingTab],
      activeTabId: id,
      loadingTabs: newLoading,
    });

    try {
      // Check file size first — empty files (0 bytes) are always openable as text
      const fileInfo = await invoke<{ size: number }>('get_file_info', { path: filePath });

      if (!get().loadingTabs.has(id)) return;

      if (fileInfo.size === 0) {
        // Empty file — open directly as text
        const language = getLanguageFromPath(filePath);
        set((state) => ({
          tabs: state.tabs.map((t) =>
            t.id === id
              ? { ...t, content: '', originalContent: '', isLoading: false, language }
              : t
          ),
          loadingTabs: new Set([...state.loadingTabs].filter(x => x !== id)),
        }));

        // Add to recent files
        const connectionState = useConnectionStore.getState().connectionState;
        if (connectionState?.connectionId) {
          const savedConnections = useConnectionStore.getState().savedConnections;
          const conn = savedConnections.find(c => c.id === connectionState.connectionId);
          if (conn) {
            await useRecentFilesStore.getState().addRecentFile(
              filePath,
              fileName,
              connectionState.connectionId,
              conn.name,
              false,
            );
          }
        }

        get().setupAutoSave(id);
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

      const typeInfo = await invoke<FileTypeInfo>('detect_file_type', { path: filePath });

      if (!get().loadingTabs.has(id)) return;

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

      const content = await invoke<string>('read_file', { path: filePath });

      if (!get().loadingTabs.has(id)) return;

      const language = getLanguageFromPath(filePath);

      set((state) => ({
        tabs: state.tabs.map((t) =>
          t.id === id
            ? { ...t, content, originalContent: content, isLoading: false, language }
            : t
        ),
        loadingTabs: new Set([...state.loadingTabs].filter(x => x !== id)),
      }));

      // Add to recent files
      const connectionState = useConnectionStore.getState().connectionState;
      if (connectionState?.connectionId) {
        const savedConnections = useConnectionStore.getState().savedConnections;
        const conn = savedConnections.find(c => c.id === connectionState.connectionId);
        if (conn) {
          await useRecentFilesStore.getState().addRecentFile(
            filePath,
            fileName,
            connectionState.connectionId,
            conn.name,
            false,
          );
        }
      }

      get().setupAutoSave(id);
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

  setupAutoSave: (_tabId: string) => {
    // This will be called with settings from the component
  },

  clearAutoSave: (tabId: string) => {
    const { autoSaveTimers } = get();
    const timer = autoSaveTimers.get(tabId);
    if (timer) {
      clearTimeout(timer);
      const newTimers = new Map(autoSaveTimers);
      newTimers.delete(tabId);
      set({ autoSaveTimers: newTimers });
    }
  },

  closeTab: (tabId) => {
    const { tabs } = get();
    const tab = tabs.find((t) => t.id === tabId);

    // If tab is modified, show confirmation
    if (tab?.isModified) {
      set({ pendingClose: { tabId, action: 'close' } });
      return;
    }

    get().closeTabForce(tabId);
  },

  closeTabForce: (tabId) => {
    const { tabs, activeTabId, loadingTabs, autoSaveTimers } = get();

    // Clear auto-save timer
    const timer = autoSaveTimers.get(tabId);
    if (timer) {
      clearTimeout(timer);
      autoSaveTimers.delete(tabId);
    }

    const idx = tabs.findIndex((t) => t.id === tabId);
    const newTabs = tabs.filter((t) => t.id !== tabId);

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

    set({ tabs: newTabs, activeTabId: newActiveId, loadingTabs: newLoading, pendingClose: null });
  },

  closeAllTabs: () => {
    const { tabs } = get();
    const modifiedTabs = tabs.filter(t => t.isModified);

    if (modifiedTabs.length > 0) {
      set({ pendingClose: { tabId: modifiedTabs[0].id, action: 'closeAll' } });
      return;
    }

    set({ tabs: [], activeTabId: null, loadingTabs: new Set() });
  },

  closeOtherTabs: (tabId) => {
    const { tabs } = get();
    const otherTabs = tabs.filter(t => t.id !== tabId);
    const modifiedOthers = otherTabs.filter(t => t.isModified);

    if (modifiedOthers.length > 0) {
      set({ pendingClose: { tabId, action: 'closeOthers' } });
      return;
    }

    const tab = tabs.find((t) => t.id === tabId);
    if (tab) {
      set({ tabs: [tab], activeTabId: tabId });
    }
  },

  closeTabsByPath: (filePath) => {
    const { tabs, activeTabId, loadingTabs, autoSaveTimers } = get();

    // Clear auto-save timers for removed tabs
    tabs.filter(t => t.filePath === filePath).forEach(t => {
      const timer = autoSaveTimers.get(t.id);
      if (timer) clearTimeout(timer);
    });

    const newTabs = tabs.filter((t) => t.filePath !== filePath);
    const newActiveId = newTabs.find((t) => t.id === activeTabId)?.id ?? newTabs[0]?.id ?? null;

    const removedIds = tabs.filter(t => t.filePath === filePath).map(t => t.id);
    const newLoading = new Set(loadingTabs);
    removedIds.forEach(id => newLoading.delete(id));

    const newTimers = new Map(autoSaveTimers);
    removedIds.forEach(id => newTimers.delete(id));

    set({ tabs: newTabs, activeTabId: newActiveId, loadingTabs: newLoading, autoSaveTimers: newTimers });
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

  saveTab: async (tabId: string) => {
    const { tabs } = get();
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab || !tab.content) return;

    await invoke('write_file', { path: tab.filePath, content: tab.content });
    get().markTabAsSaved(tabId);
  },

  confirmClose: async (save: boolean) => {
    const { pendingClose, tabs } = get();
    if (!pendingClose) return;

    const { tabId, action } = pendingClose;

    if (save) {
      // Save the current tab if it's modified
      const tab = tabs.find(t => t.id === tabId);
      if (tab?.isModified && tab.content) {
        await invoke('write_file', { path: tab.filePath, content: tab.content });
        get().markTabAsSaved(tabId);
      }
    }

    if (action === 'close') {
      get().closeTabForce(tabId);
    } else if (action === 'closeOthers') {
      // Close all tabs except the specified one
      const tab = tabs.find(t => t.id === tabId);
      if (tab) {
        // Save all modified tabs first if save is true
        if (save) {
          for (const t of tabs) {
            if (t.id !== tabId && t.isModified && t.content) {
              try {
                await invoke('write_file', { path: t.filePath, content: t.content });
              } catch {}
            }
          }
        }
        set({ tabs: [tab], activeTabId: tabId, pendingClose: null });
      }
    } else if (action === 'closeAll') {
      if (save) {
        for (const t of tabs) {
          if (t.isModified && t.content) {
            try {
              await invoke('write_file', { path: t.filePath, content: t.content });
            } catch {}
          }
        }
      }
      set({ tabs: [], activeTabId: null, loadingTabs: new Set(), pendingClose: null });
    }
  },

  cancelPendingClose: () => {
    set({ pendingClose: null });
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
