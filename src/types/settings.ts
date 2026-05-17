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
}

export interface ThemeSettings {
  themeMode: 'dark' | 'light' | 'system';
  accentColor: string;
  useSystemTheme: boolean;
}

export interface KeyboardSettings {
  enableShortcuts: boolean;
  openSettingsShortcut: string;
}

export interface AppSettings {
  editor: EditorSettings;
  theme: ThemeSettings;
  keyboard: KeyboardSettings;
  showStatusBar: boolean;
}

export const defaultEditorSettings: EditorSettings = {
  showLineNumbers: true,
  wordWrap: false,
  fontSize: 14,
  fontFamily: 'JetBrainsMono, Menlo, Monaco, "Courier New", monospace',
  fontWeight: 400,
  tabSize: 2,
  useSpaces: true,
  autoSave: true,
  autoSaveInterval: 30,
  autoCompleteBrackets: true,
  autoCompleteQuotes: true,
  autoIndent: true,
  enableSyntaxHighlighting: true,
};

export const defaultThemeSettings: ThemeSettings = {
  themeMode: 'dark',
  accentColor: 'blue',
  useSystemTheme: false,
};

export const defaultKeyboardSettings: KeyboardSettings = {
  enableShortcuts: true,
  openSettingsShortcut: 'cmd+,',
};

export const defaultAppSettings: AppSettings = {
  editor: defaultEditorSettings,
  theme: defaultThemeSettings,
  keyboard: defaultKeyboardSettings,
  showStatusBar: true,
};
