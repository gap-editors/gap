# Gap — Remote SSH Editor

A lightweight remote SSH editor built with **Tauri 2**, **React**, **TypeScript** and **Monaco**.
Browse files, search across a project, edit with syntax highlighting and use an integrated SSH terminal — all from a native desktop app.

## Highlights

- **File explorer** — lazy-loaded tree, drag & drop uploads with conflict handling, inline rename/create, and full keyboard navigation (`↑` `↓` move, `→` `←` expand/collapse, `Enter` open).
- **Search panel** — debounced project search with highlighted matches, match highlighting in the editor and keyboard navigation (`↑` `↓` `Enter` `Esc`).
- **Code editor** — bundled Monaco (works offline, no CDN), smooth caret animation, bracket pair guides, live cursor position and resizable panels with persisted sizes.
- **Language support** — first-class highlighting and snippets for Node.js (JavaScript, TypeScript, JSON, JSX/TSX), C/C++ (`.c` `.h` `.cc` `.cpp` `.cxx` `.hpp` …), CMake, Makefile, Shell, Python, Rust, Go and more. Validation squiggles are intentionally disabled so standalone files stay clean.
- **Editor themes** — Auto (follows the app theme), **Atom One Dark**, **Atom One Light** and **Dracula**, applied to the editor and terminal.
- **Terminal & transfers** — xterm.js SSH shell tabs, SCP/SFTP upload/download progress with auto-dismissing notifications.

## Requirements

- **Node.js** 20+ and **pnpm** (`npm install -g pnpm`)
- **Rust** stable (`rustup`)
- **macOS**: Xcode Command Line Tools (`xcode-select --install`)
- **Linux**: `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`

Dependency build scripts are pre-approved in `pnpm-workspace.yaml`, so `pnpm install` runs cleanly without interactive prompts.

## Development

```bash
pnpm install          # install frontend dependencies
pnpm dev              # Vite dev server for UI work (http://localhost:1420)
pnpm dev:app          # run the full Tauri desktop app with hot reload
pnpm typecheck        # TypeScript check only
pnpm build            # typecheck + production frontend bundle
```

> The UI also renders in a plain browser (`pnpm dev`), but SSH, keychain and native dialogs require the Tauri shell (`pnpm dev:app`).

## Building release apps

```bash
pnpm build:app        # Apple Silicon (arm64) -> src-tauri/target/release/bundle/macos/Gap.app
pnpm build:intel      # Intel Macs (x86_64)   -> src-tauri/target/x86_64-apple-darwin/release/bundle/macos/Gap.app
```

### Intel Macs / macOS 10.15 Catalina

The Intel build targets **macOS 10.15+**:

```bash
rustup target add x86_64-apple-darwin
pnpm build:intel
```

`src-tauri/tauri.conf.json` sets `bundle.macOS.minimumSystemVersion` to `10.15`, and `ssh2` uses vendored OpenSSL so the binary has no Homebrew or other third-party dynamic library dependencies.

> Note: the UI uses Tailwind CSS v4. On Catalina's older WebKit some translucent/gradient effects may degrade slightly; functionality is unaffected.

## Project layout

```
src/                       React frontend
  components/editor/       Monaco wrapper, tabs, unsaved dialog
  components/sidebar/      Explorer, search, connections
  lib/languages.ts         File name / extension -> language detection
  lib/editor-themes.ts     Gap, Atom One Dark/Light and Dracula themes
  lib/monaco-setup.ts      Bundled workers, diagnostics, CMake/Makefile grammars, snippets
  stores/                  Zustand stores (editor, layout, settings, ...)
src-tauri/                 Rust backend (SSH, SFTP, PTY, keychain, storage)
```

## Recommended IDE setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
