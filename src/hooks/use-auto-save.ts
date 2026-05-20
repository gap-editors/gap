import { useEffect, useRef } from 'react';
import { useEditorStore } from '@/stores/editor-store';
import { useSettingsStore } from '@/stores/settings-store';
import { invoke } from '@tauri-apps/api/core';

export function useAutoSave() {
  const isLoaded = useSettingsStore((s) => s.isLoaded);
  const autoSave = useSettingsStore((s) => s.settings.editor.autoSave);
  const autoSaveInterval = useSettingsStore((s) => s.settings.editor.autoSaveInterval);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    // Wait for settings to be loaded
    if (!isLoaded) return;

    const timers = timersRef.current;

    if (!autoSave) {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
      return;
    }

    const intervalMs = autoSaveInterval * 1000;

    const scheduleSave = (tabId: string, filePath: string) => {
      // Clear existing timer for this tab (debounce)
      const existingTimer = timers.get(tabId);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }

      const timer = setTimeout(async () => {
        try {
          const latestTab = useEditorStore.getState().tabs.find((t) => t.id === tabId);

          if (latestTab?.isModified && latestTab.content !== undefined) {
            await invoke('write_file', { path: filePath, content: latestTab.content });
            useEditorStore.getState().markTabAsSaved(tabId);
          }
        } catch (e) {
          console.error('Auto-save failed:', e);
        } finally {
          timers.delete(tabId);
        }
      }, intervalMs);

      timers.set(tabId, timer);
    };

    const clearSaveTimer = (tabId: string) => {
      const timer = timers.get(tabId);
      if (timer) {
        clearTimeout(timer);
        timers.delete(tabId);
      }
    };

    // Initial check for all existing modified tabs
    useEditorStore.getState().tabs.forEach((tab) => {
      if (tab.isModified && tab.content !== undefined && !tab.isLoading && !tab.isReadOnly) {
        scheduleSave(tab.id, tab.filePath);
      }
    });

    // Subscribe to tab changes
    const unsubscribe = useEditorStore.subscribe((state, prevState) => {
      if (state.tabs === prevState.tabs) return;

      state.tabs.forEach((tab) => {
        const prevTab = prevState.tabs.find((t) => t.id === tab.id);
        const shouldSave = tab.isModified && tab.content !== undefined && !tab.isLoading && !tab.isReadOnly;

        if (shouldSave) {
          // Schedule save when:
          // 1. New tab with modifications
          // 2. Content changed while modified
          // 3. Just became modified
          const isNewOrChanged = !prevTab ||
            prevTab.content !== tab.content ||
            (!prevTab.isModified && tab.isModified);

          if (isNewOrChanged) {
            scheduleSave(tab.id, tab.filePath);
          }
        } else {
          // Clear timer when tab is no longer modified
          clearSaveTimer(tab.id);
        }
      });

      // Clean up timers for closed tabs
      const tabIds = new Set(state.tabs.map((t) => t.id));
      timers.forEach((_, id) => {
        if (!tabIds.has(id)) {
          clearSaveTimer(id);
        }
      });
    });

    return () => {
      unsubscribe();
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, [isLoaded, autoSave, autoSaveInterval]);

  return null;
}
