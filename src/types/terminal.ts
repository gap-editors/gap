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
  background: '#1E1E1E',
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
