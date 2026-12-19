/**
 * Minimal Language Server Protocol client (JSON-RPC 2.0 over stdio transport).
 *
 * The transport is injected so the client can be driven by Tauri IPC in the
 * app or by an in-memory fake in tests. The feature is optional and disabled
 * by default; when enabled Gap bridges diagnostics, hover, completion and
 * go-to-definition into Monaco.
 */

export interface LspTransport {
  /** Send one raw JSON-RPC message (without Content-Length framing). */
  send: (message: string) => Promise<void>;
  onMessage: (handler: (message: string) => void) => () => void;
  onExit: (handler: () => void) => () => void;
}

export interface LspPosition {
  line: number;
  character: number;
}

export interface LspRange {
  start: LspPosition;
  end: LspPosition;
}

export interface LspDiagnostic {
  range: LspRange;
  severity?: number;
  code?: string | number;
  source?: string;
  message: string;
}

export interface LspPublishDiagnosticsParams {
  uri: string;
  diagnostics: LspDiagnostic[];
}

export interface LspCompletionItem {
  label: string;
  kind?: number;
  detail?: string;
  documentation?: unknown;
  insertText?: string;
  insertTextFormat?: number;
  sortText?: string;
  filterText?: string;
  textEdit?: {
    newText: string;
    range?: LspRange;
    insert?: LspRange;
    replace?: LspRange;
  };
}

export interface LspCompletionList {
  isIncomplete?: boolean;
  items: LspCompletionItem[];
}

export interface DefinitionTarget {
  uri: string;
  line: number;
  character: number;
}

const MAX_DEFINITION_TARGETS = 50;
const MAX_DIAGNOSTICS_PER_FILE = 2000;
const MAX_DIAGNOSTIC_MESSAGE_LENGTH = 4000;

function finiteNonNegativeInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.floor(value));
}

/** Normalized diagnostics store key (decoded local path for file:// URIs). */
export function diagnosticKey(uri: string): string {
  return uri.startsWith('file://') ? fileUriToPath(uri) : uri;
}

/** Validate/sanitize server-provided diagnostics so malformed data can never break the UI. */
export function normalizeDiagnostics(input: unknown): LspDiagnostic[] {
  if (!Array.isArray(input)) return [];
  const result: LspDiagnostic[] = [];
  for (const raw of input) {
    if (result.length >= MAX_DIAGNOSTICS_PER_FILE) break;
    if (!raw || typeof raw !== 'object') continue;
    const diagnostic = raw as Record<string, unknown>;
    const range = diagnostic.range as Record<string, unknown> | undefined;
    const start = range?.start as Record<string, unknown> | undefined;
    const end = range?.end as Record<string, unknown> | undefined;
    const startLine = finiteNonNegativeInt(start?.line);
    const startCharacter = finiteNonNegativeInt(start?.character);
    const rawEndLine = finiteNonNegativeInt(end?.line);
    const rawEndCharacter = finiteNonNegativeInt(end?.character);
    if (startLine === null || startCharacter === null || rawEndLine === null || rawEndCharacter === null) {
      continue;
    }
    let endLine = rawEndLine;
    let endCharacter = rawEndCharacter;
    if (endLine < startLine) {
      endLine = startLine;
      endCharacter = startCharacter;
    } else if (endLine === startLine && endCharacter < startCharacter) {
      endCharacter = startCharacter;
    }
    const rawMessage = typeof diagnostic.message === 'string' ? diagnostic.message : '';
    if (!rawMessage.trim()) continue;
    const message =
      rawMessage.length > MAX_DIAGNOSTIC_MESSAGE_LENGTH
        ? `${rawMessage.slice(0, MAX_DIAGNOSTIC_MESSAGE_LENGTH)}…`
        : rawMessage;
    const rawSeverity = finiteNonNegativeInt(diagnostic.severity);
    const severity =
      rawSeverity === 2 || rawSeverity === 3 || rawSeverity === 4 ? rawSeverity : 1;
    const code =
      typeof diagnostic.code === 'string' || typeof diagnostic.code === 'number'
        ? diagnostic.code
        : undefined;
    const source = typeof diagnostic.source === 'string' ? diagnostic.source : undefined;
    result.push({
      range: {
        start: { line: startLine, character: startCharacter },
        end: { line: endLine, character: endCharacter },
      },
      severity,
      code,
      source,
      message,
    });
  }
  return result;
}

export interface LspServerPreset {
  id: string;
  label: string;
  command: string;
  args: string;
  description: string;
}

export const LSP_SERVER_PRESETS: LspServerPreset[] = [
  {
    id: 'clangd',
    label: 'C / C++ — clangd',
    command: 'clangd',
    args: '',
    description: 'Requires clangd installed and available on PATH (e.g. Xcode CLT or LLVM).',
  },
  {
    id: 'typescript',
    label: 'TypeScript / JavaScript — typescript-language-server',
    command: 'typescript-language-server',
    args: '--stdio',
    description: 'Requires typescript-language-server and typescript installed.',
  },
  {
    id: 'pyright',
    label: 'Python — pyright',
    command: 'pyright-langserver',
    args: '--stdio',
    description: 'Requires pyright installed (npm install -g pyright).',
  },
  {
    id: 'rust',
    label: 'Rust — rust-analyzer',
    command: 'rust-analyzer',
    args: '',
    description: 'Requires rust-analyzer installed and available on PATH.',
  },
  {
    id: 'gopls',
    label: 'Go — gopls',
    command: 'gopls',
    args: '',
    description: 'Requires gopls installed (go install golang.org/x/tools/gopls@latest).',
  },
  {
    id: 'custom',
    label: 'Custom command',
    command: '',
    args: '',
    description: 'Any language server that speaks LSP over stdin/stdout.',
  },
];

/** Split an arguments string, respecting single/double quotes and backslash escapes. */
export function splitCommandArgs(input: string): string[] {
  const args: string[] = [];
  let current = '';
  let quote: string | null = null;
  let hasToken = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < input.length) {
        current += input[++i];
        continue;
      }
      if (ch === quote) {
        quote = null;
        continue;
      }
      current += ch;
      hasToken = true;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
    } else if (/\s/.test(ch)) {
      if (hasToken) {
        args.push(current);
        current = '';
        hasToken = false;
      }
    } else {
      current += ch;
      hasToken = true;
    }
  }
  if (hasToken) args.push(current);
  return args;
}

/** POSIX absolute path -> file:// URI with percent-encoded segments. */
export function pathToFileUri(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const absolute = normalized.startsWith('/') ? normalized : `/${normalized}`;
  const encoded = absolute
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `file://${encoded}`;
}

/** file:// URI -> local path (inverse of pathToFileUri). */
export function fileUriToPath(uri: string): string {
  let raw = uri;
  if (raw.startsWith('file://')) raw = raw.slice('file://'.length);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Map Gap language ids to LSP language identifiers, using the suffix for JSX/TSX. */
export function lspLanguageId(language: string, fileName?: string): string {
  const lower = (fileName ?? '').toLowerCase();
  if (language === 'typescript') {
    return lower.endsWith('x') ? 'typescriptreact' : 'typescript';
  }
  if (language === 'javascript') {
    return lower.endsWith('x') ? 'javascriptreact' : 'javascript';
  }
  const aliases: Record<string, string> = {
    shell: 'shellscript',
    'objective-c': 'objective-c',
    protobuf: 'proto',
    plaintext: 'plaintext',
  };
  return aliases[language] ?? language;
}

/** LSP severity (1 Error..4 Hint) -> Monaco MarkerSeverity (Error 8, Warning 4, Info 2, Hint 1). */
export function lspSeverityToMonaco(severity?: number): 1 | 2 | 4 | 8 {
  switch (severity) {
    case 1:
      return 8;
    case 2:
      return 4;
    case 3:
      return 2;
    default:
      return 1;
  }
}

/** LSP CompletionItemKind (1..25) -> Monaco CompletionItemKind (0..24). */
export function lspCompletionKindToMonaco(kind?: number): number {
  if (!kind) return 0;
  return Math.max(0, Math.min(24, kind - 1));
}

function docText(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.value === 'string') return record.value;
    if (Array.isArray(record)) {
      return record
        .map((part) => docText(part) ?? '')
        .filter(Boolean)
        .join('\n');
    }
  }
  return undefined;
}

/** Convert LSP hover contents (MarkupContent, MarkedString, string, array) to Markdown. */
export function formatHoverMarkdown(contents: unknown): string | null {
  if (!contents) return null;
  if (typeof contents === 'string') return contents;
  if (Array.isArray(contents)) {
    const parts = contents.map((part) => formatHoverMarkdown(part)).filter(Boolean);
    return parts.length > 0 ? parts.join('\n\n') : null;
  }
  if (typeof contents === 'object') {
    const record = contents as Record<string, unknown>;
    if (typeof record.language === 'string' && typeof record.value === 'string') {
      return `\`\`\`${record.language}\n${record.value}\n\`\`\``;
    }
    if (typeof record.value === 'string') return record.value;
  }
  return null;
}

export function normalizeCompletionItems(result: unknown): LspCompletionItem[] {
  if (!result) return [];
  if (Array.isArray(result)) return result as LspCompletionItem[];
  if (typeof result === 'object') {
    const list = result as LspCompletionList;
    if (Array.isArray(list.items)) return list.items;
  }
  return [];
}

/** Extract deduplicated local-file jump targets from Location | Location[] | LocationLink[]. */
export function extractDefinitionTargets(result: unknown): DefinitionTarget[] {
  const targets: DefinitionTarget[] = [];
  const seen = new Set<string>();
  const pushLocation = (value: unknown) => {
    if (targets.length >= MAX_DEFINITION_TARGETS) return;
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    let uri: string | undefined;
    let range: LspRange | undefined;
    if (typeof record.targetUri === 'string') {
      uri = record.targetUri;
      range = (record.targetSelectionRange ?? record.targetRange) as LspRange | undefined;
    } else if (typeof record.uri === 'string') {
      uri = record.uri;
      range = record.range as LspRange | undefined;
    }
    if (!uri || !uri.startsWith('file://') || !range?.start) return;
    const line = finiteNonNegativeInt(range.start.line);
    const character = finiteNonNegativeInt(range.start.character);
    if (line === null || character === null) return;
    const key = `${uri}:${line}:${character}`;
    if (seen.has(key)) return;
    seen.add(key);
    targets.push({ uri, line, character });
  };

  if (Array.isArray(result)) result.forEach(pushLocation);
  else pushLocation(result);
  return targets;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class LspClient {
  private transport: LspTransport | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingRequest>();
  private diagnosticsHandlers = new Set<(params: LspPublishDiagnosticsParams) => void>();
  private exitHandlers = new Set<() => void>();
  private unsubscribers: Array<() => void> = [];
  private versions = new Map<string, number>();
  private disposed = false;

  attach(transport: LspTransport): void {
    this.transport = transport;
    this.unsubscribers.push(transport.onMessage((message) => this.receive(message)));
    this.unsubscribers.push(transport.onExit(() => this.handleExit()));
  }

  /** Feed one raw JSON-RPC message from the server (transport callback / tests). */
  receive(raw: string): void {
    let message: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      message = parsed as Record<string, unknown>;
    } catch {
      return;
    }

    const id = message.id;
    const method = message.method;

    // Response to one of our requests
    if (typeof id === 'number' && typeof method !== 'string') {
      const pending = this.pending.get(id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(id);
      const error = message.error as { message?: string } | undefined;
      if (error) pending.reject(new Error(error.message ?? 'Language server error'));
      else pending.resolve(message.result);
      return;
    }

    // Server notification
    if (typeof method === 'string' && id === undefined) {
      if (method === 'textDocument/publishDiagnostics' && message.params) {
        const params = message.params as LspPublishDiagnosticsParams;
        for (const handler of this.diagnosticsHandlers) handler(params);
      }
      return;
    }

    // Server-to-client request: acknowledge common ones so the server never blocks.
    if (typeof method === 'string' && id !== undefined) {
      if (method === 'workspace/configuration') {
        void this.sendRaw({ jsonrpc: '2.0', id, result: [] });
      } else if (
        method === 'client/registerCapability' ||
        method === 'client/unregisterCapability' ||
        method === 'window/workDoneProgress/create'
      ) {
        void this.sendRaw({ jsonrpc: '2.0', id, result: null });
      } else {
        void this.sendRaw({
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not supported: ${method}` },
        });
      }
    }
  }

  async initialize(rootPath: string): Promise<void> {
    const rootUri = pathToFileUri(rootPath);
    await this.request(
      'initialize',
      {
        processId: null,
        clientInfo: { name: 'Gap', version: '0.1.0' },
        rootPath,
        rootUri,
        workspaceFolders: [
          { uri: rootUri, name: rootPath.split('/').filter(Boolean).pop() ?? 'workspace' },
        ],
        capabilities: {
          textDocument: {
            synchronization: {
              dynamicRegistration: false,
              willSave: false,
              willSaveWaitUntil: false,
              didSave: false,
            },
            publishDiagnostics: { relatedInformation: false, versionSupport: false },
            hover: { contentFormat: ['markdown', 'plaintext'] },
            definition: { linkSupport: true },
            completion: {
              completionItem: {
                snippetSupport: true,
                documentationFormat: ['markdown', 'plaintext'],
                insertReplaceSupport: true,
              },
              contextSupport: false,
            },
          },
          workspace: { workspaceFolders: true, configuration: false },
        },
      },
      20000
    );
    this.notify('initialized', {});
  }

  request<T = unknown>(method: string, params?: unknown, timeoutMs = 15000): Promise<T> {
    if (this.disposed || !this.transport) {
      return Promise.reject(new Error('Language server is not connected'));
    }
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Language server request timed out: ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });
      this.sendRaw({ jsonrpc: '2.0', id, method, params }).catch((error: unknown) => {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      });
    });
  }

  notify(method: string, params?: unknown): void {
    void this.sendRaw({ jsonrpc: '2.0', method, params }).catch(() => {});
  }

  private sendRaw(payload: Record<string, unknown>): Promise<void> {
    if (!this.transport || this.disposed) {
      return Promise.reject(new Error('Language server is not connected'));
    }
    return this.transport.send(JSON.stringify(payload));
  }

  onDiagnostics(handler: (params: LspPublishDiagnosticsParams) => void): () => void {
    this.diagnosticsHandlers.add(handler);
    return () => {
      this.diagnosticsHandlers.delete(handler);
    };
  }

  onExit(handler: () => void): () => void {
    this.exitHandlers.add(handler);
    return () => {
      this.exitHandlers.delete(handler);
    };
  }

  didOpen(uri: string, languageId: string, text: string): void {
    this.versions.set(uri, 1);
    this.notify('textDocument/didOpen', {
      textDocument: { uri, languageId, version: 1, text },
    });
  }

  didChange(uri: string, text: string): void {
    const version = (this.versions.get(uri) ?? 1) + 1;
    this.versions.set(uri, version);
    this.notify('textDocument/didChange', {
      textDocument: { uri, version },
      contentChanges: [{ text }],
    });
  }

  didClose(uri: string): void {
    this.versions.delete(uri);
    this.notify('textDocument/didClose', { textDocument: { uri } });
  }

  hover(uri: string, line: number, character: number): Promise<unknown> {
    return this.request('textDocument/hover', {
      textDocument: { uri },
      position: { line, character },
    }, 6000);
  }

  definition(uri: string, line: number, character: number): Promise<unknown> {
    return this.request('textDocument/definition', {
      textDocument: { uri },
      position: { line, character },
    }, 10000);
  }

  completion(uri: string, line: number, character: number): Promise<unknown> {
    return this.request('textDocument/completion', {
      textDocument: { uri },
      position: { line, character },
    }, 6000);
  }

  private handleExit(): void {
    if (this.disposed) return;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Language server exited'));
    }
    this.pending.clear();
    for (const handler of this.exitHandlers) handler();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers = [];
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Language server stopped'));
    }
    this.pending.clear();
    this.transport = null;
  }
}

export { docText as lspDocumentationText };
