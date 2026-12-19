import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { EditorTab } from '@/types/editor';
import { useConnectionStore } from './connection-store';
import { useRecentFilesStore } from './recent-files-store';

// Maximum file size to load (10MB)
const MAX_FILE_SIZE = 10 * 1024 * 1024;

// ============ Content Cache ============

interface CachedFile {
  content: string;
  language: string;
  size: number;
  timestamp: number;
}

const MAX_CACHE_SIZE = 50;

/** In-memory LRU cache for file contents. Eliminates re-fetching recently opened files. */
class FileContentCache {
  private cache = new Map<string, CachedFile>();

  get(filePath: string): CachedFile | undefined {
    const entry = this.cache.get(filePath);
    if (entry) {
      // Move to end (most recently used) by re-inserting
      this.cache.delete(filePath);
      this.cache.set(filePath, entry);
    }
    return entry;
  }

  set(filePath: string, content: string, language: string, size: number): void {
    // Delete first to ensure insertion order (Map maintains insertion order)
    this.cache.delete(filePath);
    this.cache.set(filePath, { content, language, size, timestamp: Date.now() });

    // Evict oldest entries if over limit
    if (this.cache.size > MAX_CACHE_SIZE) {
      const keysToDelete = Array.from(this.cache.keys()).slice(0, this.cache.size - MAX_CACHE_SIZE);
      for (const key of keysToDelete) {
        this.cache.delete(key);
      }
    }
  }

  has(filePath: string): boolean {
    return this.cache.has(filePath);
  }

  invalidate(filePath: string): void {
    this.cache.delete(filePath);
  }

  clear(): void {
    this.cache.clear();
  }
}

const contentCache = new FileContentCache();

// ============ Prefetch Manager ============

/** Adapter to decouple from file-explorer-store and avoid circular dependency. */
let getSiblingsFn: ((filePath: string) => Array<{ path: string; size: number; isDir: boolean }> | null) | null = null;

/**
 * Register a function that returns sibling files for a given file path.
 * Called at app init from the component layer where both stores are imported.
 */
export function registerSiblingsProvider(
  fn: (filePath: string) => Array<{ path: string; size: number; isDir: boolean }> | null
) {
  getSiblingsFn = fn;
}

/** Tracks which files are currently being prefetched to avoid duplicate requests. */
const prefetchingFiles = new Set<string>();

/** Known text file extensions — skip prefetching for non-text files. */
const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'json', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf',
  'js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs',
  'py', 'rb', 'go', 'rs', 'java', 'kt', 'swift', 'dart', 'lua',
  'c', 'h', 'cpp', 'hpp', 'cs', 'php',
  'html', 'htm', 'css', 'scss', 'less', 'vue', 'svelte',
  'sh', 'bash', 'zsh', 'fish',
  'sql', 'xml', 'svg',
  'gitignore', 'env', 'dockerfile', 'makefile',
  'lock', 'log',
  'tf', 'tfvars',
  'proto', 'graphql', 'gql',
  'rs', 'toml',
]);

const MAX_PREFETCH_SIZE = 256 * 1024; // Only prefetch files under 256KB
const MAX_PREFETCH_CONCURRENT = 3;    // Max concurrent prefetch requests

let activePrefetchCount = 0;
const prefetchQueue: string[] = [];

function isLikelyTextFile(path: string, size: number): boolean {
  if (size > MAX_PREFETCH_SIZE) return false;
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  // Files with no extension could be text (Makefile, Dockerfile, etc.)
  if (!ext) {
    const name = path.split('/').pop()?.toLowerCase() ?? '';
    return ['makefile', 'dockerfile', 'vagrantfile', 'gemfile', 'rakefile', '.gitignore', '.env'].some(n => name.includes(n));
  }
  return TEXT_EXTENSIONS.has(ext);
}

/** Prefetch a file in the background — non-blocking, best-effort. */
function prefetchFile(filePath: string): void {
  // Skip if already cached, already prefetching, or already in queue
  if (contentCache.has(filePath) || prefetchingFiles.has(filePath) || prefetchQueue.includes(filePath)) {
    return;
  }

  prefetchQueue.push(filePath);
  processPrefetchQueue();
}

function processPrefetchQueue(): void {
  while (activePrefetchCount < MAX_PREFETCH_CONCURRENT && prefetchQueue.length > 0) {
    const filePath = prefetchQueue.shift()!;
    if (contentCache.has(filePath) || prefetchingFiles.has(filePath)) continue;

    prefetchingFiles.add(filePath);
    activePrefetchCount++;

    invoke<{
      content: string | null;
      size: number;
      isText: boolean;
      isBinary: boolean;
      tooLarge: boolean;
    }>('open_remote_file', { path: filePath, maxSize: MAX_PREFETCH_SIZE })
      .then((result) => {
        if (result.content && result.isText) {
          const language = getLanguageFromPath(filePath);
          contentCache.set(filePath, result.content, language, result.size);
        }
      })
      .catch(() => {
        // Prefetch is best-effort; ignore errors
      })
      .finally(() => {
        prefetchingFiles.delete(filePath);
        activePrefetchCount--;
        processPrefetchQueue();
      });
  }
}

/** Prefetch sibling files in the same directory as the just-opened file. */
function prefetchSiblings(openedFilePath: string): void {
  if (!getSiblingsFn) return;

  // Defer to avoid blocking the current operation
  setTimeout(() => {
    try {
      const siblings = getSiblingsFn!(openedFilePath);
      if (!siblings) return;

      // Prefetch up to 5 sibling text files that aren't the current file and aren't already cached
      let count = 0;
      for (const node of siblings) {
        if (count >= 5) break;
        if (node.isDir || node.path === openedFilePath) continue;
        if (contentCache.has(node.path)) continue;
        if (!isLikelyTextFile(node.path, node.size)) continue;

        prefetchFile(node.path);
        count++;
      }
    } catch {
      // Best effort — don't break anything
    }
  }, 100);
}

// ============ Store ============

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
  updateCursorPosition: (tabId: string, line: number, column: number) => void;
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
  invalidateCache: (filePath: string) => void;
  prefetchFile: (filePath: string) => void;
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

    // If file is already open in a tab, just activate it
    const existing = tabs.find((t) => t.filePath === filePath);
    if (existing) {
      set({ activeTabId: existing.id });
      if (lineNumber && lineNumber > 0) {
        get().setHighlightLine(existing.id, lineNumber);
      }
      return;
    }

    // Check content cache first — if we have it, open instantly with no loading state
    const cached = contentCache.get(filePath);
    if (cached) {
      const id = crypto.randomUUID();
      const tab: EditorTab = {
        id,
        filePath,
        fileName,
        content: cached.content,
        originalContent: cached.content,
        isModified: false,
        isLoading: false,
        isReadOnly: false,
        cursorLine: lineNumber ? lineNumber - 1 : 0,
        cursorColumn: 0,
        openedAt: new Date().toISOString(),
        language: cached.language,
      };

      set({
        tabs: [...tabs, tab],
        activeTabId: id,
      });

      if (lineNumber && lineNumber > 0) {
        get().setHighlightLine(id, lineNumber);
      }

      addRecentFile(filePath, fileName);
      get().setupAutoSave(id);

      // Prefetch siblings in the background
      prefetchSiblings(filePath);
      return;
    }

    // No cache — need to fetch. Use the optimized single-call backend command.
    const id = crypto.randomUUID();

    // Create tab with loading state but optimistically show it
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
      // Single optimized backend call instead of 3 sequential calls
      const result = await invoke<{
        content: string | null;
        size: number;
        isText: boolean;
        isBinary: boolean;
        tooLarge: boolean;
      }>('open_remote_file', { path: filePath, maxSize: MAX_FILE_SIZE });

      if (!get().loadingTabs.has(id)) return;

      const language = getLanguageFromPath(filePath);

      if (result.tooLarge) {
        const sizeMB = (result.size / (1024 * 1024)).toFixed(2);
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

      if (result.isBinary) {
        set((state) => ({
          tabs: state.tabs.map((t) =>
            t.id === id
              ? { ...t, isLoading: false, isReadOnly: true, content: `[Binary file]\n\nThis file cannot be opened in the editor.` }
              : t
          ),
          loadingTabs: new Set([...state.loadingTabs].filter(x => x !== id)),
        }));
        return;
      }

      // Success — update tab with content
      const content = result.content ?? '';
      set((state) => ({
        tabs: state.tabs.map((t) =>
          t.id === id
            ? { ...t, content, originalContent: content, isLoading: false, language }
            : t
        ),
        loadingTabs: new Set([...state.loadingTabs].filter(x => x !== id)),
      }));

      // Cache the content for future opens
      contentCache.set(filePath, content, language, result.size);

      addRecentFile(filePath, fileName);
      get().setupAutoSave(id);

      // Prefetch sibling files in the background
      prefetchSiblings(filePath);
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

  invalidateCache: (filePath: string) => {
    contentCache.invalidate(filePath);
  },

  prefetchFile: (filePath: string) => {
    // Skip if already open in a tab
    const { tabs } = get();
    if (tabs.some(t => t.filePath === filePath)) return;
    // Skip if already cached
    if (contentCache.has(filePath)) return;
    // Trigger background prefetch
    prefetchFile(filePath);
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

  updateCursorPosition: (tabId, line, column) => {
    set((state) => {
      const tab = state.tabs.find((t) => t.id === tabId);
      if (!tab || (tab.cursorLine === line && tab.cursorColumn === column)) return state;
      return {
        tabs: state.tabs.map((t) =>
          t.id === tabId ? { ...t, cursorLine: line, cursorColumn: column } : t
        ),
      };
    });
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
    // Empty content is valid — only skip placeholder/read-only tabs.
    if (!tab || tab.isReadOnly || tab.content === undefined) return;

    try {
      await invoke('write_file', { path: tab.filePath, content: tab.content });
      get().markTabAsSaved(tab.id);
      // Update cache with latest content
      contentCache.set(tab.filePath, tab.content, tab.language ?? 'plaintext', 0);
    } catch (e) {
      console.error('Failed to save file:', e);
    }
  },

  saveTab: async (tabId: string) => {
    const { tabs } = get();
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab || tab.isReadOnly || tab.content === undefined) return;

    await invoke('write_file', { path: tab.filePath, content: tab.content });
    get().markTabAsSaved(tabId);
    // Update cache with latest content
    contentCache.set(tab.filePath, tab.content, tab.language ?? 'plaintext', 0);
  },

  confirmClose: async (save: boolean) => {
    const { pendingClose, tabs } = get();
    if (!pendingClose) return;

    const { tabId, action } = pendingClose;

    if (save) {
      // Save the current tab if it's modified (placeholder/read-only tabs are never written)
      const tab = tabs.find(t => t.id === tabId);
      if (tab?.isModified && !tab.isReadOnly && tab.content !== undefined) {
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
            if (t.id !== tabId && t.isModified && !t.isReadOnly && t.content !== undefined) {
              try {
                await invoke('write_file', { path: t.filePath, content: t.content });
              } catch (e) {
                console.error('Failed to save file before closing:', e);
              }
            }
          }
        }
        set({ tabs: [tab], activeTabId: tabId, pendingClose: null });
      }
    } else if (action === 'closeAll') {
      if (save) {
        for (const t of tabs) {
          if (t.isModified && !t.isReadOnly && t.content !== undefined) {
            try {
              await invoke('write_file', { path: t.filePath, content: t.content });
            } catch (e) {
              console.error('Failed to save file before closing:', e);
            }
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

// ============ Helper ============

/** Add to recent files — extracted to avoid duplication. */
async function addRecentFile(filePath: string, fileName: string) {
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
}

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
