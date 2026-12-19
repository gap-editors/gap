import { X, Circle } from 'lucide-react';
import { useEditorStore } from '@/stores/editor-store';
import { cn, clampMenuPosition, modKeyLabel } from '@/lib/utils';
import { useEffect, useRef, useState } from 'react';

export function EditorTabs() {
  const tabs = useEditorStore((s) => s.tabs);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const activateTab = useEditorStore((s) => s.activateTab);
  const closeTab = useEditorStore((s) => s.closeTab);
  const closeOtherTabs = useEditorStore((s) => s.closeOtherTabs);
  const closeAllTabs = useEditorStore((s) => s.closeAllTabs);

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; tabId: string } | null>(null);
  const activeTabRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  // Keep the active tab visible when it changes (e.g. via search or explorer)
  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [activeTabId]);

  // Close the context menu with Escape
  useEffect(() => {
    if (!contextMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextMenu]);

  if (tabs.length === 0) return null;

  const handleContextMenu = (e: React.MouseEvent, tabId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const pos = clampMenuPosition(e.clientX, e.clientY, 168, 132);
    setContextMenu({ ...pos, tabId });
  };

  const closeContextMenu = () => setContextMenu(null);

  // Let a vertical wheel scroll the tab strip horizontally.
  const handleWheel = (e: React.WheelEvent) => {
    const el = stripRef.current;
    if (!el || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    if (el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft += e.deltaY;
  };

  return (
    <div
      ref={stripRef}
      onWheel={handleWheel}
      className="flex items-center bg-sidebar/80 border-b border-border overflow-x-auto shrink-0 h-9 select-none no-scrollbar"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            ref={isActive ? activeTabRef : undefined}
            title={tab.filePath}
            className={cn(
              'relative flex items-center gap-1.5 px-3 h-full cursor-pointer border-r border-border/60 text-[11px] font-medium min-w-0 max-w-[170px] shrink-0 group transition-colors duration-150',
              isActive
                ? 'bg-background text-foreground'
                : 'bg-transparent text-muted-foreground/80 hover:bg-accent/25 hover:text-foreground'
            )}
            onClick={() => activateTab(tab.id)}
            onMouseDown={(e) => {
              // Middle-click closes a tab, like most editors.
              if (e.button === 1) {
                e.preventDefault();
                closeTab(tab.id);
              }
            }}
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
              <Circle className="w-2.5 h-2.5 fill-sky-400 text-sky-400 shrink-0" aria-label="Unsaved changes" />
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                closeTab(tab.id);
              }}
              className="relative p-0.5 rounded opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-accent active:scale-90 transition-opacity shrink-0"
              aria-label={`Close ${tab.fileName}`}
              title={`Close (${modKeyLabel()}W)`}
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
            className="fixed z-50 min-w-36 origin-top-left animate-in fade-in-0 zoom-in-95 duration-150 bg-popover/95 backdrop-blur-xl border border-border rounded-xl shadow-2xl shadow-black/40 p-1.5 text-[13px] ring-1 ring-inset ring-white/5"
            style={{ left: contextMenu.x, top: contextMenu.y }}
            role="menu"
          >
            {[
              { label: 'Close', action: () => closeTab(contextMenu.tabId) },
              { label: 'Close Others', action: () => closeOtherTabs(contextMenu.tabId) },
              { label: 'Close All', action: () => closeAllTabs() },
            ].map(({ label, action }) => (
              <button
                key={label}
                role="menuitem"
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
