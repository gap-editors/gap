import { useEffect, useState } from 'react';
import { useSettingsStore } from '@/stores/settings-store';
import { ACCENT_COLOR_PRESETS } from '@/types/settings';

/**
 * Hook that applies the current theme to the document.
 * - Adds `dark` or `light` class to <html>
 * - Detects system preference when mode is `system`
 * - Listens for system theme changes
 * - Updates accent color CSS variables
 * - Returns current effective theme for UI preview purposes
 */
export function useTheme() {
  const themeMode = useSettingsStore((s) => s.settings.theme.themeMode);
  const accentColor = useSettingsStore((s) => s.settings.theme.accentColor);

  // Track system preference for UI preview
  const [systemPrefersDark, setSystemPrefersDark] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  // Apply theme class to document
  useEffect(() => {
    const root = document.documentElement;

    const applyTheme = (mode: 'dark' | 'light') => {
      root.classList.remove('light', 'dark');
      root.classList.add(mode);
    };

    if (themeMode === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      applyTheme(mediaQuery.matches ? 'dark' : 'light');
      setSystemPrefersDark(mediaQuery.matches);

      const handler = (e: MediaQueryListEvent) => {
        applyTheme(e.matches ? 'dark' : 'light');
        setSystemPrefersDark(e.matches);
      };
      mediaQuery.addEventListener('change', handler);
      return () => mediaQuery.removeEventListener('change', handler);
    } else {
      applyTheme(themeMode);
    }
  }, [themeMode]);

  // Apply accent color - legacy.css switches palettes via data-accent; modern CSS uses the hue/chroma variables.
  useEffect(() => {
    const preset = ACCENT_COLOR_PRESETS.find((p) => p.name.toLowerCase() === accentColor.toLowerCase());
    const root = document.documentElement;
    root.setAttribute('data-accent', accentColor.toLowerCase());

    if (preset?.hue === null) {
      // Zinc (gray) - use a hue value but CSS will treat it as neutral
      // We keep the hue but the visual effect is gray due to low saturation context
      root.style.setProperty('--accent-hue', '0');
      root.style.setProperty('--accent-chroma', '0');
    } else {
      const hue = preset?.hue ?? 264;
      root.style.setProperty('--accent-hue', String(hue));
      root.style.setProperty('--accent-chroma', '0.162');
    }
  }, [accentColor]);

  return { systemPrefersDark };
}
