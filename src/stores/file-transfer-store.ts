import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { FileTransfer, FileTransferStatus } from '@/types/file';
import { useFileExplorerStore } from './file-explorer-store';

interface TransferProgressEvent {
  transfer_id: string;
  transferred_bytes: number;
  total_bytes: number;
}

interface ScpProgressEvent {
  transfer_id: string;
  current_file: string;
  files_completed: number;
  total_files: number;
  bytes_transferred: number;
  total_bytes: number;
}

interface FileTransferStore {
  transfers: FileTransfer[];

  uploadFile: (localPath: string, remotePath: string) => Promise<void>;
  downloadFile: (remotePath: string, localPath: string) => Promise<void>;
  downloadViaScp: (remotePath: string, localPath: string, isDirectory: boolean) => Promise<void>;
  uploadViaSftp: (localPath: string, remotePath: string, isDirectory: boolean) => Promise<void>;
  cancelTransfer: (id: string) => void;
  removeTransfer: (id: string) => void;
  clearCompleted: () => void;
}

export const useFileTransferStore = create<FileTransferStore>((set) => ({
  transfers: [],

  uploadFile: async (localPath: string, remotePath: string) => {
    const id = crypto.randomUUID();
    const transfer: FileTransfer = {
      id,
      localPath,
      remotePath,
      direction: 'upload',
      status: 'pending',
      totalBytes: 0,
      transferredBytes: 0,
      startedAt: new Date().toISOString(),
    };
    set((state) => ({ transfers: [...state.transfers, transfer] }));

    set((state) => ({
      transfers: state.transfers.map((t) =>
        t.id === id ? { ...t, status: 'inProgress' as FileTransferStatus } : t
      ),
    }));

    invoke('upload_file', { localPath, remotePath, transferId: id })
      .then(() => {
        set((state) => ({
          transfers: state.transfers.map((t) =>
            t.id === id ? { ...t, status: 'completed' as FileTransferStatus, completedAt: new Date().toISOString() } : t
          ),
        }));
        useFileExplorerStore.getState().refresh();
      })
      .catch((e) => {
        const msg = String(e);
        const isCancelled = msg.includes('cancelled') || msg.includes('取消');
        set((state) => ({
          transfers: state.transfers.map((t) =>
            t.id === id
              ? { ...t, status: isCancelled ? ('cancelled' as FileTransferStatus) : ('failed' as FileTransferStatus), error: msg }
              : t
          ),
        }));
      });
  },

  downloadFile: async (remotePath: string, localPath: string) => {
    const id = crypto.randomUUID();
    const transfer: FileTransfer = {
      id,
      localPath,
      remotePath,
      direction: 'download',
      status: 'pending',
      totalBytes: 0,
      transferredBytes: 0,
      startedAt: new Date().toISOString(),
    };
    set((state) => ({ transfers: [...state.transfers, transfer] }));

    set((state) => ({
      transfers: state.transfers.map((t) =>
        t.id === id ? { ...t, status: 'inProgress' as FileTransferStatus } : t
      ),
    }));

    invoke('download_file', { remotePath, localPath, transferId: id })
      .then(() => {
        set((state) => ({
          transfers: state.transfers.map((t) =>
            t.id === id ? { ...t, status: 'completed' as FileTransferStatus, completedAt: new Date().toISOString() } : t
          ),
        }));
      })
      .catch((e) => {
        const msg = String(e);
        const isCancelled = msg.includes('cancelled') || msg.includes('取消');
        set((state) => ({
          transfers: state.transfers.map((t) =>
            t.id === id
              ? { ...t, status: isCancelled ? ('cancelled' as FileTransferStatus) : ('failed' as FileTransferStatus), error: msg }
              : t
          ),
        }));
      });
  },

  downloadViaScp: async (remotePath: string, localPath: string, isDirectory: boolean) => {
    const id = crypto.randomUUID();
    const transfer: FileTransfer = {
      id,
      localPath,
      remotePath,
      direction: 'download',
      status: 'pending',
      totalBytes: 0,
      transferredBytes: 0,
      startedAt: new Date().toISOString(),
    };
    set((state) => ({ transfers: [...state.transfers, transfer] }));

    set((state) => ({
      transfers: state.transfers.map((t) =>
        t.id === id ? { ...t, status: 'inProgress' as FileTransferStatus } : t
      ),
    }));

    invoke('download_via_scp', { remotePath, localPath, isDirectory, transferId: id })
      .then(() => {
        set((state) => ({
          transfers: state.transfers.map((t) =>
            t.id === id ? { ...t, status: 'completed' as FileTransferStatus, completedAt: new Date().toISOString() } : t
          ),
        }));
      })
      .catch((e) => {
        const msg = String(e);
        const isCancelled = msg.includes('cancelled') || msg.includes('取消');
        set((state) => ({
          transfers: state.transfers.map((t) =>
            t.id === id
              ? { ...t, status: isCancelled ? ('cancelled' as FileTransferStatus) : ('failed' as FileTransferStatus), error: msg }
              : t
          ),
        }));
      });
  },

  uploadViaSftp: async (localPath: string, remotePath: string, isDirectory: boolean) => {
    const id = crypto.randomUUID();
    const transfer: FileTransfer = {
      id,
      localPath,
      remotePath,
      direction: 'upload',
      status: 'pending',
      totalBytes: 0,
      transferredBytes: 0,
      startedAt: new Date().toISOString(),
    };
    set((state) => ({ transfers: [...state.transfers, transfer] }));

    set((state) => ({
      transfers: state.transfers.map((t) =>
        t.id === id ? { ...t, status: 'inProgress' as FileTransferStatus } : t
      ),
    }));

    invoke('upload_via_sftp', { localPath, remotePath, isDirectory, transferId: id })
      .then(() => {
        set((state) => ({
          transfers: state.transfers.map((t) =>
            t.id === id ? { ...t, status: 'completed' as FileTransferStatus, completedAt: new Date().toISOString() } : t
          ),
        }));
        useFileExplorerStore.getState().refresh();
      })
      .catch((e) => {
        const msg = String(e);
        const isCancelled = msg.includes('cancelled') || msg.includes('取消');
        set((state) => ({
          transfers: state.transfers.map((t) =>
            t.id === id
              ? { ...t, status: isCancelled ? ('cancelled' as FileTransferStatus) : ('failed' as FileTransferStatus), error: msg }
              : t
          ),
        }));
      });
  },

  cancelTransfer: (id: string) => {
    invoke('cancel_transfer', { transferId: id }).catch(() => {});
    set((state) => ({
      transfers: state.transfers.map((t) =>
        t.id === id ? { ...t, status: 'cancelled' as FileTransferStatus } : t
      ),
    }));
  },

  removeTransfer: (id: string) => {
    set((state) => ({ transfers: state.transfers.filter((t) => t.id !== id) }));
  },

  clearCompleted: () => {
    set((state) => ({
      transfers: state.transfers.filter(
        (t) => t.status !== 'completed' && t.status !== 'cancelled'
      ),
    }));
  },
}));

// Set up Tauri event listener for transfer progress
let listenerInitialized = false;
export async function initTransferListener() {
  if (listenerInitialized) return;
  listenerInitialized = true;

  await listen<TransferProgressEvent>('transfer-progress', (event) => {
    const { transfer_id, transferred_bytes, total_bytes } = event.payload;
    useFileTransferStore.setState((state) => ({
      transfers: state.transfers.map((t) =>
        t.id === transfer_id
          ? { ...t, transferredBytes: transferred_bytes, totalBytes: total_bytes }
          : t
      ),
    }));
  });

  await listen<ScpProgressEvent>('scp-progress', (event) => {
    const { transfer_id, bytes_transferred, total_bytes } = event.payload;
    useFileTransferStore.setState((state) => ({
      transfers: state.transfers.map((t) =>
        t.id === transfer_id
          ? {
              ...t,
              transferredBytes: bytes_transferred,
              totalBytes: total_bytes,
            }
          : t
      ),
    }));
  });
}
