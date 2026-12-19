// Copies Monaco's prebuilt distribution into public/monaco/vs so it is served
// locally (offline, CSP-friendly) without going through the Vite bundler.
//
// Worker assets ship with content hashes in their file names; they are renamed
// to stable names (editor.worker.js, ts.worker.js, ...) that monaco-setup.ts
// points MonacoEnvironment.getWorker at.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'node_modules', 'monaco-editor', 'min', 'vs');
const target = path.join(root, 'public', 'monaco', 'vs');

if (!fs.existsSync(path.join(source, 'loader.js'))) {
  console.error('[sync-monaco] monaco-editor is not installed. Run `pnpm install` first.');
  process.exit(1);
}

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.cpSync(source, target, { recursive: true });

// Rename hashed worker bundles to stable names used by MonacoEnvironment.
const assetsDir = path.join(target, 'assets');
const renamed = [];
for (const fileName of fs.readdirSync(assetsDir)) {
  const match = /^([a-z]+)\.worker-[A-Za-z0-9_-]+\.js$/.exec(fileName);
  if (!match) continue;
  const stableName = `${match[1]}.worker.js`;
  fs.renameSync(path.join(assetsDir, fileName), path.join(assetsDir, stableName));
  renamed.push(stableName);
}

console.log(`[sync-monaco] Synced Monaco to public/monaco/vs (${renamed.sort().join(', ')})`);
