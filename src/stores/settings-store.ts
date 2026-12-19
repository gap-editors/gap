import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { AppSettings, EditorSettings, ThemeSettings, KeyboardSettings, LanguageServerSettings } from '@/types/settings';
import { defaultAppSettings, defaultEditorSettings, defaultLanguageServerSettings } from '@/types/settings';

/** Older builds stored this mono stack before Geist Mono was bundled. */
const LEGACY_MONO_STACK = 'jetbrainsmono,menlo,monaco,couriernew,monospace';
const normalizeFontStack = (value: string | undefined) =>
  (value ?? '').replace(/[\s'"]/g, '').toLowerCase();

interface SettingsStore {
  settings: AppSettings;
  isLoaded: boolean;

  updateEditorSettings: (editor: Partial<EditorSettings>) => void;
  updateThemeSettings: (theme: Partial<ThemeSettings>) => void;
  updateKeyboardSettings: (keyboard: Partial<KeyboardSettings>) => void;
  updateLanguageServerSettings: (server: Partial<LanguageServerSettings>) => void;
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

  updateLanguageServerSettings: (server: Partial<LanguageServerSettings>) => {
    set((state) => ({
      settings: {
        ...state.settings,
        languageServer: { ...state.settings.languageServer, ...server },
      },
    }));
    debouncedSave(get().settings);
  },

  loadSettings: async () => {
    try {
      const loaded = await invoke<Partial<AppSettings>>('load_settings');
      // Upgrade the old default font stack to the bundled Geist Mono stack.
      const loadedFont = normalizeFontStack(loaded.editor?.fontFamily);
      const upgradeFont = !loadedFont || loadedFont === LEGACY_MONO_STACK;

      // Merge with defaults so settings saved by older versions keep working.
      set({
        settings: {
          ...defaultAppSettings,
          ...loaded,
          editor: {
            ...defaultEditorSettings,
            ...(loaded.editor ?? {}),
            ...(upgradeFont ? { fontFamily: defaultEditorSettings.fontFamily } : {}),
          },
          theme: { ...defaultAppSettings.theme, ...(loaded.theme ?? {}) },
          keyboard: { ...defaultAppSettings.keyboard, ...(loaded.keyboard ?? {}) },
          languageServer: { ...defaultLanguageServerSettings, ...(loaded.languageServer ?? {}) },
        },
        isLoaded: true,
      });
    } catch {
      set({ isLoaded: true });
    }
  },
}));
