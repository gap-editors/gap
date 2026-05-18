export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error' | 'reconnecting';

export interface ConnectionConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  password?: string;
  privateKeyPath?: string;
  privateKeyPassphrase?: string;
  defaultPath?: string;
  workspacePath?: string; // Last opened folder/workspace
  sshPort: number;
  connectionTimeout: number;
  useAgent: boolean;
  savePassword: boolean;
}

export interface ConnectionState {
  connectionId: string;
  status: ConnectionStatus;
  error?: string;
  connectedAt?: string;
  disconnectedAt?: string;
  currentPath?: string;
  workspacePath?: string; // Current workspace folder
  breadcrumbs: string[];
}

export const ConnectionStatusLabels: Record<ConnectionStatus, string> = {
  disconnected: '已断开',
  connecting: '连接中...',
  connected: '已连接',
  error: '连接错误',
  reconnecting: '重新连接中...',
};
