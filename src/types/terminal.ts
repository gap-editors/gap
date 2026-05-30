export interface TerminalSession {
  id: string;
  name: string;
  shellId: string;
  isConnected: boolean;
  isLoading: boolean;
  error?: string;
  createdAt?: string;
}

export interface TerminalSettings {
  fontSize: number;
  fontFamily: string;
  termType: string;
  cols: number;
  rows: number;
  cursorBlink: boolean;
  cursorStyle: 'block' | 'underline' | 'bar';
  backgroundColor: string;
  foregroundColor: string;
  copyOnSelect: boolean;
}

export const defaultTerminalSettings: TerminalSettings = {
  fontSize: 14,
  fontFamily: 'JetBrainsMono, Menlo, Monaco, "Courier New", monospace',
  termType: 'xterm-256color',
  cols: 80,
  rows: 24,
  cursorBlink: true,
  cursorStyle: 'block',
  backgroundColor: '#1E1E1E',
  foregroundColor: '#D4D4D4',
  copyOnSelect: true,
};

export const terminalTheme = {
  background: '#181818',
  foreground: '#D4D4D4',
  black: '#000000',
  red: '#CD3131',
  green: '#0DBC79',
  yellow: '#E5E510',
  blue: '#2472C8',
  magenta: '#BC3FBC',
  cyan: '#11A8CD',
  white: '#E5E5E5',
  brightBlack: '#666666',
  brightRed: '#F14C4C',
  brightGreen: '#23D18B',
  brightYellow: '#F5F543',
  brightBlue: '#3B8EEA',
  brightMagenta: '#D670D6',
  brightCyan: '#29B8DB',
  brightWhite: '#E5E5E5',
};

// Light theme for terminal
export const terminalThemeLight = {
  background: '#FFFFFF',
  foreground: '#1E1E1E',
  black: '#000000',
  red: '#C50F1F',
  green: '#13A10E',
  yellow: '#C19C00',
  blue: '#0037DA',
  magenta: '#881798',
  cyan: '#3B96DD',
  white: '#1E1E1E',
  brightBlack: '#767676',
  brightRed: '#E74856',
  brightGreen: '#16C60C',
  brightYellow: '#F9F1A5',
  brightBlue: '#3B78FF',
  brightMagenta: '#B4009E',
  brightCyan: '#61D6D6',
  brightWhite: '#1E1E1E',
};

// Get terminal theme based on app theme mode
export function getTerminalTheme(theme: 'dark' | 'light') {
  return theme === 'dark' ? terminalTheme : terminalThemeLight;
}
