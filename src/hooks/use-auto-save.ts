import { useEffect, useRef } from 'react';
import { useEditorStore } from '@/stores/editor-store';
import { useSettingsStore } from '@/stores/settings-store';
import { invoke } from '@tauri-apps/api/core';

export function useAutoSave() {
  const tabs = useEditorStore((s) => s.tabs);
  const markTabAsSaved = useEditorStore((s) => s.markTabAsSaved);
  const { autoSave, autoSaveInterval } = useSettingsStore((s) => s.settings.editor);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    if (!autoSave) {
      // Clear all timers if auto-save is disabled
      timersRef.current.forEach(timer => clearTimeout(timer));
      timersRef.current.clear();
      return;
    }

    const intervalMs = autoSaveInterval * 1000;

    // Check each tab for modifications
    tabs.forEach(tab => {
      const existingTimer = timersRef.current.get(tab.id);

      if (tab.isModified && tab.content && !tab.isLoading && !tab.isReadOnly) {
        // Start timer for modified tab if not already running
        if (!existingTimer) {
          const timer = setTimeout(async () => {
            try {
              await invoke('write_file', { path: tab.filePath, content: tab.content! });
              markTabAsSaved(tab.id);
            } catch (e) {
              console.error('Auto-save failed:', e);
            }
            timersRef.current.delete(tab.id);
          }, intervalMs);

          timersRef.current.set(tab.id, timer);
        }
      } else {
        // Clear timer if tab is no longer modified
        if (existingTimer) {
          clearTimeout(existingTimer);
          timersRef.current.delete(tab.id);
        }
      }
    });

    // Clean up timers for closed tabs
    const tabIds = new Set(tabs.map(t => t.id));
    timersRef.current.forEach((timer, id) => {
      if (!tabIds.has(id)) {
        clearTimeout(timer);
        timersRef.current.delete(id);
      }
    });
  }, [tabs, autoSave, autoSaveInterval, markTabAsSaved]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      timersRef.current.forEach(timer => clearTimeout(timer));
      timersRef.current.clear();
    };
  }, []);

  return null;
}
