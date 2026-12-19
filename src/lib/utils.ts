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
