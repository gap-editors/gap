import { useEffect, useRef } from 'react';
import { useEditorStore } from '@/stores/editor-store';
import { useSettingsStore } from '@/stores/settings-store';

export function useAutoSave() {
  const saveCurrentFile = useEditorStore((s) => s.saveCurrentFile);
  const tabs = useEditorStore((s) => s.tabs);
  const { autoSave, autoSaveInterval } = useSettingsStore((s) => s.settings.editor);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!autoSave) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    const hasModified = tabs.some((t) => t.isModified);

    if (hasModified) {
      intervalRef.current = setInterval(() => {
        const currentTabs = useEditorStore.getState().tabs;
        const activeId = useEditorStore.getState().activeTabId;
        const activeTab = currentTabs.find((t) => t.id === activeId);
        if (activeTab?.isModified) {
          saveCurrentFile();
        }
      }, autoSaveInterval * 1000);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [autoSave, autoSaveInterval, tabs.some((t) => t.isModified), saveCurrentFile]);
}
