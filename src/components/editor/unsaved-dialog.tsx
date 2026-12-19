import { FileText, Save } from 'lucide-react';
import { useEditorStore } from '@/stores/editor-store';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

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
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) cancelPendingClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-md bg-card border-border p-0 gap-0 overflow-hidden"
      >
        <div className="flex items-start gap-3.5 px-5 pt-5 pb-4">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-500/12 text-amber-400 ring-1 ring-inset ring-amber-500/20">
            <FileText className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1 pt-0.5">
            <DialogTitle>Unsaved Changes</DialogTitle>
            <DialogDescription className="mt-1.5 text-[13px] leading-relaxed">
              {getMessage()}
            </DialogDescription>
          </div>
        </div>

        <div className="flex items-center gap-2 px-5 py-4 border-t border-border/60 bg-muted/30">
          <Button
            type="button"
            variant="secondary"
            className="flex-1"
            onClick={cancelPendingClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="flex-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            onClick={() => confirmClose(false)}
          >
            Don't Save
          </Button>
          <Button
            type="button"
            className="flex-1"
            onClick={() => confirmClose(true)}
          >
            <Save className="w-4 h-4" />
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
