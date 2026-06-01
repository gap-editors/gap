import {
  Dialog as DefaultDialog,
  DialogContent as DefaultDialogContent,
  DialogHeader as DefaultDialogHeader,
  DialogTitle as DefaultDialogTitle,
} from '@/components/ui/dialog';
import { Tabs as DefaultTabs, TabsContent as DefaultTabsContent, TabsList as DefaultTabsList, TabsTrigger as DefaultTabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label as DefaultLabel } from '@/components/ui/label';
import { Switch as DefaultSwitch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import {
  Dialog as DestylerDialog,
  DialogContent as DestylerDialogContent,
  DialogHeader as DestylerDialogHeader,
  DialogTitle as DestylerDialogTitle,
} from '@/components/destyler/dialog';
import { Tabs as DestylerTabs, TabsContent as DestylerTabsContent, TabsList as DestylerTabsList, TabsTrigger as DestylerTabsTrigger } from '@/components/destyler/tabs';
import { Label as DestylerLabel } from '@/components/destyler/label';
import { Switch as DestylerSwitch } from '@/components/destyler/switch';

import { useSettingsStore } from '@/stores/settings-store';
import { ACCENT_COLOR_PRESETS } from '@/types/settings';
import { Moon, Sun, Monitor, Palette, Layers } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useEffect, useState } from 'react';

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  const { settings, updateEditorSettings, updateThemeSettings, updateKeyboardSettings } =
    useSettingsStore();

  // 根据设置选择组件风格
  const isDestyler = settings.theme.uiStyle === 'destyler';

  // 动态选择组件 (只对 API 兼容的组件使用切换)
  const Dialog = isDestyler ? DestylerDialog : DefaultDialog;
  const DialogContent = isDestyler ? DestylerDialogContent : DefaultDialogContent;
  const DialogHeader = isDestyler ? DestylerDialogHeader : DefaultDialogHeader;
  const DialogTitle = isDestyler ? DestylerDialogTitle : DefaultDialogTitle;
  const Tabs = isDestyler ? DestylerTabs : DefaultTabs;
  const TabsContent = isDestyler ? DestylerTabsContent : DefaultTabsContent;
  const TabsList = isDestyler ? DestylerTabsList : DefaultTabsList;
  const TabsTrigger = isDestyler ? DestylerTabsTrigger : DefaultTabsTrigger;
  const Label = isDestyler ? DestylerLabel : DefaultLabel;
  const Switch = isDestyler ? DestylerSwitch : DefaultSwitch;
  // Select 保持使用默认组件，因为 API 不兼容

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[620px] h-[540px] bg-card border-border p-0 gap-0">
        <DialogHeader className="px-6 py-4 border-b border-border">
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="editor" className="flex-1 flex flex-col min-h-0">
          <TabsList className="w-full justify-start rounded-none border-b border-border bg-transparent p-0 h-auto">
            <TabsTrigger
              value="editor"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-2"
            >
              Editor
            </TabsTrigger>
            <TabsTrigger
              value="theme"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-2"
            >
              Theme
            </TabsTrigger>
            <TabsTrigger
              value="keyboard"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-2"
            >
              Keyboard
            </TabsTrigger>
          </TabsList>

          <TabsContent value="editor" className="flex-1 overflow-y-auto p-6 mt-0">
            <div className="grid gap-5">
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <Label>Font Size</Label>
                  <Select
                    value={String(settings.editor.fontSize)}
                    onValueChange={(v) => updateEditorSettings({ fontSize: parseInt(v ?? '14') })}
                  >
                    <SelectTrigger className="bg-background border-border">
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
                    <SelectTrigger className="bg-background border-border">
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
                  className="bg-background border-border"
                />
              </div>

              <div className="space-y-3">
                <SettingSwitch
                  label="Show Line Numbers"
                  checked={settings.editor.showLineNumbers}
                  onCheckedChange={(v) => updateEditorSettings({ showLineNumbers: v })}
                  Switch={Switch}
                  Label={Label}
                />
                <SettingSwitch
                  label="Word Wrap"
                  checked={settings.editor.wordWrap}
                  onCheckedChange={(v) => updateEditorSettings({ wordWrap: v })}
                  Switch={Switch}
                  Label={Label}
                />
                <SettingSwitch
                  label="Use Spaces"
                  checked={settings.editor.useSpaces}
                  onCheckedChange={(v) => updateEditorSettings({ useSpaces: v })}
                  Switch={Switch}
                  Label={Label}
                />
                <SettingSwitch
                  label="Auto Save"
                  checked={settings.editor.autoSave}
                  onCheckedChange={(v) => updateEditorSettings({ autoSave: v })}
                  Switch={Switch}
                  Label={Label}
                />
                {settings.editor.autoSave && (
                  <div className="flex items-center justify-between pl-4 border-l-2 border-border">
                    <Label className="text-sm font-normal text-muted-foreground">Auto Save Interval</Label>
                    <Select
                      value={String(settings.editor.autoSaveInterval)}
                      onValueChange={(v) => updateEditorSettings({ autoSaveInterval: parseInt(v ?? '2') })}
                    >
                      <SelectTrigger className="w-24 bg-background border-border">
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
                  Switch={Switch}
                  Label={Label}
                />
                <SettingSwitch
                  label="Auto Complete Quotes"
                  checked={settings.editor.autoCompleteQuotes}
                  onCheckedChange={(v) => updateEditorSettings({ autoCompleteQuotes: v })}
                  Switch={Switch}
                  Label={Label}
                />
                <SettingSwitch
                  label="Auto Indent"
                  checked={settings.editor.autoIndent}
                  onCheckedChange={(v) => updateEditorSettings({ autoIndent: v })}
                  Switch={Switch}
                  Label={Label}
                />
                <SettingSwitch
                  label="Syntax Highlighting"
                  checked={settings.editor.enableSyntaxHighlighting}
                  onCheckedChange={(v) => updateEditorSettings({ enableSyntaxHighlighting: v })}
                  Switch={Switch}
                  Label={Label}
                />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="theme" className="flex-1 overflow-y-auto p-6 mt-0">
            <div className="grid gap-6">
              {/* Theme Mode — Visual Card Selector */}
              <div className="grid gap-3">
                <Label className="text-sm font-medium">Appearance</Label>
                <div className="grid grid-cols-3 gap-3">
                  <ThemeModeCard
                    mode="dark"
                    icon={<Moon className="w-5 h-5" />}
                    label="Dark"
                    description="Always dark"
                    selected={settings.theme.themeMode === 'dark'}
                    onClick={() => updateThemeSettings({ themeMode: 'dark' })}
                  />
                  <ThemeModeCard
                    mode="light"
                    icon={<Sun className="w-5 h-5" />}
                    label="Light"
                    description="Always light"
                    selected={settings.theme.themeMode === 'light'}
                    onClick={() => updateThemeSettings({ themeMode: 'light' })}
                  />
                  <ThemeModeCard
                    mode="system"
                    icon={<Monitor className="w-5 h-5" />}
                    label="System"
                    description="Follow OS"
                    selected={settings.theme.themeMode === 'system'}
                    onClick={() => updateThemeSettings({ themeMode: 'system' })}
                  />
                </div>
              </div>

              {/* Accent Color Selector */}
              <div className="grid gap-3">
                <Label className="text-sm font-medium">Accent Color</Label>
                <div className="flex flex-wrap gap-3">
                  {ACCENT_COLOR_PRESETS.map((preset) => {
                    const isSelected = settings.theme.accentColor.toLowerCase() === preset.name.toLowerCase();
                    // For Zinc (gray), use 0 chroma to display actual gray
                    const bgColor = preset.hue === null
                      ? 'oklch(0.55 0 0)'
                      : `oklch(0.55 0.16 ${preset.hue})`;
                    return (
                      <button
                        key={preset.name}
                        onClick={() => updateThemeSettings({ accentColor: preset.name.toLowerCase() })}
                        className={cn(
                          'group flex flex-col items-center gap-1.5 transition-all',
                        )}
                      >
                        <div
                          className={cn(
                            'w-9 h-9 rounded-full transition-all ring-2 ring-offset-2 ring-offset-card',
                            isSelected
                              ? 'ring-primary scale-110'
                              : 'ring-transparent hover:ring-muted-foreground/30 hover:scale-105'
                          )}
                          style={{ backgroundColor: bgColor }}
                        />
                        <span className={cn(
                          'text-xs transition-colors',
                          isSelected ? 'text-foreground font-medium' : 'text-muted-foreground group-hover:text-foreground'
                        )}>
                          {preset.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* UI Style Selector */}
              <div className="grid gap-3">
                <Label className="text-sm font-medium">Component Style</Label>
                <div className="grid grid-cols-2 gap-3">
                  <UIStyleCard
                    icon={<Layers className="w-5 h-5" />}
                    label="Default"
                    description="Base UI components"
                    selected={settings.theme.uiStyle === 'default'}
                    onClick={() => updateThemeSettings({ uiStyle: 'default' })}
                  />
                  <UIStyleCard
                    icon={<Palette className="w-5 h-5" />}
                    label="Destyler"
                    description="State machine powered"
                    selected={settings.theme.uiStyle === 'destyler'}
                    onClick={() => updateThemeSettings({ uiStyle: 'destyler' })}
                  />
                </div>
                {isDestyler && (
                  <p className="text-xs text-muted-foreground mt-1">
                    ✓ Destyler style is active - Dialog, Tabs, Switch, and Label components now use Destyler
                  </p>
                )}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="keyboard" className="flex-1 overflow-y-auto p-6 mt-0">
            <div className="space-y-4">
              <div className="flex items-center justify-between py-2">
                <span className="text-sm">Open Settings</span>
                <kbd className="px-2 py-0.5 bg-secondary rounded text-xs text-muted-foreground font-mono">
                  {navigator.platform.includes('Mac') ? 'Cmd' : 'Ctrl'}+,
                </kbd>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-sm">Save File</span>
                <kbd className="px-2 py-0.5 bg-secondary rounded text-xs text-muted-foreground font-mono">
                  {navigator.platform.includes('Mac') ? 'Cmd' : 'Ctrl'}+S
                </kbd>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-sm">Close Tab</span>
                <kbd className="px-2 py-0.5 bg-secondary rounded text-xs text-muted-foreground font-mono">
                  {navigator.platform.includes('Mac') ? 'Cmd' : 'Ctrl'}+W
                </kbd>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-sm">Toggle Sidebar</span>
                <kbd className="px-2 py-0.5 bg-secondary rounded text-xs text-muted-foreground font-mono">
                  {navigator.platform.includes('Mac') ? 'Cmd' : 'Ctrl'}+B
                </kbd>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-sm">Toggle Terminal</span>
                <kbd className="px-2 py-0.5 bg-secondary rounded text-xs text-muted-foreground font-mono">
                  {navigator.platform.includes('Mac') ? 'Cmd' : 'Ctrl'}+`
                </kbd>
              </div>

              <SettingSwitch
                label="Enable Keyboard Shortcuts"
                checked={settings.keyboard.enableShortcuts}
                onCheckedChange={(v) => updateKeyboardSettings({ enableShortcuts: v })}
                Switch={Switch}
                Label={Label}
              />
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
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
      onClick={onClick}
      className={cn(
        'flex flex-col items-center gap-2 p-3 rounded-lg border-2 transition-all cursor-pointer',
        selected
          ? 'border-primary bg-primary/5'
          : 'border-border hover:border-muted-foreground/30 hover:bg-accent/50'
      )}
    >
      {/* Mini preview swatch */}
      <div
        className={cn(
          'w-full h-10 rounded-md overflow-hidden flex gap-0.5 p-1',
          isDarkPreview ? 'bg-[oklch(0.145_0_0)]' : 'bg-[oklch(0.97_0_0)]'
        )}
      >
        {/* Simulated sidebar */}
        <div className={cn(
          'w-2.5 rounded-sm',
          isDarkPreview ? 'bg-[oklch(0.205_0_0)]' : 'bg-[oklch(0.935_0_0)]'
        )} />
        {/* Simulated content area */}
        <div className={cn(
          'flex-1 rounded-sm flex flex-col gap-0.5 p-0.5',
          isDarkPreview ? 'bg-[oklch(0.205_0_0)]' : 'bg-[oklch(0.935_0_0)]'
        )}>
          <div className={cn(
            'h-1 rounded-full w-3/4',
            isDarkPreview ? 'bg-[oklch(0.708_0_0)]' : 'bg-[oklch(0.456_0_0)]'
          )} />
          <div className={cn(
            'h-1 rounded-full w-1/2',
            isDarkPreview ? 'bg-[oklch(0.408_0_0)]' : 'bg-[oklch(0.756_0_0)]'
          )} />
        </div>
      </div>
      <div className="flex items-center gap-1.5 text-foreground">
        {icon}
        <span className="text-sm font-medium">{label}</span>
      </div>
      <span className="text-xs text-muted-foreground">{description}</span>
    </button>
  );
}

/** UI Style selection card */
function UIStyleCard({
  icon,
  label,
  description,
  selected,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-all cursor-pointer',
        selected
          ? 'border-primary bg-primary/5'
          : 'border-border hover:border-muted-foreground/30 hover:bg-accent/50'
      )}
    >
      <div className="flex items-center gap-2 text-foreground">
        {icon}
        <span className="text-sm font-medium">{label}</span>
      </div>
      <span className="text-xs text-muted-foreground">{description}</span>
    </button>
  );
}

function SettingSwitch({
  label,
  checked,
  onCheckedChange,
  Switch,
  Label,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  Switch: React.FC<any>;
  Label: React.FC<any>;
}) {
  return (
    <div className="flex items-center justify-between">
      <Label className="text-sm font-normal">{label}</Label>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}