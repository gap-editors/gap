import { Code2, X, FolderOpen } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditorStore } from '@/stores/editor-store';
import { useLayoutStore } from '@/stores/layout-store';
import { defaultLayoutState, LayoutConstraints } from '@/types/workspace';
import { cn } from '@/lib/utils';
import { EditorTabs } from './editor-tabs';
import { MonacoEditorWrapper } from './monaco-editor-wrapper';
import { OutlinePanel } from './outline-panel';

export function EditorArea() {
  const tabs = useEditorStore((s) => s.tabs);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const cancelLoading = useEditorStore((s) => s.cancelLoading);
  const outlineVisible = useLayoutStore((s) => s.outlineVisible);
  const outlineWidth = useLayoutStore((s) => s.outlineWidth);
  const setOutlineWidth = useLayoutStore((s) => s.setOutlineWidth);

  const activeTab = tabs.find((t) => t.id === activeTabId);
  const [isResizingOutline, setIsResizingOutline] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Drag the Outline resizer (width = distance from the pointer to the right edge).
  useEffect(() => {
    if (!isResizingOutline) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const width = Math.min(
        LayoutConstraints.maxOutlineWidth,
        Math.max(LayoutConstraints.minOutlineWidth, rect.right - e.clientX)
      );
      setOutlineWidth(width);
    };
    const handleMouseUp = () => setIsResizingOutline(false);

    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizingOutline, setOutlineWidth]);

  const handleOutlineResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizingOutline(true);
  }, []);

  const resetOutlineWidth = useCallback(() => {
    setOutlineWidth(defaultLayoutState.outlineWidth);
  }, [setOutlineWidth]);

  return (
    <div
      ref={containerRef}
      className={cn('flex h-full min-h-0 bg-background', isResizingOutline && 'select-none')}
    >
      {/* Editor column */}
      <div className="flex flex-1 flex-col min-w-0 min-h-0">
        <EditorTabs />

        {activeTab ? (
          activeTab.isLoading ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 text-muted-foreground">
              <div className="relative grid h-11 w-11 place-items-center">
                <div className="absolute inset-0 rounded-full border-2 border-primary/15" />
                <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-primary animate-spin" />
                <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_10px_var(--glow)]" />
              </div>
              <span className="text-[13px] font-medium tracking-tight">Loading {activeTab.fileName}...</span>
              <button
                onClick={() => cancelLoading(activeTab.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-md bg-secondary hover:bg-accent text-muted-foreground hover:text-foreground active:scale-95"
              >
                <X className="w-3 h-3" />
                Cancel
              </button>
            </div>
          ) : (
            <div key={activeTab.id} className="flex-1 min-h-0 animate-editor-in">
              <MonacoEditorWrapper tab={activeTab} />
            </div>
          )
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center relative overflow-hidden">
            {/* Ambient accent glow */}
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(45% 38% at 50% 44%, var(--selection) 0%, transparent 72%)',
              }}
            />

            <div className="relative flex flex-col items-center text-center max-w-xs px-6">
              <div className="grid h-16 w-16 place-items-center rounded-[18px] border border-border/70 bg-gradient-to-br from-secondary/90 to-card text-primary shadow-[0_12px_40px_-16px_var(--glow),inset_0_1px_0_rgba(255,255,255,0.06)]">
                <Code2 className="w-7 h-7" strokeWidth={1.5} />
              </div>
              <h2 className="mt-6 text-[15px] font-semibold tracking-[-0.015em] text-foreground">
                A quiet canvas
              </h2>
              <p className="mt-2 max-w-[270px] text-xs leading-[1.7] text-muted-foreground/80">
                Open a folder or connect to a server, then pick a file from the explorer to begin editing.
              </p>
              <div className="mt-6 flex items-center gap-1.5 rounded-full border border-border/60 bg-secondary/40 px-3.5 py-1.5 text-[11px] tracking-[-0.005em] text-muted-foreground/75">
                <FolderOpen className="w-3 h-3" />
                <span>Start from the Explorer</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Right-hand Outline panel */}
      {outlineVisible && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize outline"
            title="Drag to resize · Double-click to reset"
            className="resize-x w-1 cursor-col-resize"
            onMouseDown={handleOutlineResizeStart}
            onDoubleClick={resetOutlineWidth}
          />
          <aside
            aria-label="Outline"
            className={cn(
              'h-full min-h-0 shrink-0 overflow-hidden bg-sidebar/40 animate-outline-in',
              !isResizingOutline && 'transition-[width] duration-200 ease-out'
            )}
            style={{ width: outlineWidth }}
          >
            <OutlinePanel />
          </aside>
        </>
      )}
    </div>
  );
}
