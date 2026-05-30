import { FileText, Save } from 'lucide-react';
import { useEditorStore } from '@/stores/editor-store';

export function UnsavedDialog() {
  const { pendingClose, tabs, confirmClose, cancelPendingClose } = useEditorStore();

  if (!pendingClose) return null;

  const tab = tabs.find(t => t.id === pendingClose.tabId);
  if (!tab) return null;

  const getMessage = () => {
    if (pendingClose.action === 'closeAll') {
      const modifiedCount = tabs.filter(t => t.isModified).length;
      return `You have ${modifiedCount} unsaved file${modifiedCount > 1 ? 's' : ''}. Do you want to save before closing?`;
    }
    if (pendingClose.action === 'closeOthers') {
      const modifiedOthers = tabs.filter(t => t.id !== pendingClose.tabId && t.isModified).length;
      return `${modifiedOthers} other file${modifiedOthers > 1 ? 's' : ''} ha${modifiedOthers > 1 ? 've' : 's'} unsaved changes. Save before closing?`;
    }
    return `"${tab.fileName}" has unsaved changes. Do you want to save before closing?`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={cancelPendingClose}
      />

      {/* Dialog */}
      <div className="relative bg-card border border-border rounded-xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-border">
          <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-amber-500/10 text-amber-400">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Unsaved Changes</h3>
            <p className="text-xs text-muted-foreground">{getMessage()}</p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2 px-5 py-4 bg-muted/50">
          <button
            onClick={cancelPendingClose}
            className="flex-1 px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground bg-secondary hover:bg-secondary/80 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => confirmClose(false)}
            className="flex-1 px-4 py-2 text-sm font-medium text-muted-foreground hover:text-destructive bg-secondary hover:bg-destructive/10 rounded-lg transition-colors"
          >
            Don't Save
          </button>
          <button
            onClick={() => confirmClose(true)}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-primary-foreground bg-primary hover:bg-primary/90 rounded-lg transition-colors"
          >
            <Save className="w-4 h-4" />
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
