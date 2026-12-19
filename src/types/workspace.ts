export interface Workspace {
  id: string;
  name: string;
  connectionId?: string;
  rootPath?: string;
  recentFiles: string[];
  settings: Record<string, unknown>;
  lastOpened?: string;
  createdAt?: string;
}

export type BottomPanelTab = 'problems' | 'terminal';

export interface LayoutState {
  sidebarWidth: number;
  sidebarVisible: boolean;
  terminalHeight: number;
  terminalVisible: boolean;
  activityBarWidth: number;
  activityBarVisible: boolean;
  panelHeight: number;
  panelVisible: boolean;
  activePanel: number;
  /** Right-hand Outline panel inside the editor area. */
  outlineVisible: boolean;
  outlineWidth: number;
  /** Active tab in the bottom panel (Problems or Terminal). */
  bottomPanelTab: BottomPanelTab;
}

export const defaultLayoutState: LayoutState = {
  sidebarWidth: 250,
  sidebarVisible: true,
  terminalHeight: 200,
  terminalVisible: true,
  activityBarWidth: 48,
  activityBarVisible: true,
  panelHeight: 200,
  panelVisible: false,
  activePanel: 0,
  outlineVisible: true,
  outlineWidth: 270,
  bottomPanelTab: 'terminal',
};

export const LayoutConstraints = {
  minSidebarWidth: 150,
  maxSidebarWidth: 600,
  minTerminalHeight: 100,
  maxTerminalHeight: 600,
  minOutlineWidth: 190,
  maxOutlineWidth: 420,
} as const;
