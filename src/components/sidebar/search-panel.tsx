import { Search, Loader2, X, ChevronRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { FileTypeIcon } from '@/components/common/file-type-icon';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useConnectionStore } from '@/stores/connection-store';
import { useEditorStore } from '@/stores/editor-store';
import { useSearchStore } from '@/stores/search-store';
import { useEffect, useRef, useCallback, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { cn } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { FileSearchResult, SearchResult } from '@/stores/search-store';

export function SearchPanel() {
  const currentPath = useFileExplorerStore((s) => s.currentPath);
  const connectionState = useConnectionStore((s) => s.connectionState);
  const openRemoteFile = useEditorStore((s) => s.openRemoteFile);

  const {
    query,
    results,
    isSearching,
    expandedFiles,
    selectedIndex,
    totalMatches,
    setQuery,
    setResults,
    setIsSearching,
    toggleFileExpand,
    setSelectedIndex,
    setTotalMatches,
    setSearchHighlight,
  } = useSearchStore();

  const inputRef = useRef<HTMLInputElement>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchSeqRef = useRef(0);
  const resultsRef = useRef<HTMLDivElement>(null);

  // Debounced search with a sequence guard so stale responses never overwrite newer ones.
  const performSearch = useCallback(async (searchQuery: string) => {
    const seq = ++searchSeqRef.current;

    if (!searchQuery.trim() || !currentPath || connectionState?.status !== 'connected') {
      setResults([]);
      setTotalMatches(0);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    try {
      const searchResults = await invoke<FileSearchResult[]>('search_files', {
        rootPath: currentPath,
        query: searchQuery.trim(),
        caseSensitive: false,
        wholeWord: false,
        useRegex: false,
      });

      if (seq !== searchSeqRef.current) return;

      const total = searchResults.reduce((sum, f) => sum + f.matches.length, 0);
      setTotalMatches(total);
      setResults(searchResults);
    } catch (error) {
      if (seq !== searchSeqRef.current) return;
      console.error('Search failed:', error);
      setResults([]);
      setTotalMatches(0);
    } finally {
      if (seq === searchSeqRef.current) setIsSearching(false);
    }
  }, [currentPath, connectionState?.status, setResults, setTotalMatches, setIsSearching]);

  // Debounce search input
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (query.trim()) {
      setIsSearching(true);
      searchTimeoutRef.current = setTimeout(() => {
        performSearch(query);
      }, 300);
    } else {
      // Invalidate any in-flight request for an older query
      searchSeqRef.current++;
      setResults([]);
      setTotalMatches(0);
      setIsSearching(false);
    }

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [query, performSearch, setResults, setTotalMatches, setIsSearching]);

  // Flatten visible matches (expanded files only) for keyboard navigation
  const flatMatches = useMemo(() => {
    const flat: { filePath: string; match: SearchResult }[] = [];
    for (const file of results) {
      if (!expandedFiles.has(file.path)) continue;
      for (const match of file.matches) {
        flat.push({ filePath: file.path, match });
      }
    }
    return flat;
  }, [results, expandedFiles]);

  // First global match index for each file
  const fileStartIndex = useMemo(() => {
    const map = new Map<string, number>();
    let i = 0;
    for (const file of results) {
      map.set(file.path, i);
      if (expandedFiles.has(file.path)) i += file.matches.length;
    }
    return map;
  }, [results, expandedFiles]);

  // Keep the selected match in view
  useEffect(() => {
    if (selectedIndex < 0) return;
    resultsRef.current
      ?.querySelector(`[data-match-index="${selectedIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  // Extract file name from path
  const getFileName = (path: string): string => {
    const parts = path.split('/');
    return parts[parts.length - 1] || path;
  };

  const handleMatchClick = async (match: { path: string; lineNumber: number }) => {
    // Open the file first
    await openRemoteFile(match.path, getFileName(match.path), match.lineNumber);

    // Find the tab id and set highlight
    // Small delay to ensure tab is created/found
    setTimeout(() => {
      const tabs = useEditorStore.getState().tabs;
      const tab = tabs.find(t => t.filePath === match.path);
      if (tab) {
        setSearchHighlight({ tabId: tab.id, lineNumber: match.lineNumber });
      }
    }, 50);
  };

  const moveSelection = (delta: number) => {
    if (flatMatches.length === 0) return;
    const from = selectedIndex < 0 ? (delta > 0 ? -1 : 0) : selectedIndex;
    const next = Math.min(flatMatches.length - 1, Math.max(0, from + delta));
    setSelectedIndex(next);
  };

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveSelection(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveSelection(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const targetIndex = selectedIndex >= 0 ? selectedIndex : 0;
      const target = flatMatches[targetIndex];
      if (target) {
        setSelectedIndex(targetIndex);
        handleMatchClick(target.match);
      }
    } else if (e.key === 'Escape') {
      if (query) {
        e.preventDefault();
        clearSearch();
      }
    }
  };

  const clearSearch = () => {
    setQuery('');
    setResults([]);
    setTotalMatches(0);
    setSelectedIndex(-1);
    inputRef.current?.focus();
  };

  const handleToggleFile = (path: string) => {
    toggleFileExpand(path);
    setSelectedIndex(-1);
  };

  // Highlight matched text in line
  const renderHighlightedLine = (line: string, matchStart: number, matchEnd: number) => {
    const before = line.slice(0, matchStart);
    const match = line.slice(matchStart, matchEnd);
    const after = line.slice(matchEnd);

    return (
      <>
        <span className="text-muted-foreground">{before}</span>
        <span className="bg-primary/25 text-foreground px-0.5 rounded-[3px] font-medium">{match}</span>
        <span className="text-muted-foreground">{after}</span>
      </>
    );
  };

  // Get relative path from currentPath
  const getRelativePath = (fullPath: string): string => {
    if (currentPath && fullPath.startsWith(currentPath)) {
      const relative = fullPath.slice(currentPath.length);
      return relative.startsWith('/') ? relative.slice(1) : relative;
    }
    return fullPath;
  };

  const isConnected = connectionState?.status === 'connected' && currentPath;

  return (
    <div className="flex flex-col h-full select-none">
      <div className="flex h-10 shrink-0 items-center px-4 border-b border-border/50">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70">
          Search
        </span>
      </div>

      <div className="px-3 py-2.5 shrink-0">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground/60 pointer-events-none" />
          <Input
            ref={inputRef}
            placeholder={isConnected ? 'Search in files...' : 'Connect to search'}
            className="h-9 text-[13px] bg-background/60 border-border pl-8 pr-8"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={!isConnected}
            spellCheck={false}
            autoComplete="off"
            aria-label="Search in files"
          />
          {query && !isSearching && (
            <button
              type="button"
              onClick={clearSearch}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 grid h-6 w-6 place-items-center rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              aria-label="Clear search"
              title="Clear (Esc)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          {isSearching && (
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
            </div>
          )}
        </div>
      </div>

      {!isConnected && (
        <SearchEmptyState
          title="Not connected"
          hint="Connect to a server to search across files"
        />
      )}

      {isConnected && !query && (
        <SearchEmptyState
          title="Search in files"
          hint="Find text across files in the current folder"
        />
      )}

      {isConnected && query && !isSearching && results.length === 0 && (
        <SearchEmptyState
          title="No results found"
          hint={`Nothing matched “${query.trim()}”`}
        />
      )}

      {results.length > 0 && (
        <ScrollArea className="flex-1 h-0">
          <div ref={resultsRef} className="px-2 pb-3">
            <div className="flex items-center justify-between px-2.5 py-2 mb-0.5">
              <span className="text-[11px] tracking-[-0.005em] text-muted-foreground">
                {totalMatches} result{totalMatches !== 1 ? 's' : ''} in {results.length} file{results.length !== 1 ? 's' : ''}
              </span>
            </div>
            {results.map((file) => {
              const isExpanded = expandedFiles.has(file.path);
              const startIndex = fileStartIndex.get(file.path) ?? 0;
              return (
                <div key={file.path} className="mb-1.5">
                  {/* File header */}
                  <button
                    type="button"
                    className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer hover:bg-accent/50 transition-colors text-left"
                    onClick={() => handleToggleFile(file.path)}
                    aria-expanded={isExpanded}
                  >
                    <ChevronRight
                      className={cn(
                        'w-3 h-3 shrink-0 text-muted-foreground/70 transition-transform duration-150',
                        isExpanded && 'rotate-90'
                      )}
                    />
                    <FileTypeIcon fileName={file.fileName} size={14} />
                    <span className="text-[12.5px] font-medium tracking-[-0.005em] truncate flex-1">{file.fileName}</span>
                    <span className="text-[10px] tabular-nums text-muted-foreground bg-secondary/70 border border-border/40 rounded-full px-1.5 leading-[16px] shrink-0">
                      {file.matches.length}
                    </span>
                  </button>

                  {/* File path */}
                  <button
                    type="button"
                    className="block w-full text-left text-[11px] text-muted-foreground/65 pl-[46px] pr-2.5 pb-1.5 cursor-pointer hover:text-foreground truncate transition-colors font-mono tracking-[-0.01em]"
                    onClick={() => openRemoteFile(file.path, file.fileName)}
                    title={file.path}
                  >
                    {getRelativePath(file.path)}
                  </button>

                  {/* Matches */}
                  {isExpanded && (
                    <div className="ml-3 mt-0.5 space-y-0.5">
                      {file.matches.map((match, idx) => {
                        const globalIndex = startIndex + idx;
                        const isSelected = selectedIndex === globalIndex;
                        return (
                          <div
                            key={`${match.path}-${match.lineNumber}-${idx}`}
                            data-match-index={globalIndex}
                            className={cn(
                              'flex items-start gap-2.5 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors text-[11px] leading-[1.45]',
                              isSelected
                                ? 'bg-accent text-accent-foreground shadow-[inset_2px_0_0_var(--primary)]'
                                : 'hover:bg-accent/40'
                            )}
                            onClick={() => {
                              setSelectedIndex(globalIndex);
                              handleMatchClick(match);
                            }}
                            aria-selected={isSelected}
                          >
                            <span className="text-muted-foreground/65 shrink-0 w-8 text-right tabular-nums pt-px">
                              {match.lineNumber}
                            </span>
                            <pre className="flex-1 truncate font-mono overflow-hidden leading-relaxed">
                              {renderHighlightedLine(
                                match.lineContent,
                                match.matchStart,
                                match.matchEnd
                              )}
                            </pre>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}

function SearchEmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground px-6 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl border border-border/60 bg-secondary/40">
        <Search className="w-5 h-5 opacity-60" strokeWidth={1.6} />
      </div>
      <p className="text-xs font-medium text-foreground/80">{title}</p>
      <p className="text-[11px] leading-relaxed text-muted-foreground/60 max-w-[190px] break-words">{hint}</p>
    </div>
  );
}
