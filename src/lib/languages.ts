/**
 * Language detection for remote files.
 *
 * Maps file names and extensions to Monaco language ids, with first-class
 * support for Node.js (JavaScript/TypeScript/JSON) and C/C++ projects
 * (including CMake and Makefile build files).
 */

const FILENAME_LANGUAGES: Record<string, string> = {
  dockerfile: 'dockerfile',
  containerfile: 'dockerfile',
  makefile: 'makefile',
  gnumakefile: 'makefile',
  'cmakelists.txt': 'cmake',
  'package.json': 'json',
  'tsconfig.json': 'json',
  'jsconfig.json': 'json',
  '.bashrc': 'shell',
  '.bash_profile': 'shell',
  '.zshrc': 'shell',
  '.zprofile': 'shell',
  '.profile': 'shell',
  '.env': 'ini',
  '.npmrc': 'ini',
  '.editorconfig': 'ini',
  '.gitconfig': 'ini',
};

const EXTENSION_LANGUAGES: Record<string, string> = {
  // Node.js / web
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  json: 'json',
  jsonc: 'json',
  webmanifest: 'json',
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'scss',
  sass: 'scss',
  less: 'less',
  vue: 'html',
  svelte: 'html',

  // C / C++
  c: 'c',
  h: 'cpp',
  cc: 'cpp',
  cpp: 'cpp',
  cxx: 'cpp',
  'c++': 'cpp',
  hpp: 'cpp',
  hh: 'cpp',
  hxx: 'cpp',
  'h++': 'cpp',
  inl: 'cpp',
  ipp: 'cpp',
  tpp: 'cpp',
  tcc: 'cpp',
  cu: 'cpp',
  cuh: 'cpp',
  m: 'objective-c',
  mm: 'objective-c',

  // Build systems
  cmake: 'cmake',
  mk: 'makefile',
  mak: 'makefile',
  make: 'makefile',

  // Other popular languages
  py: 'python',
  pyw: 'python',
  rb: 'ruby',
  go: 'go',
  rs: 'rust',
  java: 'java',
  kt: 'kotlin',
  kts: 'kotlin',
  scala: 'scala',
  cs: 'csharp',
  php: 'php',
  swift: 'swift',
  dart: 'dart',
  lua: 'lua',
  r: 'r',
  yaml: 'yaml',
  yml: 'yaml',
  xml: 'xml',
  xsd: 'xml',
  xsl: 'xml',
  svg: 'xml',
  plist: 'xml',
  md: 'markdown',
  markdown: 'markdown',
  mdx: 'mdx',
  sql: 'sql',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  fish: 'shell',
  ksh: 'shell',
  toml: 'ini',
  ini: 'ini',
  cfg: 'ini',
  conf: 'ini',
  properties: 'ini',
  env: 'ini',
  graphql: 'graphql',
  gql: 'graphql',
  proto: 'protobuf',
};

/** Detect the Monaco language id for a remote POSIX file path. */
export function detectLanguage(filePath: string): string {
  const fileName = filePath.split('/').pop()?.toLowerCase() ?? '';

  if (FILENAME_LANGUAGES[fileName]) return FILENAME_LANGUAGES[fileName];
  if (fileName.startsWith('dockerfile.')) return 'dockerfile';
  if (fileName.startsWith('makefile.')) return 'makefile';
  if (fileName.endsWith('.cmake') || fileName.endsWith('.cmake.in')) return 'cmake';

  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex <= 0) return 'plaintext';

  const ext = fileName.slice(dotIndex + 1);
  return EXTENSION_LANGUAGES[ext] ?? 'plaintext';
}

const LANGUAGE_LABELS: Record<string, string> = {
  plaintext: 'Plain Text',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  json: 'JSON',
  html: 'HTML',
  css: 'CSS',
  scss: 'SCSS',
  less: 'Less',
  python: 'Python',
  ruby: 'Ruby',
  go: 'Go',
  rust: 'Rust',
  java: 'Java',
  kotlin: 'Kotlin',
  scala: 'Scala',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  php: 'PHP',
  swift: 'Swift',
  'objective-c': 'Objective-C',
  yaml: 'YAML',
  xml: 'XML',
  markdown: 'Markdown',
  mdx: 'MDX',
  sql: 'SQL',
  shell: 'Shell',
  dockerfile: 'Dockerfile',
  makefile: 'Makefile',
  cmake: 'CMake',
  ini: 'INI / TOML',
  dart: 'Dart',
  lua: 'Lua',
  graphql: 'GraphQL',
  protobuf: 'Protocol Buffers',
};

/** Human-friendly label for a language id (falls back to the raw id). */
export function getLanguageLabel(languageId: string): string {
  return LANGUAGE_LABELS[languageId] ?? languageId;
}
