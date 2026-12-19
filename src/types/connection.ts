export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error' | 'reconnecting';

/** SSH remote server (default) or a folder on this computer. */
export type ConnectionKind = 'ssh' | 'local';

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
  /** Missing on connections saved by older versions — treat as SSH. */
  kind?: ConnectionKind;
  localPath?: string;
}

/** True when the connection opens a folder on the local machine. */
export function isLocalConnection(config?: Pick<ConnectionConfig, 'kind'> | null): boolean {
  return config?.kind === 'local';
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
