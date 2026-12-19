import { resolveEditorThemeId } from '@/lib/editor-themes';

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
  fontFamily: "'Geist Mono Variable', 'JetBrains Mono', Menlo, Monaco, 'Courier New', monospace",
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

// Atom One Dark palette for the terminal
const atomOneDarkTerminal = {
  background: '#282c34',
  foreground: '#abb2bf',
  black: '#1e2127',
  red: '#e06c75',
  green: '#98c379',
  yellow: '#d19a66',
  blue: '#61afef',
  magenta: '#c678dd',
  cyan: '#56b6c2',
  white: '#abb2bf',
  brightBlack: '#5c6370',
  brightRed: '#e06c75',
  brightGreen: '#98c379',
  brightYellow: '#e5c07b',
  brightBlue: '#61afef',
  brightMagenta: '#c678dd',
  brightCyan: '#56b6c2',
  brightWhite: '#ffffff',
};

// Atom One Light palette for the terminal
const atomOneLightTerminal = {
  background: '#fafafa',
  foreground: '#383a42',
  black: '#383a42',
  red: '#e45649',
  green: '#50a14f',
  yellow: '#c18401',
  blue: '#4078f2',
  magenta: '#a626a4',
  cyan: '#0184bc',
  white: '#a0a1a7',
  brightBlack: '#a0a1a7',
  brightRed: '#e45649',
  brightGreen: '#50a14f',
  brightYellow: '#986801',
  brightBlue: '#4078f2',
  brightMagenta: '#a626a4',
  brightCyan: '#0184bc',
  brightWhite: '#383a42',
};

// Dracula palette for the terminal
const draculaTerminal = {
  background: '#282a36',
  foreground: '#f8f8f2',
  black: '#21222c',
  red: '#ff5555',
  green: '#50fa7b',
  yellow: '#f1fa8c',
  blue: '#bd93f9',
  magenta: '#ff79c6',
  cyan: '#8be9fd',
  white: '#f8f8f2',
  brightBlack: '#6272a4',
  brightRed: '#ff6e6e',
  brightGreen: '#69ff94',
  brightYellow: '#ffffa5',
  brightBlue: '#d6acff',
  brightMagenta: '#ff92df',
  brightCyan: '#a4ffff',
  brightWhite: '#ffffff',
};

/**
 * Get terminal theme for the active app theme, following the selected code
 * theme when one is chosen explicitly (Atom One Dark/Light, Dracula).
 */
export function getTerminalTheme(theme: 'dark' | 'light', codeTheme?: string) {
  const resolved = resolveEditorThemeId(codeTheme, theme);
  switch (resolved) {
    case 'atom-one-dark':
      return atomOneDarkTerminal;
    case 'atom-one-light':
      return atomOneLightTerminal;
    case 'dracula':
      return draculaTerminal;
    default:
      return theme === 'dark' ? terminalTheme : terminalThemeLight;
  }
}
