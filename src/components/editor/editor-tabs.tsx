import { X, Circle } from 'lucide-react';
import { useEditorStore } from '@/stores/editor-store';
import { cn } from '@/lib/utils';
import { useState } from 'react';

export function EditorTabs() {
  const { tabs, activeTabId, activateTab, closeTab, closeOtherTabs, closeAllTabs } = useEditorStore();
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; tabId: string } | null>(null);

  if (tabs.length === 0) return null;

  const handleContextMenu = (e: React.MouseEvent, tabId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY, tabId });
  };

  const closeContextMenu = () => {
    setContextMenu(null);
  };

  return (
    <div className="flex items-center bg-zinc-950 border-b border-border overflow-x-auto shrink-0 h-9 select-none">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            className={cn(
              'flex items-center gap-1.5 px-3 h-full cursor-pointer border-r border-border text-xs min-w-0 max-w-[160px] shrink-0 group',
              isActive
                ? 'bg-background text-foreground border-t-2 border-t-blue-500'
                : 'bg-zinc-950 text-muted-foreground hover:bg-accent/30 border-t-2 border-t-transparent'
            )}
            onClick={() => activateTab(tab.id)}
            onContextMenu={(e) => handleContextMenu(e, tab.id)}
          >
            <span className="truncate">{tab.fileName}</span>
            {tab.isModified && (
              <Circle className="w-2.5 h-2.5 fill-blue-400 text-blue-400 shrink-0" />
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                closeTab(tab.id);
              }}
              className="p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-accent transition-opacity shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        );
      })}

      {/* Context Menu */}
      {contextMenu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={closeContextMenu}
            onContextMenu={(e) => { e.preventDefault(); closeContextMenu(); }}
          />
          <div
            className="fixed z-50 min-w-32 bg-popover border border-border rounded-lg shadow-lg p-1 text-sm"
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors"
              onClick={() => { closeTab(contextMenu.tabId); closeContextMenu(); }}
            >
              Close
            </button>
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors"
              onClick={() => { closeOtherTabs(contextMenu.tabId); closeContextMenu(); }}
            >
              Close Others
            </button>
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-accent rounded transition-colors"
              onClick={() => { closeAllTabs(); closeContextMenu(); }}
            >
              Close All
            </button>
          </div>
        </>
      )}
    </div>
  );
}
