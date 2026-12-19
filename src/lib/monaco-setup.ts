import { loader } from '@monaco-editor/react';
import type * as Monaco from 'monaco-editor';

import { EDITOR_THEME_DEFINITIONS } from '@/lib/editor-themes';

/**
 * Monaco is hosted locally from `public/monaco/vs` (copied from the
 * `monaco-editor` package by `scripts/sync-monaco.mjs`) instead of being
 * fetched from a CDN or re-bundled by Vite. That keeps builds fast and lets
 * the editor work offline within the Tauri CSP.
 */
const MONACO_VS_URL = new URL('monaco/vs', document.baseURI).href.replace(/\/$/, '');

function workerScript(name: string): string {
  return new URL(`monaco/vs/assets/${name}`, document.baseURI).href;
}

/**
 * Classic, self-contained worker bundles shipped with monaco-editor's min build.
 *
 * Monaco's AMD entry replaces `MonacoEnvironment` with a default that spawns
 * workers from `blob:` URLs (blocked by the Tauri CSP), so this is installed
 * both eagerly and again from `beforeMount` once editor.main has loaded.
 */
function installMonacoEnvironment(): void {
  (self as typeof self & {
    MonacoEnvironment?: { getWorker(workerId: string, label: string): Worker };
  }).MonacoEnvironment = {
    getWorker(_workerId: string, label: string) {
      let file: string;
      switch (label) {
        case 'json':
          file = 'json.worker.js';
          break;
        case 'css':
        case 'scss':
        case 'less':
          file = 'css.worker.js';
          break;
        case 'html':
        case 'handlebars':
        case 'razor':
          file = 'html.worker.js';
          break;
        case 'typescript':
        case 'javascript':
          file = 'ts.worker.js';
          break;
        default:
          file = 'editor.worker.js';
      }
      return new Worker(workerScript(file), { name: label });
    },
  };
}

installMonacoEnvironment();

// Monaco's Delayer rejects with a CancellationError ("Canceled") when an editor
// is disposed while a delayed task (e.g. occurrence highlighting) is pending.
// Those rejections are intentional cancellation signals, not application errors.
if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason as { name?: unknown; message?: unknown } | null | undefined;
    if (reason && (reason.name === 'Canceled' || reason.message === 'Canceled')) {
      event.preventDefault();
    }
  });
}

// Load the AMD distribution from our own origin rather than jsDelivr.
loader.config({ paths: { vs: MONACO_VS_URL } });

let isConfigured = false;

/** Register themes, language services and snippets once per process. */
export function configureMonaco(instance: typeof Monaco): void {
  if (isConfigured) return;
  isConfigured = true;

  // Runs from beforeMount, after editor.main has overwritten MonacoEnvironment.
  installMonacoEnvironment();

  for (const [name, definition] of Object.entries(EDITOR_THEME_DEFINITIONS)) {
    instance.editor.defineTheme(name, {
      base: definition.base,
      inherit: definition.inherit,
      rules: definition.rules,
      colors: definition.colors,
    });
  }

  configureDiagnostics(instance);
  registerBuildLanguages(instance);
  registerSnippets(instance);
}

/**
 * Gap is a lightweight remote editor, not a full language server. Built-in
 * language services are kept for tokenization and snippets, but validation is
 * switched off so standalone files never show noisy error squiggles.
 */
function configureDiagnostics(instance: typeof Monaco): void {
  // Monaco 0.55 exposes language services on the top-level namespaces.
  const ts = instance.typescript;
  if (ts) {
    const diagnostics = {
      noSemanticValidation: true,
      noSyntaxValidation: true,
      noSuggestionDiagnostics: true,
      onlyVisible: true,
    };
    ts.typescriptDefaults.setDiagnosticsOptions(diagnostics);
    ts.javascriptDefaults.setDiagnosticsOptions(diagnostics);

    const compilerOptions: Monaco.typescript.CompilerOptions = {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.NodeJs,
      jsx: ts.JsxEmit.React,
      allowJs: true,
      allowNonTsExtensions: true,
      allowSyntheticDefaultImports: true,
      esModuleInterop: true,
      skipLibCheck: true,
      noLib: true,
    };
    ts.typescriptDefaults.setCompilerOptions(compilerOptions);
    ts.javascriptDefaults.setCompilerOptions(compilerOptions);
    ts.typescriptDefaults.setEagerModelSync(true);
    ts.javascriptDefaults.setEagerModelSync(true);
  }

  instance.json.jsonDefaults.setDiagnosticsOptions({
    validate: false,
    allowComments: true,
    enableSchemaRequest: false,
    schemas: [],
  });

  const css = instance.css;
  css.cssDefaults.setOptions({ validate: false });
  css.scssDefaults.setOptions({ validate: false });
  css.lessDefaults.setOptions({ validate: false });
}

/** Syntax highlighting for build files used by C/C++ and Node projects. */
function registerBuildLanguages(instance: typeof Monaco): void {
  const languages = instance.languages;
  const existing = new Set(languages.getLanguages().map((lang) => lang.id));

  if (!existing.has('cmake')) {
    languages.register({
      id: 'cmake',
      aliases: ['CMake', 'cmake'],
      extensions: ['.cmake', '.cmake.in'],
      filenames: ['CMakeLists.txt'],
    });
    languages.setLanguageConfiguration('cmake', {
      comments: { lineComment: '#' },
      brackets: [['(', ')']],
      autoClosingPairs: [
        { open: '(', close: ')' },
        { open: '"', close: '"' },
        { open: "'", close: "'" },
      ],
      surroundingPairs: [
        { open: '(', close: ')' },
        { open: '"', close: '"' },
        { open: "'", close: "'" },
      ],
    });
    languages.setMonarchTokensProvider('cmake', {
      ignoreCase: true,
      defaultToken: '',
      keywords: [
        'if', 'elseif', 'else', 'endif', 'foreach', 'endforeach', 'while', 'endwhile',
        'function', 'endfunction', 'macro', 'endmacro', 'return', 'break', 'continue',
        'set', 'unset', 'option', 'message', 'project', 'cmake_minimum_required',
        'cmake_policy', 'include', 'find_package', 'find_library', 'find_program',
        'find_path', 'list', 'string', 'file', 'add_executable', 'add_library',
        'add_subdirectory', 'add_custom_command', 'add_custom_target', 'add_test',
        'target_link_libraries', 'target_include_directories', 'target_compile_features',
        'target_compile_options', 'target_compile_definitions', 'target_sources',
        'include_directories', 'link_directories', 'install', 'enable_testing',
        'configure_file', 'set_target_properties', 'set_property', 'get_filename_component',
        'file', 'math', 'execute_process', 'check_include_file',
      ],
      constants: [
        'ON', 'OFF', 'TRUE', 'FALSE', 'YES', 'NO', 'PUBLIC', 'PRIVATE', 'INTERFACE',
        'REQUIRED', 'STATIC', 'SHARED', 'MODULE', 'RELEASE', 'DEBUG', 'RELWITHDEBINFO',
        'MINSIZEREL', 'CXX_STANDARD', 'C_STANDARD', 'QUIET', 'EXISTS', 'STREQUAL',
      ],
      tokenizer: {
        root: [
          [/#.*$/, 'comment'],
          [/\$\{[^}]*\}|\$ENV\{[^}]*\}/, 'variable'],
          [/"(?:[^"\\]|\\.)*"/, 'string'],
          [/\b\d+(?:\.\d+)*\b/, 'number'],
          [
            /[A-Za-z_][A-Za-z0-9_]*/,
            { cases: { '@keywords': 'keyword', '@constants': 'constant', '@default': 'identifier' } },
          ],
          [/[()]/, 'delimiter.bracket'],
          [/[;=]/, 'delimiter'],
        ],
      },
    });
  }

  if (!existing.has('makefile')) {
    languages.register({
      id: 'makefile',
      aliases: ['Makefile', 'make'],
      extensions: ['.mk', '.mak'],
      filenames: ['Makefile', 'makefile', 'GNUmakefile', 'Makefile.*'],
    });
    languages.setLanguageConfiguration('makefile', {
      comments: { lineComment: '#' },
      brackets: [['(', ')']],
      autoClosingPairs: [
        { open: '(', close: ')' },
        { open: '"', close: '"' },
        { open: "'", close: "'" },
      ],
    });
    languages.setMonarchTokensProvider('makefile', {
      defaultToken: '',
      tokenizer: {
        root: [
          [/^\s*#.*$/, 'comment'],
          // Recipe lines are shell snippets; leave them in the default colour.
          [/^\t.*$/, 'recipe'],
          [/^\s*(?:ifeq|ifneq|ifdef|ifndef|else|endif|include|-include|sinclude|define|endef|export|unexport|override|vpath)\b/, 'keyword'],
          [/^[^:=\t#\s][^:=#]*\s*[:+?!]?=/, 'variable'],
          [/^[^:=\t#]+(?=:(?!=))/, 'keyword'],
          [/\$[({][^)}]*[)}]|\$[@<^?*]/, 'variable'],
          [/"[^"]*"|'[^']*'/, 'string'],
        ],
      },
    });
  }
}

interface SnippetSpec {
  label: string;
  filterText?: string;
  detail: string;
  documentation?: string;
  insertText: string;
}

const NODE_SNIPPETS: SnippetSpec[] = [
  {
    label: 'clog',
    filterText: 'clog console.log log',
    detail: 'console.log(...)',
    documentation: 'Log a value to the console',
    insertText: 'console.log(${1:value});',
  },
  {
    label: 'cerr',
    filterText: 'cerr console.error error',
    detail: 'console.error(...)',
    documentation: 'Log an error to the console',
    insertText: 'console.error(${1:error});',
  },
  {
    label: 'req',
    filterText: 'req require import module',
    detail: 'CommonJS require',
    documentation: 'Import a Node.js module with require()',
    insertText: "const ${1:name} = require('${2:node:fs}');",
  },
  {
    label: 'imd',
    filterText: 'imd import default',
    detail: 'Default import',
    insertText: "import ${1:name} from '${2:module}';",
  },
  {
    label: 'imn',
    filterText: 'imn import named',
    detail: 'Named import',
    insertText: "import { ${2:member} } from '${1:module}';",
  },
  {
    label: 'fn',
    filterText: 'fn function',
    detail: 'Function declaration',
    insertText: 'function ${1:name}(${2:params}) {\n\t${0}\n}',
  },
  {
    label: 'afn',
    filterText: 'afn async arrow function',
    detail: 'Async arrow function',
    insertText: 'const ${1:name} = async (${2:params}) => {\n\t${0}\n};',
  },
  {
    label: 'tryc',
    filterText: 'tryc try catch',
    detail: 'try / catch block',
    insertText: 'try {\n\t${1}\n} catch (${2:error}) {\n\t${0}\n}',
  },
  {
    label: 'fsr',
    filterText: 'fsr fs readFileSync read file',
    detail: 'Read a file with node:fs',
    insertText: "const ${1:fs} = require('node:fs');\nconst ${2:data} = ${1:fs}.readFileSync('${3:path}', 'utf8');",
  },
  {
    label: 'fsw',
    filterText: 'fsw fs writeFileSync write file',
    detail: 'Write a file with node:fs',
    insertText: "require('node:fs').writeFileSync('${1:path}', ${2:data});",
  },
  {
    label: 'http',
    filterText: 'http server createServer',
    detail: 'Minimal Node.js HTTP server',
    insertText: "const http = require('node:http');\n\nconst server = http.createServer((req, res) => {\n\tres.end('${1:Hello from Node.js}');\n});\n\nserver.listen(${2:3000}, () => {\n\tconsole.log('Listening on port ${2:3000}');\n});",
  },
  {
    label: 'foreach',
    filterText: 'foreach forEach iterate',
    detail: 'Array.forEach loop',
    insertText: '${1:items}.forEach((${2:item}) => {\n\t${0}\n});',
  },
  {
    label: 'settimeout',
    filterText: 'settimeout timer delay',
    detail: 'setTimeout callback',
    insertText: 'setTimeout(() => {\n\t${0}\n}, ${1:1000});',
  },
  {
    label: 'promise',
    filterText: 'promise async resolve reject',
    detail: 'new Promise(...)',
    insertText: 'new Promise((resolve, reject) => {\n\t${0}\n});',
  },
];

const CPP_SNIPPETS: SnippetSpec[] = [
  {
    label: 'main',
    filterText: 'main entry point',
    detail: 'int main(int argc, char** argv)',
    documentation: 'Program entry point',
    insertText: 'int main(int argc, char** argv) {\n\t${0}\n\treturn 0;\n}',
  },
  {
    label: 'include',
    filterText: 'include header import',
    detail: '#include <...>',
    insertText: '#include <${1:iostream}>',
  },
  {
    label: 'for',
    filterText: 'for loop',
    detail: 'Indexed for loop',
    insertText: 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ++${1:i}) {\n\t${0}\n}',
  },
  {
    label: 'forr',
    filterText: 'forr for range loop',
    detail: 'Range-based for loop',
    insertText: 'for (const auto& ${1:item} : ${2:container}) {\n\t${0}\n}',
  },
  {
    label: 'cout',
    filterText: 'cout print std::cout',
    detail: 'std::cout << ...',
    insertText: 'std::cout << ${1:value} << std::endl;',
  },
  {
    label: 'cin',
    filterText: 'cin read std::cin',
    detail: 'std::cin >> ...',
    insertText: 'std::cin >> ${1:value};',
  },
  {
    label: 'vector',
    filterText: 'vector std::vector',
    detail: 'std::vector declaration',
    insertText: 'std::vector<${1:int}> ${2:values};',
  },
  {
    label: 'string',
    filterText: 'string std::string',
    detail: 'std::string declaration',
    insertText: 'std::string ${1:text};',
  },
  {
    label: 'unique',
    filterText: 'unique unique_ptr smart pointer',
    detail: 'std::unique_ptr declaration',
    insertText: 'std::unique_ptr<${1:Type}> ${2:ptr};',
  },
  {
    label: 'class',
    filterText: 'class definition',
    detail: 'class definition with public/private sections',
    insertText: 'class ${1:Name} {\npublic:\n\t${1:Name}() = default;\n\t~${1:Name}() = default;\n\nprivate:\n\t${0}\n};',
  },
  {
    label: 'struct',
    filterText: 'struct definition',
    detail: 'struct definition',
    insertText: 'struct ${1:Name} {\n\t${0}\n};',
  },
  {
    label: 'if',
    filterText: 'if condition branch',
    detail: 'if statement',
    insertText: 'if (${1:condition}) {\n\t${0}\n}',
  },
  {
    label: 'switch',
    filterText: 'switch case',
    detail: 'switch statement',
    insertText: 'switch (${1:value}) {\n\tcase ${2:option}:\n\t\t${0}\n\t\tbreak;\n\tdefault:\n\t\tbreak;\n}',
  },
  {
    label: 'using',
    filterText: 'using namespace std',
    detail: 'using namespace std;',
    insertText: 'using namespace ${1:std};',
  },
];

function registerSnippets(instance: typeof Monaco): void {
  const register = (languageId: string, snippets: SnippetSpec[]) => {
    instance.languages.registerCompletionItemProvider(languageId, {
      triggerCharacters: ['.', ':', '>', '<', '"', "'", '/', '`', '@'],
      provideCompletionItems(model, position) {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        return {
          suggestions: snippets.map((snippet) => ({
            label: snippet.label,
            kind: instance.languages.CompletionItemKind.Snippet,
            detail: snippet.detail,
            documentation: snippet.documentation,
            insertText: snippet.insertText,
            insertTextRules: instance.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            filterText: snippet.filterText ?? snippet.label,
            sortText: `0_${snippet.label}`,
            range,
          })),
        };
      },
    });
  };

  register('javascript', NODE_SNIPPETS);
  register('typescript', NODE_SNIPPETS);
  register('cpp', CPP_SNIPPETS);
}
