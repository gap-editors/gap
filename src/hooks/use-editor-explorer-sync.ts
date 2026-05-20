import { useEffect, useRef } from 'react';
import { useEditorStore } from '@/stores/editor-store';
import { useFileExplorerStore } from '@/stores/file-explorer-store';

/**
 * Syncs the active editor tab with the file explorer selection.
 * When a tab is activated, the corresponding file is selected in the explorer
 * and its parent directories are expanded to reveal it.
 */
export function useEditorExplorerSync() {
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const tabs = useEditorStore((s) => s.tabs);
  const lastSyncedPath = useRef<string | null>(null);

  useEffect(() => {
    if (!activeTabId) {
      lastSyncedPath.current = null;
      useFileExplorerStore.getState().selectPath(null);
      return;
    }

    const activeTab = tabs.find((t) => t.id === activeTabId);
    if (!activeTab || !activeTab.filePath) {
      lastSyncedPath.current = null;
      useFileExplorerStore.getState().selectPath(null);
      return;
    }

    const filePath = activeTab.filePath;

    // Skip if same file path (avoid unnecessary updates)
    if (filePath === lastSyncedPath.current) return;
    lastSyncedPath.current = filePath;

    const { selectPath, expandedPaths, toggleExpanded } = useFileExplorerStore.getState();

    // Select the file in the explorer
    selectPath(filePath);

    // Build list of parent directory paths
    const pathParts = filePath.split('/').filter(Boolean);
    const pathsToExpand: string[] = [];

    let currentPath = '';
    for (let i = 0; i < pathParts.length - 1; i++) {
      currentPath += '/' + pathParts[i];
      pathsToExpand.push(currentPath);
    }

    // Expand directories that aren't already expanded
    // Use a fresh read of state for each check
    pathsToExpand.forEach((path) => {
      const currentExpanded = useFileExplorerStore.getState().expandedPaths;
      if (!currentExpanded.has(path)) {
        toggleExpanded(path);
      }
    });
  }, [activeTabId, tabs]);

  return null;
}
