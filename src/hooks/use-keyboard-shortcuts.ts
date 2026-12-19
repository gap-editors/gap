import { useEffect } from 'react';
import { useEditorStore } from '@/stores/editor-store';
import { useLayoutStore } from '@/stores/layout-store';
import { useSettingsStore } from '@/stores/settings-store';
import { isMacPlatform } from '@/lib/utils';

export function useKeyboardShortcuts() {
  const saveCurrentFile = useEditorStore((s) => s.saveCurrentFile);
  const closeTab = useEditorStore((s) => s.closeTab);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const toggleSidebar = useLayoutStore((s) => s.toggleSidebar);
  const toggleTerminal = useLayoutStore((s) => s.toggleTerminal);
  const enableShortcuts = useSettingsStore((s) => s.settings.keyboard.enableShortcuts);

  useEffect(() => {
    if (!enableShortcuts) return;

    const handler = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented) return;

      const mod = isMacPlatform() ? e.metaKey : e.ctrlKey;
      if (!mod || e.altKey) return;

      const key = e.key.toLowerCase();

      if (key === 's') {
        e.preventDefault();
        void saveCurrentFile();
      } else if (key === 'w') {
        e.preventDefault();
        if (activeTabId) closeTab(activeTabId);
      } else if (key === 'b') {
        e.preventDefault();
        toggleSidebar();
      } else if (key === '`' || key === 'j') {
        e.preventDefault();
        toggleTerminal();
      } else if (key === ',') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('open-settings'));
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enableShortcuts, saveCurrentFile, closeTab, activeTabId, toggleSidebar, toggleTerminal]);
}
