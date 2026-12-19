/**
 * Lightweight, dependency-free document outline extraction.
 *
 * Computes a nested symbol tree for the active editor tab without relying on
 * language servers, so C/C++, CMake, Makefile, Markdown, Node and the other
 * languages Gap supports all get a useful Outline panel that works offline.
 */

export type OutlineKind =
  | 'namespace'
  | 'class'
  | 'struct'
  | 'interface'
  | 'enum'
  | 'type'
  | 'function'
  | 'method'
  | 'variable'
  | 'constant'
  | 'macro'
  | 'heading'
  | 'option'
  | 'target';

export interface OutlineSymbol {
  id: string;
  name: string;
  detail?: string;
  kind: OutlineKind;
  /** 0-based line index. */
  line: number;
  /** 0-based column index. */
  column: number;
  children: OutlineSymbol[];
}

interface RawSymbol {
  name: string;
  detail?: string;
  kind: OutlineKind;
  line: number;
  column: number;
  depth: number;
}

interface MatchContext {
  depth: number;
  /** Kind of the innermost enclosing brace scope, or null at top level. */
  parentKind: string | null;
}

interface RuleResult {
  name: string;
  kind: OutlineKind;
  detail?: string;
}

// ============ Shared helpers ============

function buildTree(raws: RawSymbol[], prefix: string): OutlineSymbol[] {
  const roots: OutlineSymbol[] = [];
  const stack: { depth: number; node: OutlineSymbol }[] = [];
  let counter = 0;
  for (const raw of raws) {
    const node: OutlineSymbol = {
      id: `${prefix}${counter++}`,
      name: raw.name,
      detail: raw.detail,
      kind: raw.kind,
      line: raw.line,
      column: raw.column,
      children: [],
    };
    while (stack.length > 0 && stack[stack.length - 1].depth >= raw.depth) {
      stack.pop();
    }
    if (stack.length > 0) {
      stack[stack.length - 1].node.children.push(node);
    } else {
      roots.push(node);
    }
    stack.push({ depth: raw.depth, node });
  }
  return roots;
}

export function flattenOutline(symbols: OutlineSymbol[]): OutlineSymbol[] {
  const flat: OutlineSymbol[] = [];
  const walk = (nodes: OutlineSymbol[]) => {
    for (const node of nodes) {
      flat.push(node);
      if (node.children.length > 0) walk(node.children);
    }
  };
  walk(symbols);
  return flat;
}

export function countOutlineSymbols(symbols: OutlineSymbol[]): number {
  return flattenOutline(symbols).length;
}

/** Keep symbols matching `query` plus their ancestors and descendants. */
export function filterOutline(symbols: OutlineSymbol[], query: string): OutlineSymbol[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return symbols;
  const matches = (node: OutlineSymbol) =>
    node.name.toLowerCase().includes(needle) || (node.detail?.toLowerCase().includes(needle) ?? false);
  const visit = (nodes: OutlineSymbol[]): OutlineSymbol[] => {
    const out: OutlineSymbol[] = [];
    for (const node of nodes) {
      if (matches(node)) {
        out.push(node);
      } else if (node.children.length > 0) {
        const children = visit(node.children);
        if (children.length > 0) out.push({ ...node, children });
      }
    }
    return out;
  };
  return visit(symbols);
}

// ============ Comment / string stripping for brace languages ============

interface StripState {
  inBlockComment: boolean;
  quote: string | null;
}

function stripCodeLine(line: string, state: StripState): string {
  let out = '';
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    const next = line[i + 1];
    if (state.inBlockComment) {
      if (ch === '*' && next === '/') {
        state.inBlockComment = false;
        out += '  ';
        i += 2;
      } else {
        out += ' ';
        i++;
      }
      continue;
    }
    if (state.quote) {
      out += ' ';
      if (ch === '\\') {
        out += ' ';
        i += 2;
        continue;
      }
      if (ch === state.quote) state.quote = null;
      i++;
      continue;
    }
    if (ch === '/' && next === '/') {
      out += ' '.repeat(line.length - i);
      break;
    }
    if (ch === '/' && next === '*') {
      state.inBlockComment = true;
      out += '  ';
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      state.quote = ch;
      out += ' ';
      i++;
      continue;
    }
    out += ch;
    i++;
  }
  // Single/double quoted strings end at the line boundary (escaped newlines are rare).
  if (state.quote && state.quote !== '`') state.quote = null;
  return out;
}

type Matcher = (code: string, ctx: MatchContext) => RuleResult | null;

function scopeKindFor(kind: OutlineKind): string {
  switch (kind) {
    case 'namespace':
    case 'class':
    case 'struct':
    case 'interface':
    case 'enum':
      return kind;
    case 'function':
    case 'method':
      return 'function';
    default:
      return 'block';
  }
}

function isContainerKind(kind: OutlineKind): boolean {
  return (
    kind === 'namespace' ||
    kind === 'class' ||
    kind === 'struct' ||
    kind === 'interface' ||
    kind === 'enum'
  );
}

function extractBraceLanguage(lines: string[], matcher: Matcher): OutlineSymbol[] {
  const state: StripState = { inBlockComment: false, quote: null };
  const raws: RawSymbol[] = [];
  const scopeKinds: string[] = [];
  let depth = 0;
  let pendingScope: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const stripped = stripCodeLine(rawLine, state);
    const code = stripped.trim();
    const parentKind = depth > 0 ? scopeKinds[depth - 1] ?? 'block' : null;

    let result: RuleResult | null = null;
    if (code) {
      result = matcher(code, { depth, parentKind });
      if (result) {
        const column = Math.max(0, rawLine.length - rawLine.trimStart().length);
        raws.push({
          name: result.name,
          detail: result.detail,
          kind: result.kind,
          line: i,
          column,
          depth,
        });
      }
    }

    let opens = 0;
    let closes = 0;
    for (const ch of stripped) {
      if (ch === '{') opens++;
      else if (ch === '}') closes++;
    }

    if (opens > 0) {
      const symScope = result ? scopeKindFor(result.kind) : null;
      const firstKind = symScope ?? pendingScope ?? 'block';
      for (let k = 0; k < opens; k++) {
        scopeKinds[depth + k] = k === 0 ? firstKind : 'block';
      }
      pendingScope = null;
    } else if (result) {
      if (isContainerKind(result.kind) && !code.endsWith(';')) {
        pendingScope = scopeKindFor(result.kind);
      } else {
        pendingScope = null;
      }
    }

    depth = Math.max(0, depth + opens - closes);
    if (scopeKinds.length > depth) scopeKinds.length = depth;
  }

  return buildTree(raws, 's');
}

// ============ C / C++ ============

const C_DISALLOWED_NAMES = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'return', 'try', 'catch',
  'throw', 'new', 'delete', 'sizeof', 'alignof', 'decltype', 'static_assert', 'typeid',
  'noexcept', 'co_await', 'co_return', 'co_yield', 'typeof', 'defined', 'using', 'typedef',
  'namespace', 'class', 'struct', 'enum', 'union', 'goto', 'break', 'continue',
]);

const C_DISALLOWED_RETURN = new Set([
  'return', 'throw', 'new', 'delete', 'else', 'case', 'goto', 'using', 'typedef', 'namespace',
  'class', 'struct', 'enum', 'union', 'if', 'for', 'while', 'switch', 'do', 'try', 'catch',
  'sizeof', 'decltype', 'static_assert', 'co_await', 'co_return', 'co_yield', 'defined',
]);

const C_FUNCTION_RE =
  /^(?:template\s*<[^>]*>\s*)?(?:(?:inline|static|virtual|explicit|constexpr|consteval|friend|extern|mutable)\s+)*([A-Za-z_][A-Za-z0-9_:<>,\s\*&]*?)\s+((?:[A-Za-z_]\w*::)*~?[A-Za-z_]\w*)\s*\(((?:[^()]|\([^()]*\))*)\)\s*(?:(?:const|noexcept(?:\([^)]*\))?|override|final|volatile|mutable|->\s*[^;{=]+)\s*)*(?:=\s*(?:0|default|delete)\s*)?(?:\{|;|$)/;

const C_CTOR_RE =
  /^(?:(?:inline|static|virtual|explicit|constexpr|consteval|friend)\s+)*((?:[A-Za-z_][A-Za-z0-9_]*::)+~?[A-Za-z_][A-Za-z0-9_]*)\s*\(((?:[^()]|\([^()]*\))*)\)\s*(?:(?:const|noexcept(?:\([^)]*\))?|override|final|volatile|mutable|->\s*[^;{=]+)\s*)*(?:=\s*(?:0|default|delete)\s*)?(?:\{|;|$)/;

function matchCFamily(code: string, ctx: MatchContext): RuleResult | null {
  let m: RegExpExecArray | null;

  if ((m = /^#\s*define\s+([A-Za-z_]\w*)/.exec(code))) {
    return { name: m[1], kind: 'macro' };
  }

  if (
    (m = /^(?:inline\s+)?namespace\s+([A-Za-z_]\w*(?:::[A-Za-z_]\w*)*)/.exec(code)) &&
    !code.endsWith(';')
  ) {
    return { name: m[1], kind: 'namespace' };
  }

  const containerOk = code.includes('{') || !code.endsWith(';');
  if (containerOk) {
    if (
      (m = /^(?:typedef\s+)?(class|struct|union)\s+(?:[A-Z_][A-Z0-9_]*\s+)?([A-Za-z_]\w*(?:::[A-Za-z_]\w*)*)/.exec(code))
    ) {
      return {
        name: m[2],
        kind: m[1] === 'class' ? 'class' : 'struct',
        detail: m[1] === 'union' ? 'union' : undefined,
      };
    }
    if ((m = /^(?:typedef\s+)?enum\s+(?:class\s+|struct\s+)?([A-Za-z_]\w*)/.exec(code))) {
      return { name: m[1], kind: 'enum' };
    }
  }

  if ((m = /^using\s+([A-Za-z_]\w*)\s*=/.exec(code))) {
    return { name: m[1], kind: 'type' };
  }
  if (
    !/^typedef\s+(?:struct|enum|union|class)\b/.test(code) &&
    code.endsWith(';') &&
    (m = /^typedef\s+.+?\b([A-Za-z_]\w*)\s*;\s*$/.exec(code))
  ) {
    return { name: m[1], kind: 'type' };
  }

  // Function-like matches are only trusted in declaration contexts, never
  // inside function bodies (locals and calls would be false positives).
  if (ctx.parentKind === 'function' || ctx.parentKind === 'block') return null;

  const fn = C_FUNCTION_RE.exec(code);
  if (fn) {
    const ret = fn[1].trim();
    const name = fn[2];
    const params = fn[3].trim();
    const firstRet = ret.split(/\s+/)[0] ?? '';
    const baseName = (name.split('::').pop() ?? name).replace(/^~/, '');
    if (
      !C_DISALLOWED_NAMES.has(baseName) &&
      !C_DISALLOWED_RETURN.has(firstRet) &&
      /^[A-Za-z_][A-Za-z0-9_:<>,\s\*&]*$/.test(ret)
    ) {
      const inClass = ctx.parentKind === 'class' || ctx.parentKind === 'struct';
      return {
        name,
        kind: inClass ? 'method' : 'function',
        detail: params ? `(${params})` : undefined,
      };
    }
    return null;
  }

  const ctor = C_CTOR_RE.exec(code);
  if (ctor) {
    const name = ctor[1];
    const baseName = (name.split('::').pop() ?? name).replace(/^~/, '');
    if (!C_DISALLOWED_NAMES.has(baseName)) {
      return {
        name,
        kind: ctx.parentKind === 'class' || ctx.parentKind === 'struct' ? 'method' : 'function',
        detail: ctor[2].trim() ? `(${ctor[2].trim()})` : undefined,
      };
    }
  }

  return null;
}

// ============ JavaScript / TypeScript ============

const JS_CONTROL = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'return', 'try', 'catch',
  'finally', 'throw', 'new', 'delete', 'typeof', 'void', 'in', 'of', 'instanceof', 'with',
  'function', 'class', 'extends', 'super', 'import', 'export', 'yield', 'await', 'break',
  'continue', 'debugger',
]);

function matchJsFamily(code: string, ctx: MatchContext): RuleResult | null {
  let m: RegExpExecArray | null;

  if ((m = /^(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/.exec(code))) {
    return { name: m[1], kind: 'class' };
  }
  if ((m = /^(?:export\s+(?:default\s+)?)?(?:declare\s+)?interface\s+([A-Za-z_$][\w$]*)/.exec(code))) {
    return { name: m[1], kind: 'interface' };
  }
  if ((m = /^(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:const\s+)?enum\s+([A-Za-z_$][\w$]*)/.exec(code))) {
    return { name: m[1], kind: 'enum' };
  }
  if ((m = /^(?:export\s+(?:default\s+)?)?(?:declare\s+)?type\s+([A-Za-z_$][\w$]*)\s*(?:<[^=]*>)?\s*=/.exec(code))) {
    return { name: m[1], kind: 'type' };
  }
  if (
    (m = /^(?:export\s+)?(?:declare\s+)?(?:namespace|module)\s+([A-Za-z_$][\w$]*)/.exec(code)) &&
    !code.endsWith(';')
  ) {
    return { name: m[1], kind: 'namespace' };
  }
  if ((m = /^(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/.exec(code))) {
    return { name: m[1], kind: 'function' };
  }

  if (ctx.parentKind === 'function' || ctx.parentKind === 'block') return null;

  // const/let/var arrow functions & top-level variables
  if ((m = /^(?:export\s+)?(?:declare\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)/.exec(code))) {
    const name = m[1];
    if (code.includes('=>')) return { name, kind: 'function' };
    const topLevel = ctx.depth === 0 || ctx.parentKind === 'namespace';
    if (topLevel) {
      return { name, kind: /^(?:export\s+)?const\b/.test(code) ? 'constant' : 'variable' };
    }
    return null;
  }

  // Class / interface members
  if (ctx.parentKind === 'class' || ctx.parentKind === 'interface') {
    if (
      (m = /^(?:(?:public|private|protected|static|readonly|async|override|abstract|get|set|declare)\s+)*\*?\s*([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\(/.exec(code)) &&
      !JS_CONTROL.has(m[1])
    ) {
      return { name: m[1], kind: 'method' };
    }
    if (
      (m = /^(?:(?:public|private|protected|static|readonly|override|declare)\s+)*([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=>/.exec(code)) &&
      !JS_CONTROL.has(m[1])
    ) {
      return { name: m[1], kind: 'method' };
    }
  }

  return null;
}

// ============ Python ============

function extractPython(lines: string[]): OutlineSymbol[] {
  const roots: OutlineSymbol[] = [];
  const stack: { indent: number; node: OutlineSymbol }[] = [];
  let counter = 0;
  let inDocstring: string | null = null;
  let docstringCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (inDocstring) {
      docstringCount += trimmed.split(inDocstring).length - 1;
      if (docstringCount % 2 === 1) inDocstring = null;
      continue;
    }
    if (!trimmed || trimmed.startsWith('#')) continue;
    for (const q of ['"""', "'''"]) {
      const count = trimmed.split(q).length - 1;
      if (count % 2 === 1) {
        inDocstring = q;
        docstringCount = count;
        break;
      }
    }
    if (inDocstring) continue;

    const indent = raw.length - raw.trimStart().length;
    while (stack.length > 0 && indent <= stack[stack.length - 1].indent) stack.pop();

    let kind: OutlineKind | null = null;
    let name = '';
    let m: RegExpExecArray | null;
    if ((m = /^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/.exec(trimmed))) {
      name = m[1];
      kind = stack.length > 0 && stack[stack.length - 1].node.kind === 'class' ? 'method' : 'function';
    } else if ((m = /^class\s+([A-Za-z_]\w*)/.exec(trimmed))) {
      name = m[1];
      kind = 'class';
    }
    if (!kind) continue;

    const node: OutlineSymbol = {
      id: `p${counter++}`,
      name,
      kind,
      line: i,
      column: indent,
      children: [],
    };
    if (stack.length > 0) stack[stack.length - 1].node.children.push(node);
    else roots.push(node);
    stack.push({ indent, node });
  }
  return roots;
}

// ============ Markdown ============

function extractMarkdown(lines: string[]): OutlineSymbol[] {
  const roots: OutlineSymbol[] = [];
  const stack: { level: number; node: OutlineSymbol }[] = [];
  let inFence = false;
  let counter = 0;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (/^(```|~~~)/.test(trimmed)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(trimmed);
    if (!m) continue;
    const level = m[1].length;
    const name = m[2].replace(/[*_`]/g, '').trim();
    if (!name) continue;
    while (stack.length > 0 && stack[stack.length - 1].level >= level) stack.pop();
    const node: OutlineSymbol = {
      id: `m${counter++}`,
      name,
      kind: 'heading',
      detail: `H${level}`,
      line: i,
      column: 0,
      children: [],
    };
    if (stack.length > 0) stack[stack.length - 1].node.children.push(node);
    else roots.push(node);
    stack.push({ level, node });
  }
  return roots;
}

// ============ CMake ============

function extractCmake(lines: string[]): OutlineSymbol[] {
  const raws: RawSymbol[] = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('#')) continue;
    let m: RegExpExecArray | null;
    if ((m = /^(function|macro)\s*\(\s*([A-Za-z_]\w*)/i.exec(trimmed))) {
      raws.push({ name: m[2], kind: m[1].toLowerCase() === 'macro' ? 'macro' : 'function', detail: m[1].toLowerCase(), line: i, column: 0, depth: 0 });
    } else if ((m = /^option\s*\(\s*([A-Za-z0-9_]+)/i.exec(trimmed))) {
      raws.push({ name: m[1], kind: 'option', line: i, column: 0, depth: 0 });
    } else if ((m = /^project\s*\(\s*([A-Za-z0-9_.-]+)/i.exec(trimmed))) {
      raws.push({ name: m[1], kind: 'namespace', detail: 'project', line: i, column: 0, depth: 0 });
    } else if ((m = /^add_(library|executable)\s*\(\s*([A-Za-z0-9_.-]+)/i.exec(trimmed))) {
      raws.push({ name: m[2], kind: 'target', detail: m[1].toLowerCase(), line: i, column: 0, depth: 0 });
    }
  }
  return buildTree(raws, 'c');
}

// ============ Makefile ============

function extractMakefile(lines: string[]): OutlineSymbol[] {
  const raws: RawSymbol[] = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.startsWith('\t')) continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    let m: RegExpExecArray | null;
    if ((m = /^([A-Za-z_][A-Za-z0-9_.-]*)\s*[:?+]?=/.exec(trimmed))) {
      raws.push({ name: m[1], kind: /^[A-Z_][A-Z0-9_]*$/.test(m[1]) ? 'constant' : 'variable', line: i, column: 0, depth: 0 });
    } else if ((m = /^([A-Za-z0-9_][A-Za-z0-9_./-]*)\s*:(?!=)/.exec(trimmed)) && !m[1].startsWith('.')) {
      raws.push({ name: m[1], kind: 'target', line: i, column: 0, depth: 0 });
    }
  }
  return buildTree(raws, 'k');
}

// ============ Shell ============

function extractShell(lines: string[]): OutlineSymbol[] {
  const raws: RawSymbol[] = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.startsWith('\t')) continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    let m: RegExpExecArray | null;
    if ((m = /^(?:function\s+)?([A-Za-z_][\w-]*)\s*\(\s*\)\s*\{?/.exec(trimmed))) {
      raws.push({ name: m[1], kind: 'function', line: i, column: 0, depth: 0 });
    } else if ((m = /^function\s+([A-Za-z_][\w-]*)/.exec(trimmed))) {
      raws.push({ name: m[1], kind: 'function', line: i, column: 0, depth: 0 });
    } else if ((m = /^([A-Z_][A-Z0-9_]{1,})=/.exec(trimmed))) {
      raws.push({ name: m[1], kind: 'constant', line: i, column: 0, depth: 0 });
    }
  }
  return buildTree(raws, 'h');
}

// ============ Rust ============

const RUST_FN_RE =
  /^(?:pub(?:\s*\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?(?:const\s+)?(?:extern\s+"[^"]*"\s+)?fn\s+([A-Za-z_]\w*)/;
const RUST_STRUCT_RE = /^(?:pub(?:\s*\([^)]*\))?\s+)?struct\s+([A-Za-z_]\w*)/;
const RUST_ENUM_RE = /^(?:pub(?:\s*\([^)]*\))?\s+)?enum\s+([A-Za-z_]\w*)/;
const RUST_TRAIT_RE = /^(?:pub(?:\s*\([^)]*\))?\s+)?trait\s+([A-Za-z_]\w*)/;
const RUST_MOD_RE = /^(?:pub(?:\s*\([^)]*\))?\s+)?mod\s+([A-Za-z_]\w*)/;
const RUST_TYPE_RE = /^(?:pub(?:\s*\([^)]*\))?\s+)?type\s+([A-Za-z_]\w*)/;
const RUST_CONST_RE =
  /^(?:pub(?:\s*\([^)]*\))?\s+)?(?:const|static)\s+(?:mut\s+)?([A-Za-z_]\w*)/;

function matchRust(code: string, ctx: MatchContext): RuleResult | null {
  let m: RegExpExecArray | null;

  if ((m = RUST_FN_RE.exec(code))) {
    if (ctx.parentKind === 'function' || ctx.parentKind === 'block') return null;
    return { name: m[1], kind: 'function' };
  }
  if ((m = /^impl(?:\s*<[^>]*>)?\s+(?:([A-Za-z_][\w:]*)(?:<[^>]*>)?\s+for\s+)?([A-Za-z_][\w:]*)/.exec(code))) {
    return { name: m[2], kind: 'namespace', detail: m[1] ? `impl ${m[1]} for ${m[2]}` : `impl ${m[2]}` };
  }
  if ((m = RUST_STRUCT_RE.exec(code))) return { name: m[1], kind: 'struct' };
  if ((m = RUST_ENUM_RE.exec(code))) return { name: m[1], kind: 'enum' };
  if ((m = RUST_TRAIT_RE.exec(code))) return { name: m[1], kind: 'interface' };
  if ((m = RUST_MOD_RE.exec(code)) && !code.endsWith(';')) return { name: m[1], kind: 'namespace' };
  if ((m = RUST_TYPE_RE.exec(code))) return { name: m[1], kind: 'type' };
  if ((m = RUST_CONST_RE.exec(code))) {
    if (ctx.parentKind === 'function' || ctx.parentKind === 'block') return null;
    return { name: m[1], kind: 'constant' };
  }
  return null;
}

// ============ Go ============

function matchGo(code: string, ctx: MatchContext): RuleResult | null {
  let m: RegExpExecArray | null;
  if ((m = /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*[\[(]/.exec(code))) {
    if (ctx.parentKind === 'function' || ctx.parentKind === 'block') return null;
    return { name: m[1], kind: /^func\s*\(/.test(code) ? 'method' : 'function' };
  }
  if ((m = /^type\s+([A-Za-z_]\w*)\s+(struct|interface)\b/.exec(code))) {
    return { name: m[1], kind: m[2] === 'struct' ? 'struct' : 'interface' };
  }
  if ((m = /^type\s+([A-Za-z_]\w*)\b/.exec(code))) {
    return { name: m[1], kind: 'type' };
  }
  return null;
}

// ============ Java / Kotlin / Scala / C# ============

const JAVA_METHOD_KEYWORDS = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'return', 'try', 'catch',
  'finally', 'throw', 'new', 'synchronized', 'assert', 'break', 'continue', 'yield', 'when',
]);

function matchJavaLike(code: string, ctx: MatchContext): RuleResult | null {
  let m: RegExpExecArray | null;

  if (
    (m = /^(?:(?:public|private|protected|internal|static|final|abstract|sealed|non-sealed|open|data|value|inline|annotation|partial|export|strictfp)\s+)*(class|interface|enum|record|object)\s+([A-Za-z_]\w*)/.exec(code))
  ) {
    const kind: OutlineKind =
      m[1] === 'interface' ? 'interface' : m[1] === 'enum' ? 'enum' : m[1] === 'record' ? 'type' : 'class';
    return { name: m[2], kind };
  }

  if (
    (m = /^(?:(?:public|private|protected|internal|override|open|suspend|inline|operator|infix|tailrec|external|actual|expect|abstract|final)\s+)*fun\s+(?:<[^>]*>\s*)?(?:[A-Za-z_][\w.<>?,\s]*\.)?([A-Za-z_]\w*)\s*\(/.exec(code))
  ) {
    if (ctx.parentKind === 'function' || ctx.parentKind === 'block') return null;
    return { name: m[1], kind: ctx.parentKind === 'class' || ctx.parentKind === 'interface' ? 'method' : 'function' };
  }

  if (ctx.parentKind === 'class' || ctx.parentKind === 'interface' || ctx.parentKind === 'enum') {
    if (
      (m = /^(?:(?:public|private|protected|internal|static|final|abstract|synchronized|native|default|strictfp|sealed|override|open|virtual|async|extern|unsafe|new|partial|readonly|suspend|inline)\s+)*(?:<[^>]+>\s*)?(?:[A-Za-z_][\w:<>\[\],.?*\s]*\s+)?([A-Za-z_]\w*)\s*\([^;{}]*\)\s*(?:(?:throws\s+[\w.,\s]+)|(?::\s*[^={;]+))?\s*(?:\{|;)/.exec(code)) &&
      !JAVA_METHOD_KEYWORDS.has(m[1])
    ) {
      return { name: m[1], kind: 'method' };
    }
  }
  return null;
}

// ============ Generic fallback (PHP, Swift, Dart, ...) ============

function matchGeneric(code: string, ctx: MatchContext): RuleResult | null {
  let m: RegExpExecArray | null;
  if (
    (m = /^(?:(?:public|private|protected|internal|static|final|abstract|sealed|open|data|partial|export|fileprivate|package)\s+)*(class|struct|interface|trait|enum|protocol|object|extension)\s+([A-Za-z_]\w*)/.exec(code))
  ) {
    const kw = m[1];
    const kind: OutlineKind =
      kw === 'interface' || kw === 'trait' || kw === 'protocol'
        ? 'interface'
        : kw === 'enum'
          ? 'enum'
          : kw === 'struct'
            ? 'struct'
            : 'class';
    return { name: m[2], kind };
  }
  if (
    (m = /^(?:(?:pub|public|private|protected|internal|static|final|abstract|override|open|export|async|fileprivate|external)\s+)*(?:function|func|fun|fn)\s+&?\s*([A-Za-z_]\w*)\s*\(/.exec(code))
  ) {
    if (ctx.parentKind === 'function' || ctx.parentKind === 'block') return null;
    const inType = ctx.parentKind === 'class' || ctx.parentKind === 'struct' || ctx.parentKind === 'interface';
    return { name: m[1], kind: inType ? 'method' : 'function' };
  }
  return null;
}

// ============ Public entry point ============

export function extractOutline(content: string, language: string): OutlineSymbol[] {
  if (!content) return [];
  const lines = content.split(/\r?\n/);
  if (lines.length > 40000) return [];

  switch ((language || '').toLowerCase()) {
    case 'c':
    case 'cpp':
    case 'objective-c':
      return extractBraceLanguage(lines, matchCFamily);
    case 'javascript':
    case 'typescript':
      return extractBraceLanguage(lines, matchJsFamily);
    case 'python':
      return extractPython(lines);
    case 'rust':
      return extractBraceLanguage(lines, matchRust);
    case 'go':
      return extractBraceLanguage(lines, matchGo);
    case 'java':
    case 'kotlin':
    case 'scala':
    case 'csharp':
      return extractBraceLanguage(lines, matchJavaLike);
    case 'markdown':
    case 'mdx':
      return extractMarkdown(lines);
    case 'cmake':
      return extractCmake(lines);
    case 'makefile':
      return extractMakefile(lines);
    case 'shell':
      return extractShell(lines);
    case 'php':
    case 'swift':
    case 'dart':
    case 'lua':
      return extractBraceLanguage(lines, matchGeneric);
    default:
      return [];
  }
}
