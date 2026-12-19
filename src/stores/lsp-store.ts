import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  LspClient,
  diagnosticKey,
  normalizeDiagnostics,
  splitCommandArgs,
  type LspDiagnostic,
  type LspTransport,
} from '@/lib/lsp-client';
import { errorMessage } from '@/lib/utils';

export type LspStatus = 'off' | 'starting' | 'ready' | 'error' | 'unsupported';

interface LspState {
  status: LspStatus;
  error: string | null;
  serverLabel: string;
  /** Latest LSP diagnostics per file, keyed by decoded local path (or raw URI). */
  diagnostics: Record<string, LspDiagnostic[]>;
}

/** Stable empty array so selectors do not create a new reference on every render. */
export const EMPTY_LSP_DIAGNOSTICS: LspDiagnostic[] = [];

export interface LspWorkspaceConfig {
  enabled: boolean;
  command: string;
  args: string;
  /** Local folder root, or null when no local folder is connected. */
  localPath: string | null;
}

export const useLspStore = create<LspState>(() => ({
  status: 'off',
  error: null,
  serverLabel: '',
  diagnostics: {},
}));

function clearDiagnostics(): void {
  if (Object.keys(useLspStore.getState().diagnostics).length > 0) {
    useLspStore.setState({ diagnostics: {} });
  }
}

let activeClient: LspClient | null = null;
let activeId: string | null = null;
let activeSignature: string | null = null;
let lastConfig: LspWorkspaceConfig | null = null;
let sequence = 0;

/** The active LSP client when a server is connected and initialized. */
export function getLspClient(): LspClient | null {
  return useLspStore.getState().status === 'ready' ? activeClient : null;
}

function stopBackend(id: string | null): void {
  if (!id) return;
  void invoke('lsp_stop', { id }).catch(() => {});
}

function disposeActive(): void {
  const client = activeClient;
  const id = activeId;
  activeClient = null;
  activeId = null;
  client?.dispose();
  stopBackend(id);
  clearDiagnostics();
}

function createTransport(id: string): { transport: LspTransport; ready: Promise<void> } {
  const readyPromises: Array<Promise<unknown>> = [];

  const transport: LspTransport = {
    send: (message) => invoke<void>('lsp_send', { id, message }),
    onMessage: (handler) => {
      let disposed = false;
      let unlisten: (() => void) | null = null;
      const promise = listen<{ id: string; message: string }>('lsp-message', (event) => {
        if (event.payload.id === id) handler(event.payload.message);
      })
        .then((fn) => {
          if (disposed) fn();
          else unlisten = fn;
        })
        .catch(() => {});
      readyPromises.push(promise);
      return () => {
        disposed = true;
        unlisten?.();
        unlisten = null;
      };
    },
    onExit: (handler) => {
      let disposed = false;
      let unlisten: (() => void) | null = null;
      const promise = listen<{ id: string }>('lsp-exit', (event) => {
        if (event.payload.id === id) handler();
      })
        .then((fn) => {
          if (disposed) fn();
          else unlisten = fn;
        })
        .catch(() => {});
      readyPromises.push(promise);
      return () => {
        disposed = true;
        unlisten?.();
        unlisten = null;
      };
    },
  };

  return {
    transport,
    ready: Promise.all(readyPromises).then(
      () => undefined,
      () => undefined
    ),
  };
}

/**
 * Reconcile the running language server with the desired configuration.
 * Only one server is kept alive; restarts happen when command/args/folder
 * change. Errors are surfaced through the store (and status bar badge).
 */
export async function syncLsp(config: LspWorkspaceConfig, force = false): Promise<void> {
  lastConfig = config;

  if (!config.enabled) {
    if (activeSignature !== 'off' || useLspStore.getState().status !== 'off') {
      sequence++;
      disposeActive();
      activeSignature = 'off';
      useLspStore.setState({ status: 'off', error: null, serverLabel: '', diagnostics: {} });
    } else {
      clearDiagnostics();
    }
    return;
  }

  const localPath = config.localPath?.trim() ?? '';
  const command = config.command.trim();
  const args = config.args.trim();
  const signature = `${localPath}|${command}|${args}`;
  if (!force && signature === activeSignature) return;

  const seq = ++sequence;
  disposeActive();

  if (!localPath) {
    activeSignature = `unsupported|${command}|${args}`;
    useLspStore.setState({
      status: 'unsupported',
      error: 'Open a local folder to use the Language Server.',
      serverLabel: '',
      diagnostics: {},
    });
    return;
  }

  if (!command) {
    activeSignature = signature;
    useLspStore.setState({
      status: 'error',
      error: 'Language server command is empty.',
      serverLabel: '',
      diagnostics: {},
    });
    return;
  }

  activeSignature = signature;
  const serverLabel = `${command}${args ? ` ${args}` : ''}`;
  const id = crypto.randomUUID();
  const client = new LspClient();
  const { transport, ready } = createTransport(id);
  let initialized = false;

  client.attach(transport);
  client.onDiagnostics((params) => {
    if (seq !== sequence || activeClient !== client) return;
    const key = diagnosticKey(params.uri);
    const diagnostics = normalizeDiagnostics(params.diagnostics);
    useLspStore.setState((state) => {
      const next = { ...state.diagnostics };
      if (diagnostics.length === 0) delete next[key];
      else next[key] = diagnostics;
      return { diagnostics: next };
    });
  });
  activeClient = client;
  activeId = id;
  useLspStore.setState({ status: 'starting', error: null, serverLabel, diagnostics: {} });

  try {
    // Make sure listeners are attached before the server can emit anything.
    await ready;
    if (seq !== sequence) {
      client.dispose();
      return;
    }

    await invoke<void>('lsp_start', {
      id,
      command,
      args: splitCommandArgs(args),
      cwd: localPath,
    });
    if (seq !== sequence) {
      client.dispose();
      stopBackend(id);
      return;
    }

    await client.initialize(localPath);
    if (seq !== sequence) {
      client.dispose();
      stopBackend(id);
      return;
    }

    initialized = true;
    client.onExit(() => {
      if (!initialized || seq !== sequence || activeClient !== client) return;
      client.dispose();
      activeClient = null;
      activeId = null;
      activeSignature = null;
      useLspStore.setState({
        status: 'error',
        error: 'Language server stopped unexpectedly.',
        serverLabel,
        diagnostics: {},
      });
    });
    useLspStore.setState({ status: 'ready', error: null, serverLabel });
  } catch (e) {
    if (seq !== sequence) return;
    client.dispose();
    if (activeClient === client) {
      activeClient = null;
      activeId = null;
    }
    stopBackend(id);
    useLspStore.setState({
      status: 'error',
      error: errorMessage(e),
      serverLabel,
      diagnostics: {},
    });
  }
}

/** Manual retry from the status bar / settings panel. */
export function retryLsp(): void {
  if (!lastConfig) return;
  activeSignature = null;
  void syncLsp(lastConfig, true);
}

export function stopLsp(): void {
  sequence++;
  disposeActive();
  activeSignature = null;
  useLspStore.setState({ status: 'off', error: null, serverLabel: '', diagnostics: {} });
}
