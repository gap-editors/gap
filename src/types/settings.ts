export interface EditorSettings {
  showLineNumbers: boolean;
  wordWrap: boolean;
  fontSize: number;
  fontFamily: string;
  fontWeight: number;
  tabSize: number;
  useSpaces: boolean;
  autoSave: boolean;
  autoSaveInterval: number;
  autoCompleteBrackets: boolean;
  autoCompleteQuotes: boolean;
  autoIndent: boolean;
  enableSyntaxHighlighting: boolean;
  showMinimap: boolean;
}

/** Accent color preset — maps to oklch hue values for dynamic theming */
export interface AccentColorPreset {
  name: string;
  hue: number | null; // null means gray (no chroma)
}

export const ACCENT_COLOR_PRESETS: AccentColorPreset[] = [
  { name: 'Blue', hue: 264 },
  { name: 'Purple', hue: 304 },
  { name: 'Pink', hue: 330 },
  { name: 'Red', hue: 22 },
  { name: 'Orange', hue: 45 },
  { name: 'Green', hue: 162 },
  { name: 'Zinc', hue: null },
];

export type ThemeMode = 'dark' | 'light' | 'system';

/** Code editor colour themes. `auto` follows the active app theme. */
export type EditorThemeId = 'auto' | 'atom-one-dark' | 'atom-one-light' | 'dracula';

export interface ThemeSettings {
  themeMode: ThemeMode;
  accentColor: string; // accent color name, e.g. 'blue', 'green', etc.
  editorTheme: EditorThemeId;
}

export interface KeyboardSettings {
  enableShortcuts: boolean;
  openSettingsShortcut: string;
}

export interface LanguageServerSettings {
  enabled: boolean;
  preset: string;
  command: string;
  args: string;
}

export interface AppSettings {
  editor: EditorSettings;
  theme: ThemeSettings;
  keyboard: KeyboardSettings;
  showStatusBar: boolean;
  languageServer: LanguageServerSettings;
}

export const MONO_FONT_STACK =
  "'Geist Mono Variable', 'JetBrains Mono', Menlo, Monaco, 'Courier New', monospace";

export const defaultEditorSettings: EditorSettings = {
  showLineNumbers: true,
  wordWrap: false,
  fontSize: 14,
  fontFamily: MONO_FONT_STACK,
  fontWeight: 400,
  tabSize: 2,
  useSpaces: true,
  autoSave: true,
  autoSaveInterval: 2,
  autoCompleteBrackets: true,
  autoCompleteQuotes: true,
  autoIndent: true,
  enableSyntaxHighlighting: true,
  showMinimap: true,
};

export const defaultThemeSettings: ThemeSettings = {
  themeMode: 'dark',
  accentColor: 'blue',
  editorTheme: 'auto',
};

export const defaultKeyboardSettings: KeyboardSettings = {
  enableShortcuts: true,
  openSettingsShortcut: 'cmd+,',
};

export const defaultLanguageServerSettings: LanguageServerSettings = {
  enabled: false,
  preset: 'clangd',
  command: 'clangd',
  args: '',
};

export const defaultAppSettings: AppSettings = {
  editor: defaultEditorSettings,
  theme: defaultThemeSettings,
  keyboard: defaultKeyboardSettings,
  showStatusBar: true,
  languageServer: defaultLanguageServerSettings,
};
