import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { FileTransfer, FileTransferDirection, FileTransferStatus } from '@/types/file';

interface TransferProgressEvent {
  transfer_id: string;
  transferred_bytes: number;
  total_bytes: number;
}

interface FileTransferStore {
  transfers: FileTransfer[];

  uploadFile: (localPath: string, remotePath: string) => Promise<void>;
  downloadFile: (remotePath: string, localPath: string) => Promise<void>;
  cancelTransfer: (id: string) => void;
  removeTransfer: (id: string) => void;
  clearCompleted: () => void;
}

export const useFileTransferStore = create<FileTransferStore>((set, get) => ({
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

    try {
      set((state) => ({
        transfers: state.transfers.map((t) =>
          t.id === id ? { ...t, status: 'inProgress' as FileTransferStatus } : t
        ),
      }));
      await invoke('upload_file', { localPath, remotePath, transferId: id });
      set((state) => ({
        transfers: state.transfers.map((t) =>
          t.id === id ? { ...t, status: 'completed' as FileTransferStatus, completedAt: new Date().toISOString() } : t
        ),
      }));
    } catch (e) {
      const msg = String(e);
      const isCancelled = msg.includes('cancelled') || msg.includes('取消');
      set((state) => ({
        transfers: state.transfers.map((t) =>
          t.id === id
            ? { ...t, status: isCancelled ? ('cancelled' as FileTransferStatus) : ('failed' as FileTransferStatus), error: msg }
            : t
        ),
      }));
    }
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

    try {
      set((state) => ({
        transfers: state.transfers.map((t) =>
          t.id === id ? { ...t, status: 'inProgress' as FileTransferStatus } : t
        ),
      }));
      await invoke('download_file', { remotePath, localPath, transferId: id });
      set((state) => ({
        transfers: state.transfers.map((t) =>
          t.id === id ? { ...t, status: 'completed' as FileTransferStatus, completedAt: new Date().toISOString() } : t
        ),
      }));
    } catch (e) {
      const msg = String(e);
      const isCancelled = msg.includes('cancelled') || msg.includes('取消');
      set((state) => ({
        transfers: state.transfers.map((t) =>
          t.id === id
            ? { ...t, status: isCancelled ? ('cancelled' as FileTransferStatus) : ('failed' as FileTransferStatus), error: msg }
            : t
        ),
      }));
    }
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
}
