import type { editor } from 'monaco-editor';

type ActiveEditor = editor.IStandaloneCodeEditor;

/**
 * Small bridge between editor chrome (Outline, etc.) and the currently
 * mounted Monaco editor instance. Type-only import keeps Monaco out of the
 * app bundle.
 */
let activeEditor: ActiveEditor | null = null;

export function setActiveEditor(instance: ActiveEditor): void {
  activeEditor = instance;
}

export function clearActiveEditor(instance: ActiveEditor): void {
  if (activeEditor === instance) activeEditor = null;
}

/** Reveal a 0-based line/column, move the cursor there and focus the editor. */
export function revealInEditor(line: number, column = 0): void {
  const instance = activeEditor;
  if (!instance) return;
  const model = instance.getModel();
  const maxLine = Math.max(1, model?.getLineCount() ?? line + 1);
  const lineNumber = Math.min(Math.max(1, line + 1), maxLine);
  const maxColumn = model ? model.getLineMaxColumn(lineNumber) : column + 1;
  const safeColumn = Math.min(Math.max(1, column + 1), maxColumn);
  instance.revealLineInCenter(lineNumber);
  instance.setPosition({ lineNumber, column: safeColumn });
  instance.focus();
}
