import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { LayoutState } from '@/types/workspace';
import { defaultLayoutState } from '@/types/workspace';

interface LayoutStore extends LayoutState {
  setSidebarWidth: (width: number) => void;
  toggleSidebar: () => void;
  setTerminalHeight: (height: number) => void;
  toggleTerminal: () => void;
  setActivePanel: (panel: number) => void;
  togglePanel: (panel: number) => void;
  setOutlineWidth: (width: number) => void;
  setOutlineVisible: (visible: boolean) => void;
  toggleOutline: () => void;
  loadLayout: () => Promise<void>;
}

let saveTimeout: ReturnType<typeof setTimeout> | null = null;

function debouncedSave(state: LayoutState) {
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    invoke('save_layout', { layout: state }).catch(() => {});
  }, 500);
}

export const useLayoutStore = create<LayoutStore>((set, get) => ({
  ...defaultLayoutState,

  setSidebarWidth: (width: number) => {
    set({ sidebarWidth: width });
    debouncedSave(get());
  },

  toggleSidebar: () => {
    set((state) => ({ sidebarVisible: !state.sidebarVisible }));
    debouncedSave(get());
  },

  setTerminalHeight: (height: number) => {
    set({ terminalHeight: height });
    debouncedSave(get());
  },

  toggleTerminal: () => {
    set((state) => ({ terminalVisible: !state.terminalVisible }));
    debouncedSave(get());
  },

  setActivePanel: (panel: number) => {
    set({ activePanel: panel, sidebarVisible: true });
    debouncedSave(get());
  },

  togglePanel: (panel: number) => {
    const { activePanel, sidebarVisible } = get();
    if (activePanel === panel && sidebarVisible) {
      set({ sidebarVisible: false });
    } else {
      set({ activePanel: panel, sidebarVisible: true });
    }
    debouncedSave(get());
  },

  setOutlineWidth: (width: number) => {
    set({ outlineWidth: width });
    debouncedSave(get());
  },

  setOutlineVisible: (visible: boolean) => {
    set({ outlineVisible: visible });
    debouncedSave(get());
  },

  toggleOutline: () => {
    set((state) => ({ outlineVisible: !state.outlineVisible }));
    debouncedSave(get());
  },

  loadLayout: async () => {
    try {
      const layout = await invoke<LayoutState>('load_layout');
      set(layout);
    } catch {
      // Use defaults
    }
  },
}));
