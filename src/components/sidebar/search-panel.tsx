import { Search, File, Loader2, X, ChevronRight, ChevronDown } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useFileExplorerStore } from '@/stores/file-explorer-store';
import { useConnectionStore } from '@/stores/connection-store';
import { useEditorStore } from '@/stores/editor-store';
import { useState, useEffect, useRef, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { cn } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';

interface SearchResult {
  path: string;
  lineNumber: number;
  lineContent: string;
  matchStart: number;
  matchEnd: number;
}

interface FileSearchResult {
  path: string;
  fileName: string;
  matches: SearchResult[];
}

export function SearchPanel() {
  const currentPath = useFileExplorerStore((s) => s.currentPath);
  const connectionState = useConnectionStore((s) => s.connectionState);
  const openRemoteFile = useEditorStore((s) => s.openRemoteFile);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FileSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [expandedFiles, setExpandedFiles] = useState<Set<string>>(new Set());
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [totalMatches, setTotalMatches] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  // Debounced search
  const performSearch = useCallback(async (searchQuery: string) => {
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

      // Auto-expand first few files
      const total = searchResults.reduce((sum, f) => sum + f.matches.length, 0);
      setTotalMatches(total);
      setResults(searchResults);

      // Expand first 3 files by default
      const filesToExpand = new Set(searchResults.slice(0, 3).map(r => r.path));
      setExpandedFiles(filesToExpand);
    } catch (error) {
      console.error('Search failed:', error);
      setResults([]);
      setTotalMatches(0);
    } finally {
      setIsSearching(false);
    }
  }, [currentPath, connectionState?.status]);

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
      setResults([]);
      setTotalMatches(0);
      setIsSearching(false);
    }

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [query, performSearch]);

  // Reset selection when results change
  useEffect(() => {
    setSelectedIndex(-1);
  }, [results]);

  const toggleFileExpand = (path: string) => {
    setExpandedFiles(prev => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const handleMatchClick = (result: SearchResult) => {
    // Open file and navigate to line
    openRemoteFile(result.path, '', result.lineNumber);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (results.length === 0) return;

    // Flatten all matches for navigation
    const allMatches: { filePath: string; match: SearchResult }[] = [];
    results.forEach(file => {
      if (expandedFiles.has(file.path)) {
        file.matches.forEach(match => {
          allMatches.push({ filePath: file.path, match });
        });
      }
    });

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % Math.max(allMatches.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + Math.max(allMatches.length, 1)) % Math.max(allMatches.length, 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedIndex >= 0 && selectedIndex < allMatches.length) {
        const { match } = allMatches[selectedIndex];
        handleMatchClick(match);
      }
    } else if (e.key === 'Escape') {
      setQuery('');
      setResults([]);
      inputRef.current?.focus();
    }
  };

  const clearSearch = () => {
    setQuery('');
    setResults([]);
    setTotalMatches(0);
    inputRef.current?.focus();
  };

  // Highlight matched text in line
  const renderHighlightedLine = (line: string, matchStart: number, matchEnd: number) => {
    const before = line.slice(0, matchStart);
    const match = line.slice(matchStart, matchEnd);
    const after = line.slice(matchEnd);

    return (
      <>
        <span className="text-muted-foreground">{before}</span>
        <span className="bg-yellow-500/30 text-yellow-200 px-0.5 rounded">{match}</span>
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
      <div className="px-4 py-2 shrink-0">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Search
        </span>
      </div>

      <div className="px-3 pb-2 shrink-0">
        <div className="relative">
          <Input
            ref={inputRef}
            placeholder={isConnected ? "Search in files..." : "Connect to search"}
            className="h-7 text-xs bg-background border-border pr-8"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={!isConnected}
          />
          {query && !isSearching && (
            <button
              onClick={clearSearch}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          )}
          {isSearching && (
            <div className="absolute right-2 top-1/2 -translate-y-1/2">
              <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      </div>

      {!isConnected && (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <Search className="w-8 h-8 opacity-50" />
          <p className="text-xs">Connect to a server to search</p>
        </div>
      )}

      {isConnected && !query && (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <Search className="w-8 h-8 opacity-50" />
          <p className="text-xs">Search in files for text</p>
        </div>
      )}

      {isConnected && query && !isSearching && results.length === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <Search className="w-8 h-8 opacity-50" />
          <p className="text-xs">No results found for "{query}"</p>
        </div>
      )}

      {results.length > 0 && (
        <ScrollArea className="flex-1 h-0" ref={resultsRef}>
          <div className="px-2 py-1">
            <div className="text-xs text-muted-foreground px-2 py-1 mb-1">
              {totalMatches} result{totalMatches !== 1 ? 's' : ''} in {results.length} file{results.length !== 1 ? 's' : ''}
            </div>
            {results.map((file) => {
              const isExpanded = expandedFiles.has(file.path);
              return (
                <div key={file.path} className="mb-1">
                  {/* File header */}
                  <div
                    className={cn(
                      'flex items-center gap-1 px-2 py-1 rounded cursor-pointer hover:bg-accent/50 transition-colors'
                    )}
                    onClick={() => toggleFileExpand(file.path)}
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-3 h-3 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="w-3 h-3 shrink-0 text-muted-foreground" />
                    )}
                    <File className="w-4 h-4 shrink-0 text-muted-foreground" />
                    <span className="text-sm truncate flex-1">{file.fileName}</span>
                    <span className="text-xs text-muted-foreground shrink-0">
                      {file.matches.length}
                    </span>
                  </div>

                  {/* File path */}
                  <div
                    className="text-xs text-muted-foreground px-2 pb-1 ml-4 cursor-pointer hover:text-foreground truncate"
                    onClick={() => openRemoteFile(file.path, file.fileName)}
                    title={file.path}
                  >
                    {getRelativePath(file.path)}
                  </div>

                  {/* Matches */}
                  {isExpanded && (
                    <div className="ml-4">
                      {file.matches.map((match, idx) => (
                        <div
                          key={`${match.path}-${match.lineNumber}-${idx}`}
                          className={cn(
                            'flex items-start gap-2 px-2 py-1 rounded cursor-pointer transition-colors text-xs',
                            'hover:bg-accent/50'
                          )}
                          onClick={() => handleMatchClick(match)}
                        >
                          <span className="text-muted-foreground shrink-0 w-8 text-right tabular-nums">
                            {match.lineNumber}
                          </span>
                          <pre className="flex-1 truncate font-mono overflow-hidden">
                            {renderHighlightedLine(
                              match.lineContent,
                              match.matchStart,
                              match.matchEnd
                            )}
                          </pre>
                        </div>
                      ))}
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
