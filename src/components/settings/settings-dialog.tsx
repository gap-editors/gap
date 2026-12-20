import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useSettingsStore } from '@/stores/settings-store';
import { ACCENT_COLOR_PRESETS } from '@/types/settings';
import { EDITOR_THEMES, type EditorThemeMeta, type EditorThemePreview } from '@/lib/editor-themes';
import { LSP_SERVER_PRESETS } from '@/lib/lsp-client';
import { useLspStore, retryLsp } from '@/stores/lsp-store';
import { Moon, Sun, Monitor, Check, Palette, Keyboard, Languages, PenLine, SlidersHorizontal, RefreshCw } from 'lucide-react';
import { cn, isMacPlatform, modKeyLabel } from '@/lib/utils';
import { oklchToRgb } from '@/lib/color';
import { useEffect, useState } from 'react';

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const tabTriggerClass =
  "h-10 flex-none rounded-none px-3.5 text-[13px] font-medium text-muted-foreground hover:text-foreground data-active:text-foreground group-data-horizontal/tabs:after:bottom-[-1px] group-data-horizontal/tabs:after:h-[2px] group-data-horizontal/tabs:after:bg-primary group-data-horizontal/tabs:after:shadow-[0_0_10px_var(--glow)] transition-colors";

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  const {
    settings,
    updateEditorSettings,
    updateThemeSettings,
    updateKeyboardSettings,
    updateLanguageServerSettings,
  } = useSettingsStore();
  const lspStatus = useLspStore((s) => s.status);
  const lspError = useLspStore((s) => s.error);
  const lspLabel = useLspStore((s) => s.serverLabel);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[640px] h-[min(600px,84vh)] bg-card border-border p-0 gap-0 overflow-hidden flex flex-col">
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-border/60 space-y-1.5 shrink-0">
          <DialogTitle className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/12 text-primary ring-1 ring-inset ring-primary/20">
              <SlidersHorizontal className="w-4 h-4" />
            </span>
            Settings
          </DialogTitle>
          <DialogDescription className="pl-[42px] text-xs text-muted-foreground">
            Personalize the editor, appearance and shortcuts.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="editor" className="flex-1 flex flex-col min-h-0 gap-0">
          <TabsList
            variant="line"
            className="w-full justify-start rounded-none border-b border-border/60 bg-transparent px-3 h-auto gap-1 shrink-0"
          >
            <TabsTrigger value="editor" className={tabTriggerClass}>
              <PenLine className="w-3.5 h-3.5" />
              Editor
            </TabsTrigger>
            <TabsTrigger value="theme" className={tabTriggerClass}>
              <Palette className="w-3.5 h-3.5" />
              Theme
            </TabsTrigger>
            <TabsTrigger value="language" className={tabTriggerClass}>
              <Languages className="w-3.5 h-3.5" />
              Language
            </TabsTrigger>
            <TabsTrigger value="keyboard" className={tabTriggerClass}>
              <Keyboard className="w-3.5 h-3.5" />
              Keyboard
            </TabsTrigger>
          </TabsList>

          <TabsContent value="editor" className="flex-1 overflow-y-auto px-6 py-5 mt-0">
            <div className="grid gap-5">
              {/* Typography & layout */}
              <div className="rounded-xl border border-border/60 bg-background/40 p-4 grid gap-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <Label>Font Size</Label>
                    <Select
                      value={String(settings.editor.fontSize)}
                      onValueChange={(v) => updateEditorSettings({ fontSize: parseInt(v ?? '14') })}
                    >
                      <SelectTrigger className="bg-background border-border w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24].map((s) => (
                          <SelectItem key={s} value={String(s)}>{s}px</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid gap-2">
                    <Label>Tab Size</Label>
                    <Select
                      value={String(settings.editor.tabSize)}
                      onValueChange={(v) => updateEditorSettings({ tabSize: parseInt(v ?? '4') })}
                    >
                      <SelectTrigger className="bg-background border-border w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[2, 4, 8].map((s) => (
                          <SelectItem key={s} value={String(s)}>{s} spaces</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid gap-2">
                  <Label>Font Family</Label>
                  <Input
                    value={settings.editor.fontFamily}
                    onChange={(e) => updateEditorSettings({ fontFamily: e.target.value })}
                    spellCheck={false}
                    className="bg-background border-border"
                  />
                </div>
              </div>

              {/* Behaviour */}
              <div className="rounded-xl border border-border/60 bg-background/40 px-4 divide-y divide-border/50">
                <SettingSwitch
                  label="Show Line Numbers"
                  description="Display line numbers in the editor gutter"
                  checked={settings.editor.showLineNumbers}
                  onCheckedChange={(v) => updateEditorSettings({ showLineNumbers: v })}
                />
                <SettingSwitch
                  label="Word Wrap"
                  description="Wrap long lines to fit the editor width"
                  checked={settings.editor.wordWrap}
                  onCheckedChange={(v) => updateEditorSettings({ wordWrap: v })}
                />
                <SettingSwitch
                  label="Use Spaces"
                  description="Insert spaces instead of tabs when pressing Tab"
                  checked={settings.editor.useSpaces}
                  onCheckedChange={(v) => updateEditorSettings({ useSpaces: v })}
                />
                <SettingSwitch
                  label="Auto Save"
                  description="Automatically write modified files after a short delay"
                  checked={settings.editor.autoSave}
                  onCheckedChange={(v) => updateEditorSettings({ autoSave: v })}
                />
                {settings.editor.autoSave && (
                  <div className="flex items-center justify-between py-3 pl-3 animate-in fade-in-0 slide-in-from-top-1 duration-200">
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-px bg-primary/50" />
                      <Label className="text-[13px] font-normal text-muted-foreground">Auto Save Interval</Label>
                    </div>
                    <Select
                      value={String(settings.editor.autoSaveInterval)}
                      onValueChange={(v) => updateEditorSettings({ autoSaveInterval: parseInt(v ?? '2') })}
                    >
                      <SelectTrigger className="h-8 w-24 bg-background border-border">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[1, 2, 3, 5, 10, 15, 30].map((s) => (
                          <SelectItem key={s} value={String(s)}>{s}s</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <SettingSwitch
                  label="Auto Complete Brackets"
                  checked={settings.editor.autoCompleteBrackets}
                  onCheckedChange={(v) => updateEditorSettings({ autoCompleteBrackets: v })}
                />
                <SettingSwitch
                  label="Auto Complete Quotes"
                  checked={settings.editor.autoCompleteQuotes}
                  onCheckedChange={(v) => updateEditorSettings({ autoCompleteQuotes: v })}
                />
                <SettingSwitch
                  label="Auto Indent"
                  checked={settings.editor.autoIndent}
                  onCheckedChange={(v) => updateEditorSettings({ autoIndent: v })}
                />
                <SettingSwitch
                  label="Syntax Highlighting"
                  checked={settings.editor.enableSyntaxHighlighting}
                  onCheckedChange={(v) => updateEditorSettings({ enableSyntaxHighlighting: v })}
                />
                <SettingSwitch
                  label="Show Minimap"
                  description="Render a code overview map on the right edge of the editor"
                  checked={settings.editor.showMinimap ?? true}
                  onCheckedChange={(v) => updateEditorSettings({ showMinimap: v })}
                />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="theme" className="flex-1 overflow-y-auto px-6 py-5 mt-0">
            <div className="grid gap-5">
              {/* Theme Mode — Visual Card Selector */}
              <div className="rounded-xl border border-border/60 bg-background/40 p-4 grid gap-3">
                <div className="space-y-1">
                  <Label className="text-[13px] font-medium">Appearance</Label>
                  <p className="text-[11px] text-muted-foreground/80">Choose how Gap looks on this device</p>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <ThemeModeCard
                    mode="dark"
                    icon={<Moon className="w-4 h-4" />}
                    label="Dark"
                    description="Always dark"
                    selected={settings.theme.themeMode === 'dark'}
                    onClick={() => updateThemeSettings({ themeMode: 'dark' })}
                  />
                  <ThemeModeCard
                    mode="light"
                    icon={<Sun className="w-4 h-4" />}
                    label="Light"
                    description="Always light"
                    selected={settings.theme.themeMode === 'light'}
                    onClick={() => updateThemeSettings({ themeMode: 'light' })}
                  />
                  <ThemeModeCard
                    mode="system"
                    icon={<Monitor className="w-4 h-4" />}
                    label="System"
                    description="Follow OS"
                    selected={settings.theme.themeMode === 'system'}
                    onClick={() => updateThemeSettings({ themeMode: 'system' })}
                  />
                </div>
              </div>

              {/* Code Editor Theme Selector */}
              <div className="rounded-xl border border-border/60 bg-background/40 p-4 grid gap-3">
                <div className="space-y-1">
                  <Label className="text-[13px] font-medium">Editor Theme</Label>
                  <p className="text-[11px] text-muted-foreground/80">Syntax colours for the code editor and terminal</p>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {EDITOR_THEMES.map((theme) => {
                    const selected = (settings.theme.editorTheme ?? 'auto') === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => updateThemeSettings({ editorTheme: theme.id })}
                        className={cn(
                          'group relative flex flex-col gap-2 rounded-xl border-2 p-2.5 text-left transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                          selected
                            ? 'border-primary/70 bg-primary/[0.06] shadow-[0_8px_24px_-18px_var(--glow)]'
                            : 'border-border/70 bg-background/30 hover:border-border hover:bg-accent/40'
                        )}
                      >
                        {selected && (
                          <span className="absolute right-1.5 top-1.5 z-10 grid h-4 w-4 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm animate-in zoom-in-50 fade-in-0 duration-150">
                            <Check className="w-2.5 h-2.5" strokeWidth={3} />
                          </span>
                        )}
                        <ThemePreview theme={theme} />
                        <div className="px-0.5 min-w-0">
                          <div className="text-[12px] font-medium text-foreground truncate">{theme.name}</div>
                          <div className="text-[10px] text-muted-foreground truncate mt-0.5">{theme.description}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent Color Selector */}
              <div className="rounded-xl border border-border/60 bg-background/40 p-4 grid gap-3">
                <div className="space-y-1">
                  <Label className="text-[13px] font-medium">Accent Color</Label>
                  <p className="text-[11px] text-muted-foreground/80">Tints highlights, focus rings and status indicators</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ACCENT_COLOR_PRESETS.map((preset) => {
                    const isSelected = settings.theme.accentColor.toLowerCase() === preset.name.toLowerCase();
                    // For Zinc (gray), use 0 chroma to display actual gray.
                    // rgb() instead of oklch() keeps inline swatches visible on macOS 10.15 WebKit.
                    const bgColor = preset.hue === null
                      ? oklchToRgb(0.55, 0, 0)
                      : oklchToRgb(0.6, 0.17, preset.hue);
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={`${preset.name} accent color`}
                        onClick={() => updateThemeSettings({ accentColor: preset.name.toLowerCase() })}
                        className="group flex flex-col items-center gap-1.5 rounded-lg px-1.5 py-1 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                      >
                        <span
                          className={cn(
                            'grid h-9 w-9 place-items-center rounded-full ring-2 ring-offset-2 ring-offset-card transition-all duration-200',
                            isSelected
                              ? 'ring-primary scale-105'
                              : 'ring-transparent group-hover:ring-muted-foreground/30 group-hover:scale-105'
                          )}
                          style={{ backgroundColor: bgColor }}
                        >
                          {isSelected && (
                            <Check className="w-4 h-4 text-white drop-shadow animate-in zoom-in-50 fade-in-0 duration-150" strokeWidth={3} />
                          )}
                        </span>
                        <span className={cn(
                          'text-[11px] transition-colors',
                          isSelected ? 'text-foreground font-medium' : 'text-muted-foreground group-hover:text-foreground'
                        )}>
                          {preset.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="language" className="flex-1 overflow-y-auto px-6 py-5 mt-0">
            <div className="grid gap-5">
              <div className="rounded-xl border border-border/60 bg-background/40 px-4 divide-y divide-border/50">
                <SettingSwitch
                  label="Enable Language Server (LSP)"
                  description="Optional: connect an external language server for diagnostics, hover, completion and go-to-definition. Off by default."
                  checked={settings.languageServer.enabled}
                  onCheckedChange={(v) => updateLanguageServerSettings({ enabled: v })}
                />
              </div>

              <div
                className={cn(
                  'rounded-xl border border-border/60 bg-background/40 p-4 grid gap-4 transition-opacity duration-200',
                  !settings.languageServer.enabled && 'opacity-60'
                )}
              >
                <div className="grid gap-2">
                  <Label>Server Preset</Label>
                  <Select
                    value={settings.languageServer.preset}
                    onValueChange={(v) => {
                      const preset = LSP_SERVER_PRESETS.find((p) => p.id === v);
                      if (!preset) return;
                      updateLanguageServerSettings({
                        preset: preset.id,
                        command: preset.id === 'custom' ? settings.languageServer.command : preset.command,
                        args: preset.id === 'custom' ? settings.languageServer.args : preset.args,
                      });
                    }}
                  >
                    <SelectTrigger className="bg-background border-border w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LSP_SERVER_PRESETS.map((preset) => (
                        <SelectItem key={preset.id} value={preset.id}>
                          {preset.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] leading-relaxed text-muted-foreground/70">
                    {LSP_SERVER_PRESETS.find((p) => p.id === settings.languageServer.preset)?.description}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-2">
                    <Label htmlFor="lsp-command">Command</Label>
                    <Input
                      id="lsp-command"
                      value={settings.languageServer.command}
                      onChange={(e) => updateLanguageServerSettings({ command: e.target.value, preset: 'custom' })}
                      placeholder="clangd"
                      spellCheck={false}
                      autoComplete="off"
                      className="bg-background border-border font-mono text-xs"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="lsp-args">Arguments</Label>
                    <Input
                      id="lsp-args"
                      value={settings.languageServer.args}
                      onChange={(e) => updateLanguageServerSettings({ args: e.target.value, preset: 'custom' })}
                      placeholder="--stdio"
                      spellCheck={false}
                      autoComplete="off"
                      className="bg-background border-border font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-lg border border-border/60 bg-secondary/30 px-3 py-2.5">
                  <span
                    className={cn(
                      'mt-1 h-1.5 w-1.5 shrink-0 rounded-full',
                      lspStatus === 'ready' && 'bg-emerald-400',
                      lspStatus === 'starting' && 'bg-amber-400 animate-pulse',
                      lspStatus === 'error' && 'bg-red-400',
                      lspStatus === 'unsupported' && 'bg-muted-foreground/40',
                      lspStatus === 'off' && 'bg-muted-foreground/30'
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-foreground">
                        {lspStatus === 'ready'
                          ? 'Connected'
                          : lspStatus === 'starting'
                            ? 'Starting server...'
                            : lspStatus === 'error'
                              ? 'Language server error'
                              : lspStatus === 'unsupported'
                                ? 'Waiting for a local folder'
                                : 'Disabled'}
                      </span>
                      {lspStatus === 'error' && (
                        <button
                          type="button"
                          onClick={retryLsp}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:text-primary/80 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Retry
                        </button>
                      )}
                    </div>
                    <p className="mt-0.5 break-words text-[11px] leading-relaxed text-muted-foreground/75">
                      {lspStatus === 'error'
                        ? lspError
                        : lspStatus === 'ready'
                          ? `${lspLabel} · local folders only`
                          : lspStatus === 'starting'
                            ? lspLabel
                            : lspStatus === 'unsupported'
                              ? lspError
                              : 'External LSP servers run for local folders (Open Local Folder); remote SSH keeps built-in highlighting.'}
                    </p>
                  </div>
                </div>
              </div>

              <p className="px-1 text-[11px] leading-relaxed text-muted-foreground/60">
                Language servers run on this computer for locally opened folders. Install the server first
                (for example <span className="font-mono text-muted-foreground">clangd</span> or{' '}
                <span className="font-mono text-muted-foreground">typescript-language-server</span>).
                Disabled by default so no diagnostics appear unless you opt in. Diagnostics from every file
                are collected in the bottom <span className="text-muted-foreground">Problems</span> tab;
                for C/C++ projects without a compilation database, clangd automatically gets the workspace{' '}
                <span className="font-mono text-muted-foreground">include/</span>, root and{' '}
                <span className="font-mono text-muted-foreground">src/</span> include paths.
              </p>
            </div>
          </TabsContent>

          <TabsContent value="keyboard" className="flex-1 overflow-y-auto px-6 py-5 mt-0">
            <div className="grid gap-5">
              <div className="rounded-xl border border-border/60 bg-background/40 px-4 divide-y divide-border/50">
                {[
                  { label: 'Save File', description: 'Write changes to the remote file', keys: [modKeyLabel(), 'S'] },
                  { label: 'Close Tab', description: 'Close the active editor tab', keys: [modKeyLabel(), 'W'] },
                  { label: 'Toggle Sidebar', description: 'Show or hide the sidebar', keys: [modKeyLabel(), 'B'] },
                  { label: 'Toggle Terminal', description: 'Show or hide the terminal panel', keys: [modKeyLabel(), 'J'] },
                  { label: 'Open Settings', description: 'Open this settings dialog', keys: [modKeyLabel(), ','] },
                ].map(({ label, description, keys }) => (
                  <div key={label} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <div className="text-[13px] text-foreground">{label}</div>
                      <div className="text-[11px] text-muted-foreground/80 mt-0.5">{description}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {keys.map((key, i) => (
                        <span key={i} className="flex items-center gap-1">
                          {i > 0 && <span className="text-muted-foreground/40 text-[10px]">+</span>}
                          <Kbd>{key}</Kbd>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-border/60 bg-background/40 px-4 divide-y divide-border/50">
                <SettingSwitch
                  label="Enable Keyboard Shortcuts"
                  description={isMacPlatform() ? 'Use ⌘ with the keys listed above' : 'Use Ctrl with the keys listed above'}
                  checked={settings.keyboard.enableShortcuts}
                  onCheckedChange={(v) => updateKeyboardSettings({ enableShortcuts: v })}
                />
              </div>

              <p className="text-[11px] leading-relaxed text-muted-foreground/70 px-1">
                Tip: drag panel edges to resize, double-click a resizer to reset, and middle-click a tab to close it.
              </p>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

/** Miniature syntax-coloured preview for an editor theme card. */
function ThemePreview({ theme }: { theme: EditorThemeMeta }) {
  const renderSwatch = (p: EditorThemePreview) => (
    <div
      className="flex-1 min-w-0 rounded-md p-1.5 flex flex-col justify-center gap-1"
      style={{ background: p.background }}
    >
      <div className="flex items-center gap-1">
        <span className="h-1 w-2 rounded-full shrink-0" style={{ background: p.comment }} />
        <span className="h-1 w-3.5 rounded-full shrink-0" style={{ background: p.keyword }} />
        <span className="h-1 w-4 rounded-full shrink-0" style={{ background: p.function }} />
      </div>
      <div className="flex items-center gap-1">
        <span className="h-1 w-2 rounded-full shrink-0" style={{ background: p.type }} />
        <span className="h-1 w-5 rounded-full shrink-0" style={{ background: p.string }} />
        <span className="h-1 w-1.5 rounded-full shrink-0" style={{ background: p.number }} />
      </div>
      <div className="flex items-center gap-1">
        <span className="h-1 w-3 rounded-full shrink-0" style={{ background: p.foreground, opacity: 0.5 }} />
        <span className="h-1 w-3.5 rounded-full shrink-0" style={{ background: p.keyword }} />
      </div>
    </div>
  );

  if (theme.id === 'auto' && theme.lightPreview) {
    return (
      <div className="flex h-[46px] gap-1 rounded-lg overflow-hidden ring-1 ring-inset ring-black/10 dark:ring-white/[0.08]">
        {renderSwatch(theme.preview)}
        {renderSwatch(theme.lightPreview)}
      </div>
    );
  }

  return (
    <div className="flex h-[46px] rounded-lg overflow-hidden ring-1 ring-inset ring-black/10 dark:ring-white/[0.08]">
      {renderSwatch(theme.preview)}
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-border/70 bg-secondary/70 px-1.5 font-sans text-[10px] font-medium text-muted-foreground shadow-[0_1px_0_rgba(0,0,0,0.25)]">
      {children}
    </kbd>
  );
}

/** Visual theme mode card with preview */
function ThemeModeCard({
  mode,
  icon,
  label,
  description,
  selected,
  onClick,
}: {
  mode: 'dark' | 'light' | 'system';
  icon: React.ReactNode;
  label: string;
  description: string;
  selected: boolean;
  onClick: () => void;
}) {
  // Track system preference for live preview updates
  const [systemPrefersDark, setSystemPrefersDark] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (mode !== 'system') return;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(mediaQuery.matches);

    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, [mode]);

  const isDarkPreview = mode === 'dark' || (mode === 'system' && systemPrefersDark);

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'group relative flex flex-col items-center gap-1.5 rounded-xl border-2 p-3 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-card',
        selected
          ? 'border-primary/70 bg-primary/[0.06] shadow-[0_8px_26px_-18px_var(--glow)]'
          : 'border-border/70 bg-background/30 hover:border-border hover:bg-accent/40'
      )}
    >
      {selected && (
        <span className="absolute right-2 top-2 grid h-4 w-4 place-items-center rounded-full bg-primary text-primary-foreground animate-in zoom-in-50 fade-in-0 duration-150">
          <Check className="w-2.5 h-2.5" strokeWidth={3} />
        </span>
      )}

      {/* Mini preview swatch */}
      <div
        className={cn(
          'w-full h-12 rounded-lg overflow-hidden flex gap-0.5 p-1 ring-1 ring-inset',
          isDarkPreview
            ? 'bg-[oklch(0.168_0.014_265)] ring-white/[0.06]'
            : 'bg-[oklch(0.985_0.004_265)] ring-black/[0.06]'
        )}
      >
        {/* Simulated sidebar */}
        <div className={cn(
          'w-3 rounded-[4px]',
          isDarkPreview ? 'bg-[oklch(0.22_0.016_265)]' : 'bg-[oklch(0.95_0.008_265)]'
        )} />
        {/* Simulated content area */}
        <div className={cn(
          'flex-1 rounded-[4px] flex flex-col justify-center gap-1 px-1.5',
          isDarkPreview ? 'bg-[oklch(0.212_0.018_265)]' : 'bg-[oklch(0.97_0.008_265)]'
        )}>
          <div className={cn(
            'h-1 rounded-full w-3/4',
            isDarkPreview ? 'bg-[oklch(0.66_0.16_264)]' : 'bg-[oklch(0.55_0.162_264)]'
          )} />
          <div className={cn(
            'h-1 rounded-full w-1/2',
            isDarkPreview ? 'bg-[oklch(0.55_0.022_265)]' : 'bg-[oklch(0.72_0.025_265)]'
          )} />
        </div>
      </div>
      <div className="flex items-center gap-1.5 text-foreground">
        {icon}
        <span className="text-[13px] font-medium">{label}</span>
      </div>
      <span className="text-[11px] text-muted-foreground">{description}</span>
    </button>
  );
}

function SettingSwitch({
  label,
  description,
  checked,
  onCheckedChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <div
      className="flex items-center justify-between gap-4 py-2.5 cursor-pointer select-none"
      onClick={() => onCheckedChange(!checked)}
    >
      <div className="min-w-0">
        <Label className="text-[13px] font-normal text-foreground cursor-pointer">{label}</Label>
        {description && (
          <p className="text-[11px] leading-relaxed text-muted-foreground/80 mt-0.5">{description}</p>
        )}
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}
