import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { AppSettings, EditorSettings, ThemeSettings, KeyboardSettings } from '@/types/settings';
import { defaultAppSettings } from '@/types/settings';

interface SettingsStore {
  settings: AppSettings;
  isLoaded: boolean;

  updateEditorSettings: (editor: Partial<EditorSettings>) => void;
  updateThemeSettings: (theme: Partial<ThemeSettings>) => void;
  updateKeyboardSettings: (keyboard: Partial<KeyboardSettings>) => void;
  loadSettings: () => Promise<void>;
}

let saveTimeout: ReturnType<typeof setTimeout> | null = null;

function debouncedSave(settings: AppSettings) {
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    invoke('save_settings', { settings }).catch(() => {});
  }, 300);
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  settings: defaultAppSettings,
  isLoaded: false,

  updateEditorSettings: (editor: Partial<EditorSettings>) => {
    set((state) => ({
      settings: {
        ...state.settings,
        editor: { ...state.settings.editor, ...editor },
      },
    }));
    debouncedSave(get().settings);
  },

  updateThemeSettings: (theme: Partial<ThemeSettings>) => {
    set((state) => ({
      settings: {
        ...state.settings,
        theme: { ...state.settings.theme, ...theme },
      },
    }));
    debouncedSave(get().settings);
  },

  updateKeyboardSettings: (keyboard: Partial<KeyboardSettings>) => {
    set((state) => ({
      settings: {
        ...state.settings,
        keyboard: { ...state.settings.keyboard, ...keyboard },
      },
    }));
    debouncedSave(get().settings);
  },

  loadSettings: async () => {
    try {
      const loaded = await invoke<Partial<AppSettings>>('load_settings');
      // Merge with defaults so settings saved by older versions keep working.
      set({
        settings: {
          ...defaultAppSettings,
          ...loaded,
          editor: { ...defaultAppSettings.editor, ...(loaded.editor ?? {}) },
          theme: { ...defaultAppSettings.theme, ...(loaded.theme ?? {}) },
          keyboard: { ...defaultAppSettings.keyboard, ...(loaded.keyboard ?? {}) },
        },
        isLoaded: true,
      });
    } catch {
      set({ isLoaded: true });
    }
  },
}));
