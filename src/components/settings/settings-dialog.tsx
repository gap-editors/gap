import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useSettingsStore } from '@/stores/settings-store';

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  const { settings, updateEditorSettings, updateThemeSettings, updateKeyboardSettings } =
    useSettingsStore();

  const accentColors = [
    { value: 'blue', label: 'Blue' },
    { value: 'green', label: 'Green' },
    { value: 'purple', label: 'Purple' },
    { value: 'orange', label: 'Orange' },
    { value: 'red', label: 'Red' },
    { value: 'pink', label: 'Pink' },
    { value: 'zinc', label: 'Zinc' },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] h-[500px] bg-card border-border p-0 gap-0">
        <DialogHeader className="px-6 py-4 border-b border-border">
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="editor" className="flex-1 flex flex-col min-h-0">
          <TabsList className="w-full justify-start rounded-none border-b border-border bg-transparent p-0 h-auto">
            <TabsTrigger
              value="editor"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-blue-500 data-[state=active]:bg-transparent px-4 py-2"
            >
              Editor
            </TabsTrigger>
            <TabsTrigger
              value="theme"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-blue-500 data-[state=active]:bg-transparent px-4 py-2"
            >
              Theme
            </TabsTrigger>
            <TabsTrigger
              value="keyboard"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-blue-500 data-[state=active]:bg-transparent px-4 py-2"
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
                />
                <SettingSwitch
                  label="Word Wrap"
                  checked={settings.editor.wordWrap}
                  onCheckedChange={(v) => updateEditorSettings({ wordWrap: v })}
                />
                <SettingSwitch
                  label="Use Spaces"
                  checked={settings.editor.useSpaces}
                  onCheckedChange={(v) => updateEditorSettings({ useSpaces: v })}
                />
                <SettingSwitch
                  label="Auto Save"
                  checked={settings.editor.autoSave}
                  onCheckedChange={(v) => updateEditorSettings({ autoSave: v })}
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
              </div>
            </div>
          </TabsContent>

          <TabsContent value="theme" className="flex-1 overflow-y-auto p-6 mt-0">
            <div className="grid gap-5">
              <div className="grid gap-2">
                <Label>Theme Mode</Label>
                <Select
                  value={settings.theme.themeMode}
                  onValueChange={(v) => updateThemeSettings({ themeMode: v as any })}
                >
                  <SelectTrigger className="bg-background border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="dark">Dark</SelectItem>
                    <SelectItem value="light">Light</SelectItem>
                    <SelectItem value="system">System</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label>Accent Color</Label>
                <div className="flex gap-2">
                  {accentColors.map((color) => (
                    <button
                      key={color.value}
                      onClick={() => updateThemeSettings({ accentColor: color.value })}
                      className={`w-8 h-8 rounded-full border-2 transition-colors ${
                        settings.theme.accentColor === color.value
                          ? 'border-foreground'
                          : 'border-transparent'
                      }`}
                      style={{
                        backgroundColor: `var(--color-chart-${accentColors.indexOf(color) + 1}, oklch(0.5 0 0))`,
                      }}
                      title={color.label}
                    />
                  ))}
                </div>
              </div>

              <SettingSwitch
                label="Use System Theme"
                checked={settings.theme.useSystemTheme}
                onCheckedChange={(v) => updateThemeSettings({ useSystemTheme: v })}
              />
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
              />
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function SettingSwitch({
  label,
  checked,
  onCheckedChange,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <Label className="text-sm font-normal">{label}</Label>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}
