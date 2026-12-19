import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Clamp a fixed-position context menu inside the viewport. */
export function clampMenuPosition(x: number, y: number, width = 200, height = 240) {
  const margin = 8
  const maxX = typeof window === "undefined" ? x : window.innerWidth - width - margin
  const maxY = typeof window === "undefined" ? y : window.innerHeight - height - margin
  return {
    x: Math.max(margin, Math.min(x, maxX)),
    y: Math.max(margin, Math.min(y, maxY)),
  }
}

export function isMacPlatform() {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)
}

/** Primary modifier label for the current platform ("⌘" on macOS, "Ctrl" elsewhere). */
export function modKeyLabel() {
  return isMacPlatform() ? "⌘" : "Ctrl"
}

/** Copy text to the clipboard, falling back to a hidden textarea when needed. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission/secure-context failure: fall through to the legacy path.
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

/**
 * Human-readable message for rejected Tauri commands. Tauri serializes errors
 * as `{ kind, message }` objects, which `String(error)` would flatten to
 * "[object Object]".
 */
export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error
  if (error instanceof Error) return error.message
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message)
  }
  try {
    const json = JSON.stringify(error)
    if (json && json !== "{}") return json
  } catch {
    // fall through
  }
  return String(error)
}
