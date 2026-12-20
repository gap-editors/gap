# Gap — Remote SSH & Local Editor

A lightweight desktop code editor built with **Tauri 2**, **React**, **TypeScript** and **Monaco**.
Open a local folder or connect over SSH to browse files, edit with syntax highlighting, run an integrated terminal, and optionally connect a language server for diagnostics and code navigation.

## Highlights

- **Local folders & SSH** — open a local folder directly or connect to a remote server; browse, search, edit and manage files through one interface.
- **File explorer & search** — lazy-loaded tree, drag & drop uploads, inline rename/create, keyboard navigation and debounced project-wide search with highlighted matches.
- **Code editor** — bundled Monaco (offline, CSP-friendly, no CDN), resizable/persisted panels, Outline panel, toggleable minimap, smooth caret animation and bracket pair guides.
- **Theme & compatibility safety** — Auto (follows the app theme), **Atom One Dark**, **Atom One Light** and **Dracula**, applied to the editor, terminal and UI. Polyfills, a transpiled Monaco distribution and a generated legacy stylesheet keep macOS 10.15's WebKit working; incompatible WebViews or startup failures show a readable error screen instead of a silent black window.
- **Terminal & transfers** — interactive shell tabs for both local folders (native PTY) and SSH sessions, plus SCP/SFTP upload/download progress with auto-dismissing notifications.
- **Optional Language Server (LSP)** — disabled by default; runs only for local folders. Presets for `clangd`, `typescript-language-server`, `pyright`, `rust-analyzer`, `gopls` and custom commands.
  - Diagnostics, hover documentation, completion, `F12` / `⌘`/`Ctrl+Click` go-to-definition with pointer cursor and underline.
  - **Peek Definition** (`Alt+F12` or multiple targets) opens an inline editor inside the editing area with target chips and read-only preview.
  - **Problems panel** collects diagnostics from every file, supports click-to-jump and right-click **Copy Problem** / **Copy All Problems**.
  - `clangd` automatically falls back to workspace `include/`, root and `src/` include paths when no `compile_commands.json`, `compile_flags.txt` or `.clangd` exists.
- **Syntax highlighting** — JavaScript/TypeScript, JSON, JSX/TSX, C/C++, CMake, Makefile, Shell, Python, Rust, Go and more; standalone validation squiggles stay off unless a language server is enabled.

## Supported platforms

CI builds and verifies all desktop targets natively:

| OS | Architecture | Minimum | Runner | Rust target |
| --- | --- | --- | --- | --- |
| Windows | x64 | Windows 10/11 with WebView2 | `windows-latest` | `x86_64-pc-windows-msvc` |
| Linux | x64 | Ubuntu 22.04+ (WebKitGTK 4.1) | `ubuntu-22.04` | `x86_64-unknown-linux-gnu` |
| Linux | arm64 | Ubuntu 22.04+ (WebKitGTK 4.1) | `ubuntu-22.04-arm` | `aarch64-unknown-linux-gnu` |
| macOS | arm64 (Apple Silicon) | macOS 11 Big Sur+ | `macos-15` | `aarch64-apple-darwin` |
| macOS | x86_64 (Intel) | macOS 10.15 Catalina+ | `macos-15-intel` | `x86_64-apple-darwin` |

> Desktop only: Android, iOS and 32-bit builds are not supported. Intel builds include a WebKit compatibility layer for macOS 10.15's older Safari 14–15.6 WebKit engine.

## Requirements

- **Node.js** 20+ and **pnpm** (CI uses Node 22 and pnpm 12.30.1)
- **Rust** stable (`rustup`)
- **macOS**: Xcode Command Line Tools (`xcode-select --install`)
- **Linux** (Ubuntu 22.04 / Debian based):
  ```bash
  sudo apt-get update
  sudo apt-get install -y \
    libwebkit2gtk-4.1-dev build-essential curl wget file \
    libxdo-dev libssl-dev libayatana-appindicator3-dev \
    librsvg2-dev patchelf xdg-utils
  ```

`xdg-utils` provides `/usr/bin/xdg-open`, which Tauri's AppImage bundler copies into the bundle.
- **Windows**: Visual Studio C++ Build Tools and WebView2 runtime

Dependency build scripts are pre-approved in `pnpm-workspace.yaml`, so `pnpm install --frozen-lockfile` runs cleanly without interactive prompts.

## Development

```bash
pnpm install          # install frontend dependencies
pnpm dev              # Vite dev server for UI work (http://localhost:1420)
pnpm dev:app          # run the full Tauri desktop app with hot reload
pnpm typecheck        # TypeScript check only
pnpm build            # typecheck + production frontend bundle
cargo test --manifest-path src-tauri/Cargo.toml --lib   # Rust unit tests
```

> The UI also renders in a plain browser (`pnpm dev`), but SSH, PTY terminals, LSP processes and native dialogs require the Tauri shell (`pnpm dev:app`).

## Building release apps

Build on the matching OS/architecture for supported bundles:

```bash
# macOS
pnpm build:app          # Apple Silicon (arm64), native build
pnpm build:intel        # Intel (x86_64), e.g. from Apple Silicon with rustup target add x86_64-apple-darwin
pnpm tauri build --target aarch64-apple-darwin
pnpm tauri build --target x86_64-apple-darwin

# Linux (run natively on the matching architecture)
pnpm tauri build --target x86_64-unknown-linux-gnu
pnpm tauri build --target aarch64-unknown-linux-gnu

# Windows x64 (PowerShell / cmd)
pnpm tauri build --target x86_64-pc-windows-msvc
```

`pnpm build:app` and `pnpm build:intel` use `--bundles app` for quick `.app` builds; `pnpm tauri build` creates the full bundle set configured by `bundle.targets` (Windows MSI/NSIS, Linux `.deb`/`.rpm`/AppImage, macOS `.app`/`.dmg`). Install a target first when building a non-host architecture: `rustup target add <target>`.

### macOS deployment targets

- **Intel builds** target **macOS 10.15 Catalina+** (`bundle.macOS.minimumSystemVersion: 10.15`); **Apple Silicon builds** require **macOS 11 Big Sur+**.
- `ssh2` uses vendored OpenSSL, so builds have no Homebrew or other third-party dynamic library dependencies.
- **Older WebKit compatibility**: macOS 10.15 ships a WebKit engine in the Safari 14–15.6 range (Safari 15.6.1 is the last Catalina release), which lacks several APIs used by Monaco 0.55, xterm 6 and Tailwind CSS v4. Gap handles all of these without downgrading the modern stack:
  - `public/compat.js` runs before the app bundle and polyfills `MediaQueryList.addEventListener`, `Object.hasOwn`, `WeakRef`, `FinalizationRegistry`, `Array`/`String` `.at()`, `Array.prototype.findLast`/`findLastIndex`, `structuredClone`, `Intl.Segmenter` and `crypto.randomUUID`. xterm falls back to DOM text measurement when `OffscreenCanvas` is unavailable.
  - `scripts/sync-monaco.mjs` copies Monaco's prebuilt distribution into `public/monaco/vs`, transpiles every JS file to Safari 14 syntax with esbuild (class fields, logical assignment, etc.), rewrites the color-provider RegExp lookbehind that Safari only added in 16.4, and prepends worker-scope polyfills to the `editor`/`css`/`html`/`json`/`ts` worker bundles (which run in a separate realm that `compat.js` cannot reach).
  - `scripts/build-legacy-css.mjs` runs after Vite and generates `dist/legacy.css` from the Tailwind v4 output: layers are flattened, `oklch()`/`color-mix()` colors are converted to `rgb()`/`rgba()` (including all accent presets and light/dark themes), logical/`inset` properties, individual `translate`/`scale`/`rotate` transforms and flex `gap` get Safari 14 fallbacks, and Safari 14 prefixes/selectors are applied. Old WebKit loads `legacy.css` and disables the prebuilt stylesheet so both sheets never compose transforms twice; modern browsers keep the original CSS.
  - If a truly incompatible WebView is missing baseline capabilities (e.g. `ResizeObserver`) or startup throws before React mounts, `compat.js` shows a readable error screen instead of a silent black window.

## CI / CD

`.github/workflows/build.yml` runs on pushes to `main`, pull requests, `v*` tags and manual dispatch (with concurrency cancellation; tag runs are never cancelled):

- **Build validation** (branch pushes, PRs, manual dispatch): builds **5 desktop targets** in parallel — Windows x64, Linux x64, Linux arm64, macOS arm64 and macOS Intel — each on a native runner with an explicit Rust target. Uses Node 22, pnpm 12.30.1 with lockfile caching, `pnpm install --frozen-lockfile`, Rust target setup, `Swatinem/rust-cache`, Tauri v2 Linux dependencies and `tauri-apps/tauri-action`. No mobile/Android jobs or Android SDK setup are included.
- **Release publishing** (push a `v*` tag):
  1. `Prepare release` verifies the tag matches the version in `src-tauri/tauri.conf.json`, `package.json` and `src-tauri/Cargo.toml`, then creates a fresh **draft** GitHub Release (any leftover draft from a failed attempt is removed first; an already published release is reused).
  2. All five native builds upload their bundles to that draft release by `releaseId` — avoiding the race where matrix jobs try to create the same release concurrently.
  3. `Publish release` sets the release live **only after every platform build succeeds**. If any build fails, the release stays a draft and can be fixed and re-run safely.

To publish a release, bump the version consistently in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, then tag and push:

```bash
git tag -a v0.1.1 -m "Gap v0.1.1"
git push origin v0.1.1
```

Expected assets: Windows x64 `.msi` / NSIS `-setup.exe`, Linux x64 and arm64 `.deb` / `.rpm` / `.AppImage`, macOS arm64 and Intel `.dmg` / `.app.tar.gz`. Builds are currently unsigned; macOS may require right-click → Open and Windows may show a SmartScreen prompt.

## Language Server (LSP)

LSP is **off by default**. Open a local folder, then enable it in **Settings → Language**, pick a preset and edit command/arguments if needed. Remote SSH sessions keep built-in offline highlighting and show LSP as unsupported.

- Status-bar `LSP` badge shows starting/ready/error state; click an error badge to retry.
- `F12` / `⌘`/`Ctrl+Click` jumps only when a definition exists; the symbol underlines and shows a pointer cursor while the modifier is held.
- Multiple definitions open the inline peek editor; use `Alt+F12` to peek a single definition too.
- The bottom **Problems** tab aggregates every reported diagnostic across files; click an item to jump to its exact line/column, or right-click to copy one problem or all problems.

## Project layout

```text
src/                         React frontend
  components/editor/         Monaco wrapper, tabs, outline, peek definition
  components/layout/         Main layout, bottom panel (Problems/Terminal), status bar
  components/problems/       Aggregated diagnostics panel
  components/terminal/       xterm terminal tabs
  lib/languages.ts           File name / extension -> language detection
  lib/lsp-client.ts          Minimal LSP JSON-RPC client and presets
  lib/problems.ts            Problem formatting, grouping and counts
  lib/editor-themes.ts       Gap, Atom One Dark/Light and Dracula themes
  lib/monaco-setup.ts        Bundled workers, diagnostics, CMake/Makefile grammars, snippets
  stores/                    Zustand stores (editor, layout, settings, lsp, terminal, ...)
src-tauri/                   Rust backend (SSH, SFTP, local FS, PTY, LSP process manager, storage)
scripts/build-legacy-css.mjs Generate legacy.css for macOS 10.15 / Safari 14 WebKit
scripts/sync-monaco.mjs     Copy Monaco and transpile/polyfill it for Safari 14
public/compat.js             Pre-bundle polyfills, legacy CSS loader and readable startup fallbacks
.github/workflows/build.yml  Multi-platform desktop CI matrix
```

## Recommended IDE setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
