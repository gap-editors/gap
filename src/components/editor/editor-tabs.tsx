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

  const closeContextMenu = () => setContextMenu(null);

  return (
    <div className="flex items-center bg-sidebar/80 border-b border-border overflow-x-auto shrink-0 h-9 select-none [&::-webkit-scrollbar]:h-0">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            className={cn(
              'relative flex items-center gap-1.5 px-3 h-full cursor-pointer border-r border-border/60 text-[11px] font-medium min-w-0 max-w-[170px] shrink-0 group',
              isActive
                ? 'bg-background text-foreground'
                : 'bg-transparent text-muted-foreground/80 hover:bg-accent/25 hover:text-foreground'
            )}
            onClick={() => activateTab(tab.id)}
            onContextMenu={(e) => handleContextMenu(e, tab.id)}
          >
            {/* Active underline + subtle glow */}
            {isActive && (
              <>
                <span className="absolute inset-x-0 top-0 h-px bg-primary shadow-[0_0_10px_var(--glow)]" />
                <span className="pointer-events-none absolute inset-0 bg-gradient-to-b from-primary/[0.07] to-transparent" />
              </>
            )}
            <span className="truncate relative">{tab.fileName}</span>
            {tab.isModified && (
              <Circle className="w-2.5 h-2.5 fill-sky-400 text-sky-400 shrink-0" />
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                closeTab(tab.id);
              }}
              className="relative p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-accent active:scale-90 transition-opacity shrink-0"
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
            className="fixed z-50 min-w-36 bg-popover/95 backdrop-blur-xl border border-border rounded-xl shadow-2xl shadow-black/40 p-1.5 text-[13px] ring-1 ring-inset ring-white/5"
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
            {[
              { label: 'Close', action: () => closeTab(contextMenu.tabId) },
              { label: 'Close Others', action: () => closeOtherTabs(contextMenu.tabId) },
              { label: 'Close All', action: () => closeAllTabs() },
            ].map(({ label, action }) => (
              <button
                key={label}
                className="w-full text-left px-2.5 py-1.5 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                onClick={() => { action(); closeContextMenu(); }}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
