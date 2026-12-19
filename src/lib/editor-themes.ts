import type { EditorThemeId } from '@/types/settings';

/**
 * Code editor colour themes.
 *
 * Themes are plain data so they can be shared between the settings UI and the
 * Monaco setup without pulling the editor into the settings bundle. The
 * `gap-*` prefix keeps our definitions from clashing with built-in themes.
 */

export interface EditorThemePreview {
  background: string;
  foreground: string;
  keyword: string;
  string: string;
  function: string;
  comment: string;
  number: string;
  type: string;
}

export interface EditorThemeMeta {
  id: EditorThemeId;
  name: string;
  description: string;
  kind: 'auto' | 'dark' | 'light';
  preview: EditorThemePreview;
  /** Used by the "auto" card to show the light variant next to the dark one. */
  lightPreview?: EditorThemePreview;
}

export interface MonacoThemeDefinition {
  base: 'vs' | 'vs-dark' | 'hc-black' | 'hc-light';
  inherit: boolean;
  rules: Array<{ token: string; foreground?: string; background?: string; fontStyle?: string }>;
  colors: Record<string, string>;
}

// VS Code Dark+ / Light+ token colours, used by the "auto" themes.
const GAP_DARK_PREVIEW: EditorThemePreview = {
  background: '#0c0f15',
  foreground: '#eef0f4',
  keyword: '#569cd6',
  string: '#ce9178',
  function: '#dcdcaa',
  comment: '#6a9955',
  number: '#b5cea8',
  type: '#4ec9b0',
};

const GAP_LIGHT_PREVIEW: EditorThemePreview = {
  background: '#f9fafd',
  foreground: '#181d27',
  keyword: '#0000ff',
  string: '#a31515',
  function: '#795e26',
  comment: '#008000',
  number: '#098658',
  type: '#267f99',
};

export const EDITOR_THEMES: EditorThemeMeta[] = [
  {
    id: 'auto',
    name: 'Auto',
    description: 'Follow app theme',
    kind: 'auto',
    preview: GAP_DARK_PREVIEW,
    lightPreview: GAP_LIGHT_PREVIEW,
  },
  {
    id: 'atom-one-dark',
    name: 'Atom One Dark',
    description: 'Balanced dark palette',
    kind: 'dark',
    preview: {
      background: '#282c34',
      foreground: '#abb2bf',
      keyword: '#c678dd',
      string: '#98c379',
      function: '#61afef',
      comment: '#5c6370',
      number: '#d19a66',
      type: '#e5c07b',
    },
  },
  {
    id: 'atom-one-light',
    name: 'Atom One Light',
    description: 'Soft light palette',
    kind: 'light',
    preview: {
      background: '#fafafa',
      foreground: '#383a42',
      keyword: '#a626a4',
      string: '#50a14f',
      function: '#4078f2',
      comment: '#a0a1a7',
      number: '#986801',
      type: '#c18401',
    },
  },
  {
    id: 'dracula',
    name: 'Dracula',
    description: 'Vivid dark palette',
    kind: 'dark',
    preview: {
      background: '#282a36',
      foreground: '#f8f8f2',
      keyword: '#ff79c6',
      string: '#f1fa8c',
      function: '#50fa7b',
      comment: '#6272a4',
      number: '#bd93f9',
      type: '#8be9fd',
    },
  },
];

const THEME_NAME_MAP: Record<string, string> = {
  'atom-one-dark': 'gap-atom-one-dark',
  'atom-one-light': 'gap-atom-one-light',
  dracula: 'gap-dracula',
};

/** Resolve the Monaco theme name for a setting value and effective app theme. */
export function resolveMonacoTheme(
  theme: EditorThemeId | string | undefined,
  effectiveTheme: 'dark' | 'light'
): string {
  const explicit = THEME_NAME_MAP[theme ?? 'auto'];
  if (explicit) return explicit;
  return effectiveTheme === 'dark' ? 'gap-dark' : 'gap-light';
}

/** Effective code theme (auto resolved against the active app theme). */
export function resolveEditorThemeId(
  theme: EditorThemeId | string | undefined,
  effectiveTheme: 'dark' | 'light'
): 'gap-dark' | 'gap-light' | 'atom-one-dark' | 'atom-one-light' | 'dracula' {
  const explicit = theme ?? 'auto';
  if (explicit === 'atom-one-dark' || explicit === 'atom-one-light' || explicit === 'dracula') {
    return explicit;
  }
  return effectiveTheme === 'dark' ? 'gap-dark' : 'gap-light';
}

export const EDITOR_THEME_DEFINITIONS: Record<string, MonacoThemeDefinition> = {
  'gap-dark': {
    base: 'vs-dark',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#0c0f15',
      'editor.foreground': '#eef0f4',
      'minimap.background': '#131a24',
      'minimapSlider.background': '#26304299',
      'minimapSlider.hoverBackground': '#33415abb',
      'minimapSlider.activeBackground': '#41526fcc',
      'editorGutter.background': '#0c0f15',
      'editorLineNumber.foreground': '#4f586b',
      'editorLineNumber.activeForeground': '#eef0f4',
      'editor.lineHighlightBackground': '#131824',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#2b4a7a99',
      'editor.inactiveSelectionBackground': '#22314d80',
      'editorCursor.foreground': '#7aa2ff',
      'editorIndentGuide.background': '#1d2434',
      'editorIndentGuide.background1': '#1d2434',
      'editorIndentGuide.activeBackground': '#3a465e',
      'editorIndentGuide.activeBackground1': '#3a465e',
      'editorWhitespace.foreground': '#1f2738',
      'editorWidget.background': '#151921',
      'editorWidget.border': '#2a3140',
      'editorSuggestWidget.background': '#151921',
      'editorSuggestWidget.border': '#2a3140',
      'editorSuggestWidget.selectedBackground': '#1f2937',
      'editorSuggestWidget.highlightForeground': '#7aa2ff',
      'editorHoverWidget.background': '#151921',
      'editorHoverWidget.border': '#2a3140',
      'editorBracketMatch.background': '#2b4a7a44',
      'editorBracketMatch.border': '#3f5f92',
      'scrollbarSlider.background': '#3d475a66',
      'scrollbarSlider.hoverBackground': '#4a567099',
      'scrollbarSlider.activeBackground': '#5a6887bb',
    },
  },
  'gap-light': {
    base: 'vs',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#f9fafd',
      'editor.foreground': '#181d27',
      'minimap.background': '#eceff5',
      'minimapSlider.background': '#c3ccdb99',
      'minimapSlider.hoverBackground': '#b0bccfbb',
      'minimapSlider.activeBackground': '#98a7bfcc',
      'editorGutter.background': '#f9fafd',
      'editorLineNumber.foreground': '#a3a9b5',
      'editorLineNumber.activeForeground': '#181d27',
      'editor.lineHighlightBackground': '#f0f2f7',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#bcd2f5aa',
      'editor.inactiveSelectionBackground': '#d7e3f8aa',
      'editorCursor.foreground': '#3b6fdb',
      'editorIndentGuide.background': '#e6e9f0',
      'editorIndentGuide.background1': '#e6e9f0',
      'editorIndentGuide.activeBackground': '#b9c2d2',
      'editorIndentGuide.activeBackground1': '#b9c2d2',
      'editorWhitespace.foreground': '#d9dde6',
      'editorWidget.background': '#ffffff',
      'editorWidget.border': '#d9dde6',
      'editorSuggestWidget.background': '#ffffff',
      'editorSuggestWidget.border': '#d9dde6',
      'editorSuggestWidget.selectedBackground': '#eef2fa',
      'editorSuggestWidget.highlightForeground': '#2f62c4',
      'editorHoverWidget.background': '#ffffff',
      'editorHoverWidget.border': '#d9dde6',
      'editorBracketMatch.background': '#bcd2f544',
      'editorBracketMatch.border': '#7c9ad6',
      'scrollbarSlider.background': '#9aa3b566',
      'scrollbarSlider.hoverBackground': '#7f899e99',
      'scrollbarSlider.activeBackground': '#667088bb',
    },
  },
  'gap-atom-one-dark': {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '5c6370', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'c678dd' },
      { token: 'keyword.operator', foreground: '56b6c2' },
      { token: 'operator', foreground: '56b6c2' },
      { token: 'string', foreground: '98c379' },
      { token: 'string.escape', foreground: '56b6c2' },
      { token: 'number', foreground: 'd19a66' },
      { token: 'constant', foreground: 'd19a66' },
      { token: 'constant.numeric', foreground: 'd19a66' },
      { token: 'regexp', foreground: '56b6c2' },
      { token: 'type', foreground: 'e5c07b' },
      { token: 'type.identifier', foreground: 'e5c07b' },
      { token: 'class', foreground: 'e5c07b' },
      { token: 'namespace', foreground: 'e5c07b' },
      { token: 'function', foreground: '61afef' },
      { token: 'entity.name.function', foreground: '61afef' },
      { token: 'support.function', foreground: '61afef' },
      { token: 'variable', foreground: 'e06c75' },
      { token: 'variable.predefined', foreground: 'e5c07b' },
      { token: 'tag', foreground: 'e06c75' },
      { token: 'attribute.name', foreground: 'd19a66' },
      { token: 'attribute.value', foreground: '98c379' },
      { token: 'meta', foreground: 'c678dd' },
      { token: 'annotation', foreground: 'd19a66' },
      { token: 'delimiter', foreground: 'abb2bf' },
      { token: 'delimiter.bracket', foreground: 'abb2bf' },
      { token: 'enumMember', foreground: 'd19a66' },
      { token: 'parameter', foreground: 'abb2bf' },
      { token: 'property', foreground: 'e06c75' },
      { token: 'typeParameter', foreground: 'e5c07b' },
      { token: 'decorator', foreground: 'e5c07b' },
      { token: 'label', foreground: '61afef' },
      { token: 'method', foreground: '61afef' },
    ],
    colors: {
      'editor.background': '#282c34',
      'editor.foreground': '#abb2bf',
      'minimap.background': '#21252b',
      'minimapSlider.background': '#3a415080',
      'minimapSlider.hoverBackground': '#4a5364aa',
      'minimapSlider.activeBackground': '#5a6578bb',
      'editorGutter.background': '#282c34',
      'editorLineNumber.foreground': '#495162',
      'editorLineNumber.activeForeground': '#abb2bf',
      'editor.lineHighlightBackground': '#2c313c',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#3e4451',
      'editor.inactiveSelectionBackground': '#3a3f4b',
      'editorCursor.foreground': '#528bff',
      'editorIndentGuide.background': '#3b4048',
      'editorIndentGuide.background1': '#3b4048',
      'editorIndentGuide.activeBackground': '#5c6370',
      'editorIndentGuide.activeBackground1': '#5c6370',
      'editorWhitespace.foreground': '#3b4048',
      'editorWidget.background': '#21252b',
      'editorWidget.border': '#181a1f',
      'editorSuggestWidget.background': '#21252b',
      'editorSuggestWidget.border': '#181a1f',
      'editorSuggestWidget.selectedBackground': '#2c313a',
      'editorSuggestWidget.highlightForeground': '#d7dae0',
      'editorHoverWidget.background': '#21252b',
      'editorHoverWidget.border': '#181a1f',
      'editorBracketMatch.background': '#3a3f4b66',
      'editorBracketMatch.border': '#565c64',
      'scrollbarSlider.background': '#4e566666',
      'scrollbarSlider.hoverBackground': '#5a6378aa',
      'scrollbarSlider.activeBackground': '#6b768fbb',
    },
  },
  'gap-atom-one-light': {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: 'a0a1a7', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'a626a4' },
      { token: 'keyword.operator', foreground: '0184bc' },
      { token: 'operator', foreground: '0184bc' },
      { token: 'string', foreground: '50a14f' },
      { token: 'string.escape', foreground: '0184bc' },
      { token: 'number', foreground: '986801' },
      { token: 'constant', foreground: '986801' },
      { token: 'constant.numeric', foreground: '986801' },
      { token: 'regexp', foreground: '0184bc' },
      { token: 'type', foreground: 'c18401' },
      { token: 'type.identifier', foreground: 'c18401' },
      { token: 'class', foreground: 'c18401' },
      { token: 'namespace', foreground: 'c18401' },
      { token: 'function', foreground: '4078f2' },
      { token: 'entity.name.function', foreground: '4078f2' },
      { token: 'support.function', foreground: '4078f2' },
      { token: 'variable', foreground: 'e45649' },
      { token: 'variable.predefined', foreground: '986801' },
      { token: 'tag', foreground: 'e45649' },
      { token: 'attribute.name', foreground: '986801' },
      { token: 'attribute.value', foreground: '50a14f' },
      { token: 'meta', foreground: 'a626a4' },
      { token: 'annotation', foreground: '986801' },
      { token: 'delimiter', foreground: '383a42' },
      { token: 'delimiter.bracket', foreground: '383a42' },
      { token: 'enumMember', foreground: '986801' },
      { token: 'parameter', foreground: '383a42' },
      { token: 'property', foreground: 'e45649' },
      { token: 'typeParameter', foreground: 'c18401' },
      { token: 'decorator', foreground: '986801' },
      { token: 'label', foreground: '4078f2' },
      { token: 'method', foreground: '4078f2' },
    ],
    colors: {
      'editor.background': '#fafafa',
      'editor.foreground': '#383a42',
      'minimap.background': '#f0f0f2',
      'minimapSlider.background': '#c9c9ce80',
      'minimapSlider.hoverBackground': '#b9b9c0aa',
      'minimapSlider.activeBackground': '#a8a8b1bb',
      'editorGutter.background': '#fafafa',
      'editorLineNumber.foreground': '#9d9d9f',
      'editorLineNumber.activeForeground': '#383a42',
      'editor.lineHighlightBackground': '#f0f0f2',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#e5e5e6',
      'editor.inactiveSelectionBackground': '#ebebec',
      'editorCursor.foreground': '#526fff',
      'editorIndentGuide.background': '#e5e5e6',
      'editorIndentGuide.background1': '#e5e5e6',
      'editorIndentGuide.activeBackground': '#c7c7c8',
      'editorIndentGuide.activeBackground1': '#c7c7c8',
      'editorWhitespace.foreground': '#e0e0e2',
      'editorWidget.background': '#f5f5f6',
      'editorWidget.border': '#dcdcdd',
      'editorSuggestWidget.background': '#ffffff',
      'editorSuggestWidget.border': '#dcdcdd',
      'editorSuggestWidget.selectedBackground': '#e8e8ea',
      'editorSuggestWidget.highlightForeground': '#4078f2',
      'editorHoverWidget.background': '#ffffff',
      'editorHoverWidget.border': '#dcdcdd',
      'editorBracketMatch.background': '#e5e5e699',
      'editorBracketMatch.border': '#c7c7c8',
      'scrollbarSlider.background': '#c2c3c680',
      'scrollbarSlider.hoverBackground': '#a9aaad99',
      'scrollbarSlider.activeBackground': '#8f9093bb',
    },
  },
  'gap-dracula': {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6272a4', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'ff79c6' },
      { token: 'keyword.operator', foreground: 'ff79c6' },
      { token: 'operator', foreground: 'ff79c6' },
      { token: 'string', foreground: 'f1fa8c' },
      { token: 'string.escape', foreground: 'ffb86c' },
      { token: 'number', foreground: 'bd93f9' },
      { token: 'constant', foreground: 'bd93f9' },
      { token: 'constant.numeric', foreground: 'bd93f9' },
      { token: 'regexp', foreground: 'ff5555' },
      { token: 'type', foreground: '8be9fd' },
      { token: 'type.identifier', foreground: '8be9fd' },
      { token: 'class', foreground: '8be9fd' },
      { token: 'namespace', foreground: '8be9fd' },
      { token: 'function', foreground: '50fa7b' },
      { token: 'entity.name.function', foreground: '50fa7b' },
      { token: 'support.function', foreground: '50fa7b' },
      { token: 'variable', foreground: 'f8f8f2' },
      { token: 'variable.predefined', foreground: 'bd93f9' },
      { token: 'tag', foreground: 'ff79c6' },
      { token: 'attribute.name', foreground: '50fa7b' },
      { token: 'attribute.value', foreground: 'f1fa8c' },
      { token: 'meta', foreground: 'ff79c6' },
      { token: 'annotation', foreground: 'ffb86c' },
      { token: 'delimiter', foreground: 'f8f8f2' },
      { token: 'delimiter.bracket', foreground: 'f8f8f2' },
      { token: 'enumMember', foreground: 'bd93f9' },
      { token: 'parameter', foreground: 'f8f8f2' },
      { token: 'property', foreground: 'f8f8f2' },
      { token: 'typeParameter', foreground: '8be9fd' },
      { token: 'decorator', foreground: 'ffb86c' },
      { token: 'label', foreground: '8be9fd' },
      { token: 'method', foreground: '50fa7b' },
    ],
    colors: {
      'editor.background': '#282a36',
      'editor.foreground': '#f8f8f2',
      'minimap.background': '#1f2029',
      'minimapSlider.background': '#44475a80',
      'minimapSlider.hoverBackground': '#565a75aa',
      'minimapSlider.activeBackground': '#686d8bbb',
      'editorGutter.background': '#282a36',
      'editorLineNumber.foreground': '#6272a4',
      'editorLineNumber.activeForeground': '#f8f8f2',
      'editor.lineHighlightBackground': '#353746',
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': '#44475a',
      'editor.inactiveSelectionBackground': '#3d4052',
      'editorCursor.foreground': '#f8f8f0',
      'editorIndentGuide.background': '#424450',
      'editorIndentGuide.background1': '#424450',
      'editorIndentGuide.activeBackground': '#6272a4',
      'editorIndentGuide.activeBackground1': '#6272a4',
      'editorWhitespace.foreground': '#3d4052',
      'editorWidget.background': '#21222c',
      'editorWidget.border': '#191a21',
      'editorSuggestWidget.background': '#21222c',
      'editorSuggestWidget.border': '#191a21',
      'editorSuggestWidget.selectedBackground': '#44475a',
      'editorSuggestWidget.highlightForeground': '#8be9fd',
      'editorHoverWidget.background': '#21222c',
      'editorHoverWidget.border': '#191a21',
      'editorBracketMatch.background': '#44475a66',
      'editorBracketMatch.border': '#6272a4',
      'scrollbarSlider.background': '#666a8066',
      'scrollbarSlider.hoverBackground': '#7a7f96aa',
      'scrollbarSlider.activeBackground': '#8f94adbb',
    },
  },
};
