export interface EditorTab {
  id: string;
  filePath: string;
  fileName: string;
  content?: string;
  originalContent: string;
  isModified: boolean;
  isLoading: boolean;
  isReadOnly: boolean;
  cursorLine: number;
  cursorColumn: number;
  openedAt?: string;
  lastModified?: string;
  language?: string;
}

export interface EditorState {
  tabs: EditorTab[];
  activeTabId: string | null;
}
