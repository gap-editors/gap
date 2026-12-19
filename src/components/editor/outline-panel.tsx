import {
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  Binary,
  Box,
  Braces,
  ChevronRight,
  CircleDot,
  FunctionSquare,
  Hash,
  Heading,
  Layers,
  ListFilter,
  ListTree,
  Package,
  PanelRightClose,
  Search,
  SquareFunction,
  Type as TypeIcon,
  Variable,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useEditorStore } from '@/stores/editor-store';
import { useLayoutStore } from '@/stores/layout-store';
import { detectLanguage } from '@/lib/languages';
import {
  countOutlineSymbols,
  extractOutline,
  filterOutline,
  flattenOutline,
  type OutlineKind,
  type OutlineSymbol,
} from '@/lib/outline';
import { revealInEditor } from '@/lib/editor-bridge';
import { cn } from '@/lib/utils';

interface KindStyle {
  icon: LucideIcon;
  className: string;
}

const KIND_ICONS: Record<OutlineKind, KindStyle> = {
  namespace: { icon: Box, className: 'text-sky-600 dark:text-sky-400' },
  class: { icon: Braces, className: 'text-amber-600 dark:text-amber-400' },
  struct: { icon: Braces, className: 'text-amber-600 dark:text-amber-400' },
  interface: { icon: CircleDot, className: 'text-cyan-600 dark:text-cyan-400' },
  enum: { icon: Layers, className: 'text-orange-600 dark:text-orange-400' },
  type: { icon: TypeIcon, className: 'text-yellow-600 dark:text-yellow-300' },
  function: { icon: SquareFunction, className: 'text-violet-600 dark:text-violet-400' },
  method: { icon: FunctionSquare, className: 'text-violet-600 dark:text-violet-400' },
  variable: { icon: Variable, className: 'text-blue-600 dark:text-blue-400' },
  constant: { icon: Binary, className: 'text-orange-600 dark:text-orange-300' },
  macro: { icon: Hash, className: 'text-pink-600 dark:text-pink-400' },
  heading: { icon: Heading, className: 'text-sky-600 dark:text-sky-300' },
  option: { icon: CircleDot, className: 'text-emerald-600 dark:text-emerald-400' },
  target: { icon: Package, className: 'text-emerald-600 dark:text-emerald-400' },
};

export function OutlinePanel() {
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const filePath = useEditorStore((s) => s.tabs.find((t) => t.id === s.activeTabId)?.filePath ?? '');
  const fileName = useEditorStore((s) => s.tabs.find((t) => t.id === s.activeTabId)?.fileName ?? '');
  const language = useEditorStore((s) => s.tabs.find((t) => t.id === s.activeTabId)?.language ?? '');
  const content = useEditorStore((s) => s.tabs.find((t) => t.id === s.activeTabId)?.content ?? '');
  const isLoading = useEditorStore((s) => s.tabs.find((t) => t.id === s.activeTabId)?.isLoading ?? false);
  const cursorLine = useEditorStore((s) => s.tabs.find((t) => t.id === s.activeTabId)?.cursorLine ?? 0);
  const setOutlineVisible = useLayoutStore((s) => s.setOutlineVisible);

  const [query, setQuery] = useState('');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

  // Reset filter/collapse state when switching files
  useEffect(() => {
    setQuery('');
    setCollapsedIds(new Set());
  }, [activeTabId]);

  const deferredContent = useDeferredValue(content);

  const symbols = useMemo(() => {
    if (!fileName) return [];
    return extractOutline(deferredContent, language || detectLanguage(fileName));
  }, [deferredContent, language, fileName]);

  const symbolCount = useMemo(() => countOutlineSymbols(symbols), [symbols]);
  const flatSymbols = useMemo(() => flattenOutline(symbols), [symbols]);

  const trimmedQuery = query.trim();
  const visibleTree = useMemo(
    () => (trimmedQuery ? filterOutline(symbols, trimmedQuery) : symbols),
    [symbols, trimmedQuery]
  );

  // Symbol whose line most recently precedes the cursor
  const activeSymbolId = useMemo(() => {
    let bestId: string | null = null;
    let bestLine = -1;
    for (const symbol of flatSymbols) {
      if (symbol.line <= cursorLine && symbol.line >= bestLine) {
        bestLine = symbol.line;
        bestId = symbol.id;
      }
    }
    return bestId;
  }, [flatSymbols, cursorLine]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderNodes = (nodes: OutlineSymbol[], depth: number): ReactNode =>
    nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isCollapsed = !trimmedQuery && collapsedIds.has(node.id);
      const isActive = node.id === activeSymbolId;
      const { icon: Icon, className: tone } = KIND_ICONS[node.kind] ?? KIND_ICONS.variable;

      return (
        <div key={node.id}>
          <div
            role="treeitem"
            aria-level={depth + 1}
            aria-expanded={hasChildren ? !isCollapsed : undefined}
            aria-selected={isActive}
            tabIndex={0}
            title={node.detail ? `${node.name} ${node.detail}` : node.name}
            onClick={() => revealInEditor(node.line, node.column)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                revealInEditor(node.line, node.column);
              } else if (e.key === 'ArrowRight' && hasChildren && isCollapsed) {
                e.preventDefault();
                toggleCollapse(node.id);
              } else if (e.key === 'ArrowLeft' && hasChildren && !isCollapsed) {
                e.preventDefault();
                toggleCollapse(node.id);
              }
            }}
            className={cn(
              'group flex items-center gap-1.5 min-h-[26px] py-1 pr-2 rounded-md cursor-pointer select-none outline-none transition-colors duration-100',
              'focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring/40',
              isActive
                ? 'bg-primary/[0.09] text-foreground ring-1 ring-inset ring-primary/25'
                : 'text-foreground/80 hover:bg-accent/45 hover:text-foreground'
            )}
            style={{ paddingLeft: `${depth * 14 + 8}px` }}
          >
            {hasChildren ? (
              <button
                type="button"
                aria-label={isCollapsed ? `Expand ${node.name}` : `Collapse ${node.name}`}
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCollapse(node.id);
                }}
                className="grid h-4 w-4 shrink-0 place-items-center rounded text-muted-foreground/70 transition-colors hover:bg-accent hover:text-foreground"
              >
                <ChevronRight
                  className={cn(
                    'w-3 h-3 transition-transform duration-150',
                    !isCollapsed && 'rotate-90'
                  )}
                />
              </button>
            ) : (
              <span className="w-4 shrink-0" />
            )}
            <Icon className={cn('w-3.5 h-3.5 shrink-0', tone)} strokeWidth={1.8} />
            <span className="flex-1 truncate text-xs tracking-[-0.003em]">{node.name}</span>
            <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground/40 transition-colors group-hover:text-muted-foreground/70">
              {node.line + 1}
            </span>
          </div>
          {hasChildren && !isCollapsed && (
            <div role="group">{renderNodes(node.children, depth + 1)}</div>
          )}
        </div>
      );
    });

  const hasFile = Boolean(filePath);
  const hasSymbols = symbolCount > 0;
  const hasVisibleSymbols = visibleTree.length > 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className="flex h-10 shrink-0 items-center justify-between px-4 border-b border-border/50">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70">
            Outline
          </span>
          {hasSymbols && (
            <span
              className="rounded-full border border-border/40 bg-secondary/60 px-1.5 text-[10px] leading-[16px] tabular-nums text-muted-foreground/70"
              title={`${symbolCount} symbol${symbolCount === 1 ? '' : 's'}`}
            >
              {symbolCount}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setOutlineVisible(false)}
          title="Hide Outline"
          aria-label="Hide Outline"
          className="grid h-7 w-7 -mr-1.5 place-items-center rounded-md text-muted-foreground/80 transition-colors hover:bg-accent hover:text-foreground active:scale-90"
        >
          <PanelRightClose className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Filter */}
      {hasSymbols && (
        <div className="shrink-0 px-3 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/60" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.stopPropagation();
                  setQuery('');
                }
              }}
              placeholder="Filter symbols..."
              aria-label="Filter outline symbols"
              spellCheck={false}
              autoComplete="off"
              className="h-8 border-border bg-background/60 pl-8 pr-7 text-xs"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-1.5 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                aria-label="Clear filter"
                title="Clear (Esc)"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex h-full flex-col items-center justify-center gap-2.5 px-6 text-center text-muted-foreground">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary/20 border-t-primary" />
            <span className="text-[11px]">Loading file...</span>
          </div>
        ) : !hasFile ? (
          <OutlineEmpty
            icon={ListTree}
            title="No file open"
            hint="Open a file to see its symbols here"
          />
        ) : !hasSymbols ? (
          <OutlineEmpty
            icon={ListTree}
            title="No symbols found"
            hint="This file has no outline symbols"
          />
        ) : !hasVisibleSymbols ? (
          <div className="flex h-full flex-col items-center justify-center gap-2.5 px-6 text-center text-muted-foreground">
            <div className="grid h-11 w-11 place-items-center rounded-2xl border border-border/60 bg-secondary/40">
              <ListFilter className="h-4 w-4 opacity-60" strokeWidth={1.65} />
            </div>
            <p className="text-xs font-medium text-foreground/80">No matching symbols</p>
            <p className="max-w-[190px] break-words text-[11px] leading-relaxed text-muted-foreground/60">
              Nothing matches “{trimmedQuery}”
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="mt-0.5 cursor-pointer text-[11px] font-medium text-primary hover:text-primary/80"
            >
              Clear filter
            </button>
          </div>
        ) : (
          <div role="tree" aria-label="Outline" className="px-1.5 pb-3 pt-0.5">
            {renderNodes(visibleTree, 0)}
          </div>
        )}
      </div>
    </div>
  );
}

function OutlineEmpty({
  icon: Icon,
  title,
  hint,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-muted-foreground">
      <div className="grid h-11 w-11 place-items-center rounded-2xl border border-border/60 bg-secondary/40">
        <Icon className="h-4 w-4 opacity-60" strokeWidth={1.65} />
      </div>
      <p className="text-xs font-medium text-foreground/80">{title}</p>
      <p className="max-w-[190px] text-[11px] leading-relaxed text-muted-foreground/60">{hint}</p>
    </div>
  );
}
