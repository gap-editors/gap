import { create } from 'zustand';

export interface SearchResult {
  path: string;
  lineNumber: number;
  lineContent: string;
  matchStart: number;
  matchEnd: number;
}

export interface FileSearchResult {
  path: string;
  fileName: string;
  matches: SearchResult[];
}

interface SearchHighlight {
  tabId: string;
  lineNumber: number;
}

interface SearchStore {
  query: string;
  results: FileSearchResult[];
  isSearching: boolean;
  expandedFiles: Set<string>;
  selectedIndex: number;
  totalMatches: number;
  searchHighlight: SearchHighlight | null;

  setQuery: (query: string) => void;
  setResults: (results: FileSearchResult[]) => void;
  setIsSearching: (isSearching: boolean) => void;
  toggleFileExpand: (path: string) => void;
  setExpandedFiles: (files: Set<string>) => void;
  setSelectedIndex: (index: number) => void;
  setTotalMatches: (count: number) => void;
  setSearchHighlight: (highlight: SearchHighlight | null) => void;
  clearSearch: () => void;
}

export const useSearchStore = create<SearchStore>((set) => ({
  query: '',
  results: [],
  isSearching: false,
  expandedFiles: new Set(),
  selectedIndex: -1,
  totalMatches: 0,
  searchHighlight: null,

  setQuery: (query) => set({ query }),

  setResults: (results) => {
    // Auto-expand first 3 files by default
    const filesToExpand = new Set(results.slice(0, 3).map(r => r.path));
    set({
      results,
      expandedFiles: filesToExpand,
      selectedIndex: -1,
    });
  },

  setIsSearching: (isSearching) => set({ isSearching }),

  toggleFileExpand: (path) => {
    set((state) => {
      const next = new Set(state.expandedFiles);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return { expandedFiles: next };
    });
  },

  setExpandedFiles: (files) => set({ expandedFiles: files }),

  setSelectedIndex: (index) => set({ selectedIndex: index }),

  setTotalMatches: (count) => set({ totalMatches: count }),

  setSearchHighlight: (highlight) => set({ searchHighlight: highlight }),

  clearSearch: () => set({
    query: '',
    results: [],
    isSearching: false,
    expandedFiles: new Set(),
    selectedIndex: -1,
    totalMatches: 0,
    searchHighlight: null,
  }),
}));
