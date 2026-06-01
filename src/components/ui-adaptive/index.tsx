/**
 * Adaptive UI Components
 *
 * This module provides hooks and utilities to switch between UI styles.
 * Due to TypeScript type incompatibilities between the two component libraries,
 * we provide hooks that let you conditionally render components.
 *
 * Usage:
 *   const uiStyle = useUIStyle()
 *   const isDestyler = useIsDestyler()
 *
 *   // Then use in your component:
 *   {isDestyler ? <DestylerDialog /> : <DefaultDialog />}
 */

import { useSettingsStore } from '@/stores/settings-store'
import type { UIStyle } from '@/types/settings'

/**
 * Hook to get current UI style from settings
 */
export function useUIStyle(): UIStyle {
  const settings = useSettingsStore((s) => s.settings)
  return settings.theme.uiStyle
}

/**
 * Hook to check if current style is destyler
 */
export function useIsDestyler(): boolean {
  return useUIStyle() === 'destyler'
}

/**
 * Hook to check if current style is default
 */
export function useIsDefault(): boolean {
  return useUIStyle() === 'default'
}

// Re-export types
export type { UIStyle } from '@/types/settings'
