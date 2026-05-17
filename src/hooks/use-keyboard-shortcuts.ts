import { useEffect } from 'react';
import { useEditorStore } from '@/stores/editor-store';
import { useLayoutStore } from '@/stores/layout-store';
import { useSettingsStore } from '@/stores/settings-store';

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
      const mod = navigator.platform.includes('Mac') ? e.metaKey : e.ctrlKey;

      if (mod && e.key === 's') {
        e.preventDefault();
        saveCurrentFile();
      } else if (mod && e.key === 'w') {
        e.preventDefault();
        if (activeTabId) closeTab(activeTabId);
      } else if (mod && e.key === 'b') {
        e.preventDefault();
        toggleSidebar();
      } else if (mod && e.key === '`') {
        e.preventDefault();
        toggleTerminal();
      } else if (mod && e.key === ',') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('open-settings'));
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enableShortcuts, saveCurrentFile, closeTab, activeTabId, toggleSidebar, toggleTerminal]);
}
