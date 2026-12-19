import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useConnectionStore } from '@/stores/connection-store';
import { cn, errorMessage } from '@/lib/utils';
import { folderNameFromPath } from '@/lib/local-folder';
import { confirmCloseTabsForWorkspaceSwitch } from '@/lib/workspace-switch';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  Server,
  FolderOpen,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  KeyRound,
  Lock,
} from 'lucide-react';
import type { ConnectionConfig, ConnectionKind } from '@/types/connection';

interface ConnectionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editConfig?: ConnectionConfig | null;
}

export function ConnectionDialog({ open, onOpenChange, editConfig }: ConnectionDialogProps) {
  const { addConnection, updateConnection, connect } = useConnectionStore();

  const [kind, setKind] = useState<ConnectionKind>('ssh');
  const [localPath, setLocalPath] = useState('');
  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [sshPort, setSSHPort] = useState('22');
  const [username, setUsername] = useState('');
  const [authMethod, setAuthMethod] = useState<'password' | 'privateKey'>('password');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [privateKeyPath, setPrivateKeyPath] = useState('');
  const [privateKeyPassphrase, setPrivateKeyPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [defaultPath, setDefaultPath] = useState('');
  const [savePassword, setSavePassword] = useState(false);
  const [error, setError] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);

  const isLocal = kind === 'local';

  useEffect(() => {
    if (editConfig) {
      setKind(editConfig.kind === 'local' ? 'local' : 'ssh');
      setLocalPath(editConfig.localPath ?? editConfig.workspacePath ?? '');
      setName(editConfig.name);
      setHost(editConfig.host);
      setSSHPort(String(editConfig.sshPort));
      setUsername(editConfig.username);
      setAuthMethod(editConfig.privateKeyPath ? 'privateKey' : 'password');
      setPassword(editConfig.password ?? '');
      setPrivateKeyPath(editConfig.privateKeyPath ?? '');
      setPrivateKeyPassphrase(editConfig.privateKeyPassphrase ?? '');
      setDefaultPath(editConfig.defaultPath ?? '');
      setSavePassword(editConfig.savePassword);
    } else {
      setKind('ssh');
      setLocalPath('');
      setName('');
      setHost('');
      setSSHPort('22');
      setUsername('');
      setAuthMethod('password');
      setPassword('');
      setPrivateKeyPath('');
      setPrivateKeyPassphrase('');
      setDefaultPath('');
      setSavePassword(false);
    }
    setShowPassword(false);
    setShowPassphrase(false);
    setError('');
  }, [editConfig, open]);

  const clearError = () => {
    if (error) setError('');
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isConnecting) return;

    if (isLocal) {
      if (!localPath.trim()) {
        setError('Choose a local folder first');
        return;
      }
    } else {
      if (!name.trim() || !host.trim() || !username.trim()) {
        setError('Name, host, and username are required');
        return;
      }

      const portNumber = Number(sshPort);
      if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
        setError('Port must be a number between 1 and 65535');
        return;
      }

      if (authMethod === 'password' && !password && !editConfig?.password) {
        setError('Password is required');
        return;
      }

      if (authMethod === 'privateKey' && !privateKeyPath.trim()) {
        setError('Private key path is required');
        return;
      }
    }

    setError('');
    setIsConnecting(true);

    try {
      let config: ConnectionConfig;

      if (isLocal) {
        const folder = localPath.trim();
        config = {
          id: editConfig?.id ?? crypto.randomUUID(),
          name: name.trim() || folderNameFromPath(folder),
          host: 'localhost',
          port: 0,
          username: '',
          sshPort: 22,
          connectionTimeout: 30000,
          useAgent: false,
          savePassword: false,
          kind: 'local',
          localPath: folder,
          defaultPath: folder,
          workspacePath: folder,
        };
      } else {
        config = {
          id: editConfig?.id ?? crypto.randomUUID(),
          name: name.trim(),
          host: host.trim(),
          port: 0,
          username: username.trim(),
          password: authMethod === 'password' ? password : undefined,
          privateKeyPath: authMethod === 'privateKey' ? privateKeyPath.trim() : undefined,
          privateKeyPassphrase: authMethod === 'privateKey' ? privateKeyPassphrase || undefined : undefined,
          defaultPath: defaultPath.trim() || undefined,
          sshPort: parseInt(sshPort) || 22,
          connectionTimeout: 30000,
          useAgent: false,
          savePassword,
          kind: 'ssh',
        };
      }

      // Switching to a different connection closes tabs from the old workspace.
      const activeConnectionId = useConnectionStore.getState().connectionState?.connectionId;
      if (activeConnectionId !== config.id && !confirmCloseTabsForWorkspaceSwitch()) {
        return;
      }

      if (editConfig) {
        await updateConnection(config);
      } else {
        await addConnection(config);
      }

      await connect(config);
      onOpenChange(false);
    } catch (e: unknown) {
      setError(errorMessage(e));
    } finally {
      setIsConnecting(false);
    }
  };

  const browsePrivateKey = async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        title: 'Select Private Key',
      });
      if (typeof selected === 'string') {
        setPrivateKeyPath(selected);
        clearError();
      }
    } catch {
      // Dialog not available or cancelled
    }
  };

  const browseLocalFolder = async () => {
    try {
      const selected = await openDialog({
        directory: true,
        multiple: false,
        title: 'Choose Local Folder',
      });
      const folder = typeof selected === 'string'
        ? selected
        : Array.isArray(selected)
          ? selected[0]
          : null;
      if (folder) {
        setLocalPath(folder);
        if (!name.trim()) setName(folderNameFromPath(folder));
        clearError();
      }
    } catch {
      // Dialog not available or cancelled
    }
  };

  const title = editConfig
    ? isLocal
      ? 'Edit Local Folder'
      : 'Edit Connection'
    : isLocal
      ? 'Open Local Folder'
      : 'New Connection';

  const description = isLocal
    ? editConfig
      ? 'Update the folder for this local connection.'
      : 'Browse, edit and search files on this computer — no server needed.'
    : editConfig
      ? 'Update the SSH details for this server.'
      : 'Configure an SSH connection to a remote server.';

  const submitLabel = isConnecting
    ? isLocal
      ? 'Opening...'
      : 'Connecting...'
    : editConfig
      ? isLocal
        ? 'Save'
        : 'Save & Connect'
      : isLocal
        ? 'Open Folder'
        : 'Connect';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[490px] bg-card border-border p-0 gap-0 overflow-hidden flex flex-col max-h-[min(88vh,780px)]">
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-border/60 shrink-0 space-y-1.5">
          <DialogTitle className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/12 text-primary ring-1 ring-inset ring-primary/20">
              {isLocal ? <FolderOpen className="w-4 h-4" /> : <Server className="w-4 h-4" />}
            </span>
            {title}
          </DialogTitle>
          <DialogDescription className="pl-[42px] text-xs text-muted-foreground">
            {description}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1" noValidate>
          <div className="grid gap-4 px-6 py-5 overflow-y-auto min-h-0">
            {/* Connection type */}
            <div className="grid gap-2">
              <Label>Connection Type</Label>
              <div
                role="group"
                aria-label="Connection type"
                className="grid grid-cols-2 gap-1 rounded-lg border border-border/60 bg-secondary/50 p-1"
              >
                {([
                  { value: 'ssh', label: 'Remote SSH', icon: Server },
                  { value: 'local', label: 'Local Folder', icon: FolderOpen },
                ] as const).map(({ value, label, icon: Icon }) => {
                  const active = kind === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      disabled={isConnecting}
                      onClick={() => { setKind(value); clearError(); }}
                      className={cn(
                        'inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-all duration-150 disabled:opacity-60',
                        active
                          ? 'bg-background text-foreground shadow-sm ring-1 ring-border/70'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {isLocal ? (
              <div className="grid gap-4 animate-in fade-in-0 slide-in-from-top-1 duration-200">
                <div className="grid gap-2">
                  <Label htmlFor="localPath">Folder</Label>
                  <div className="flex gap-2">
                    <Input
                      id="localPath"
                      value={localPath}
                      onChange={(e) => { setLocalPath(e.target.value); clearError(); }}
                      placeholder="/Users/you/project"
                      autoFocus
                      autoComplete="off"
                      spellCheck={false}
                      className="flex-1 font-mono text-xs"
                      disabled={isConnecting}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={browseLocalFolder}
                      disabled={isConnecting}
                      className="h-9 px-3 text-xs"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Browse
                    </Button>
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted-foreground/70">
                    Gap will browse, edit and search files directly on this computer.
                  </p>
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="name">
                    Name <span className="font-normal text-muted-foreground/60">(optional)</span>
                  </Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => { setName(e.target.value); clearError(); }}
                    placeholder={localPath ? folderNameFromPath(localPath) : 'My Project'}
                    autoComplete="off"
                    disabled={isConnecting}
                  />
                </div>
              </div>
            ) : (
              <div className="grid gap-4 animate-in fade-in-0 slide-in-from-top-1 duration-200">
                <div className="grid gap-2">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => { setName(e.target.value); clearError(); }}
                    placeholder="My Server"
                    autoFocus
                    autoComplete="off"
                    disabled={isConnecting}
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2 grid gap-2">
                    <Label htmlFor="host">Host</Label>
                    <Input
                      id="host"
                      value={host}
                      onChange={(e) => { setHost(e.target.value); clearError(); }}
                      placeholder="192.168.1.1"
                      autoComplete="off"
                      spellCheck={false}
                      disabled={isConnecting}
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="port">Port</Label>
                    <Input
                      id="port"
                      value={sshPort}
                      onChange={(e) => { setSSHPort(e.target.value.replace(/\D/g, '').slice(0, 5)); clearError(); }}
                      inputMode="numeric"
                      placeholder="22"
                      autoComplete="off"
                      disabled={isConnecting}
                    />
                  </div>
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="username">Username</Label>
                  <Input
                    id="username"
                    value={username}
                    onChange={(e) => { setUsername(e.target.value); clearError(); }}
                    placeholder="root"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    disabled={isConnecting}
                  />
                </div>

                <div className="grid gap-2">
                  <Label>Authentication</Label>
                  <div
                    role="group"
                    aria-label="Authentication method"
                    className="grid grid-cols-2 gap-1 rounded-lg border border-border/60 bg-secondary/50 p-1"
                  >
                    {([
                      { value: 'password', label: 'Password', icon: Lock },
                      { value: 'privateKey', label: 'Private Key', icon: KeyRound },
                    ] as const).map(({ value, label, icon: Icon }) => {
                      const active = authMethod === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={active}
                          disabled={isConnecting}
                          onClick={() => { setAuthMethod(value); clearError(); }}
                          className={cn(
                            'inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-all duration-150 disabled:opacity-60',
                            active
                              ? 'bg-background text-foreground shadow-sm ring-1 ring-border/70'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {authMethod === 'password' ? (
                  <div className="grid gap-2">
                    <Label htmlFor="password">Password</Label>
                    <div className="relative">
                      <Input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => { setPassword(e.target.value); clearError(); }}
                        placeholder="Enter password"
                        autoComplete="off"
                        className="pr-10"
                        disabled={isConnecting}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 grid h-6 w-6 place-items-center rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        title={showPassword ? 'Hide password' : 'Show password'}
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-4">
                    <div className="grid gap-2">
                      <Label htmlFor="keyPath">Private Key Path</Label>
                      <div className="flex gap-2">
                        <Input
                          id="keyPath"
                          value={privateKeyPath}
                          onChange={(e) => { setPrivateKeyPath(e.target.value); clearError(); }}
                          placeholder="~/.ssh/id_rsa"
                          autoComplete="off"
                          spellCheck={false}
                          className="flex-1"
                          disabled={isConnecting}
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={browsePrivateKey}
                          disabled={isConnecting}
                          className="h-9 px-3 text-xs"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          Browse
                        </Button>
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="passphrase">Key Passphrase (optional)</Label>
                      <div className="relative">
                        <Input
                          id="passphrase"
                          type={showPassphrase ? 'text' : 'password'}
                          value={privateKeyPassphrase}
                          onChange={(e) => setPrivateKeyPassphrase(e.target.value)}
                          autoComplete="off"
                          className="pr-10"
                          disabled={isConnecting}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassphrase((v) => !v)}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 grid h-6 w-6 place-items-center rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                          aria-label={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                          title={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                          tabIndex={-1}
                        >
                          {showPassphrase ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid gap-2">
                  <Label htmlFor="defaultPath">Default Remote Path (optional)</Label>
                  <Input
                    id="defaultPath"
                    value={defaultPath}
                    onChange={(e) => setDefaultPath(e.target.value)}
                    placeholder="/home/user"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={isConnecting}
                  />
                </div>

                {authMethod === 'password' && (
                  <label
                    htmlFor="savePassword"
                    className="flex items-center gap-3 rounded-lg border border-border/60 bg-secondary/30 px-3 py-2.5 cursor-pointer transition-colors hover:bg-secondary/50"
                  >
                    <Switch
                      id="savePassword"
                      checked={savePassword}
                      onCheckedChange={setSavePassword}
                      disabled={isConnecting}
                    />
                    <span className="flex flex-col">
                      <span className="text-[13px] font-medium text-foreground">Save password in keychain</span>
                      <span className="text-[11px] text-muted-foreground">Stored securely in your system keychain</span>
                    </span>
                  </label>
                )}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-destructive animate-in fade-in-0 slide-in-from-top-1 duration-150"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                <p className="text-xs leading-relaxed break-words">{error}</p>
              </div>
            )}
          </div>

          <DialogFooter className="mx-0 mb-0 rounded-b-2xl px-6 py-4 shrink-0">
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isConnecting} className="min-w-[108px]" aria-busy={isConnecting}>
              {isConnecting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
