export type FileNodeType = 'file' | 'directory' | 'symlink' | 'unknown';
export type FileTransferDirection = 'upload' | 'download';
export type FileTransferStatus = 'pending' | 'inProgress' | 'completed' | 'failed' | 'cancelled';

// Matches Rust FileEntry with #[serde(rename_all = "camelCase")]
export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  isFile: boolean;
  isSymlink: boolean;
  size: number;
  modified?: number;
  permissions?: number;
  uid?: number;
  gid?: number;
}

export interface FileNode {
  name: string;
  path: string;
  isDir: boolean;
  isFile: boolean;
  isSymlink: boolean;
  type: FileNodeType;
  size: number;
  modified?: number;
  permissions?: number;
  uid?: number;
  gid?: number;
  isExpanded?: boolean;
  isLoading?: boolean;
  children?: FileNode[];
}

export interface FileTransfer {
  id: string;
  localPath: string;
  remotePath: string;
  direction: FileTransferDirection;
  status: FileTransferStatus;
  totalBytes: number;
  transferredBytes: number;
  startedAt?: string;
  completedAt?: string;
  error?: string;
}

export interface FileTypeInfo {
  mimeType: string;
  description: string;
  isText: boolean;
  isBinary: boolean;
  isExecutable: boolean;
  canOpen: boolean;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function getTransferSpeed(transferredBytes: number, startedAt?: string): string {
  if (!startedAt) return '0 B/s';
  const elapsed = (Date.now() - new Date(startedAt).getTime()) / 1000;
  if (elapsed <= 0) return '0 B/s';
  return `${formatBytes(Math.round(transferredBytes / elapsed))}/s`;
}
