import { X } from 'lucide-react';
import { useEditorStore } from '@/stores/editor-store';
import { cn, clampMenuPosition, modKeyLabel } from '@/lib/utils';
import { FileTypeIcon } from '@/components/common/file-type-icon';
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
    const pos = clampMenuPosition(e.clientX, e.clientY, 184, 136);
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

  const menuItems = contextMenu
    ? [
        { label: 'Close', action: () => closeTab(contextMenu.tabId), shortcut: `${modKeyLabel()}W` },
        { label: 'Close Others', action: () => closeOtherTabs(contextMenu.tabId) },
        { label: 'Close All', action: () => closeAllTabs() },
      ]
    : [];

  return (
    <div
      ref={stripRef}
      onWheel={handleWheel}
      className="flex items-stretch bg-sidebar/75 border-b border-border/80 overflow-x-auto shrink-0 h-10 select-none no-scrollbar"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            ref={isActive ? activeTabRef : undefined}
            title={tab.filePath}
            className={cn(
              'relative flex items-center gap-2 px-3.5 h-full cursor-pointer border-r border-border/50 text-xs font-medium tracking-[-0.005em] min-w-0 max-w-[200px] shrink-0 group transition-colors duration-150',
              isActive
                ? 'bg-background text-foreground'
                : 'bg-transparent text-muted-foreground/75 hover:bg-accent/25 hover:text-foreground'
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
            {/* Active underline + subtle top glow */}
            {isActive && (
              <>
                <span className="absolute inset-x-0 top-0 h-[2px] bg-primary shadow-[0_0_12px_var(--glow)]" />
                <span className="pointer-events-none absolute inset-0 bg-gradient-to-b from-primary/[0.07] via-transparent to-transparent" />
              </>
            )}

            <FileTypeIcon
              fileName={tab.fileName}
              size={14}
              className={cn(
                'relative transition-opacity duration-150',
                isActive ? 'opacity-100' : 'opacity-75 group-hover:opacity-100'
              )}
            />

            <span className="relative truncate">{tab.fileName}</span>

            {tab.isModified && (
              <span
                className="relative h-1.5 w-1.5 shrink-0 rounded-full bg-primary shadow-[0_0_6px_var(--glow)]"
                title="Unsaved changes"
                aria-label="Unsaved changes"
              />
            )}

            <button
              onClick={(e) => {
                e.stopPropagation();
                closeTab(tab.id);
              }}
              className={cn(
                'relative grid h-5 w-5 shrink-0 place-items-center rounded-md transition-all duration-150 hover:bg-accent hover:text-foreground active:scale-90',
                isActive
                  ? 'opacity-60 hover:opacity-100'
                  : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
              )}
              aria-label={`Close ${tab.fileName}`}
              title="Close tab"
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
            className="fixed z-50 min-w-44 origin-top-left animate-in fade-in-0 zoom-in-95 duration-150 bg-popover/95 backdrop-blur-xl border border-border rounded-xl shadow-2xl shadow-black/40 p-1.5 ring-1 ring-inset ring-white/5"
            style={{ left: contextMenu.x, top: contextMenu.y }}
            role="menu"
          >
            {menuItems.map(({ label, action, shortcut }) => (
              <button
                key={label}
                role="menuitem"
                className="flex w-full items-center justify-between gap-6 rounded-md px-2.5 py-1.5 text-left text-[12.5px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                onClick={() => { action(); closeContextMenu(); }}
              >
                <span>{label}</span>
                {shortcut && (
                  <kbd className="font-sans text-[10px] font-medium tracking-wide text-muted-foreground/50">
                    {shortcut}
                  </kbd>
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
