import { useEditorStore } from '@/stores/editor-store';

/**
 * Close open editor tabs before switching to another folder or connection so
 * buffered content can never be written through the wrong filesystem.
 * Returns false when the user cancels to keep unsaved work.
 */
export function confirmCloseTabsForWorkspaceSwitch(): boolean {
  const editor = useEditorStore.getState();
  if (editor.tabs.length === 0) return true;

  const hasUnsaved = editor.tabs.some((tab) => tab.isModified);
  if (hasUnsaved) {
    const confirmed = window.confirm(
      'Switching folders or connections will close the files that are currently open, and some have unsaved changes. Continue?'
    );
    if (!confirmed) return false;
  }

  useEditorStore.setState({
    tabs: [],
    activeTabId: null,
    loadingTabs: new Set(),
    pendingClose: null,
    highlightLine: null,
  });
  return true;
}
