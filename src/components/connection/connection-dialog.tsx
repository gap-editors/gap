import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useConnectionStore } from '@/stores/connection-store';
import type { ConnectionConfig } from '@/types/connection';

interface ConnectionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editConfig?: ConnectionConfig | null;
}

export function ConnectionDialog({ open, onOpenChange, editConfig }: ConnectionDialogProps) {
  const { addConnection, updateConnection, connect } = useConnectionStore();

  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [sshPort, setSSHPort] = useState('22');
  const [username, setUsername] = useState('');
  const [authMethod, setAuthMethod] = useState<'password' | 'privateKey'>('password');
  const [password, setPassword] = useState('');
  const [privateKeyPath, setPrivateKeyPath] = useState('');
  const [privateKeyPassphrase, setPrivateKeyPassphrase] = useState('');
  const [defaultPath, setDefaultPath] = useState('');
  const [savePassword, setSavePassword] = useState(false);
  const [error, setError] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);

  useEffect(() => {
    if (editConfig) {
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
    setError('');
  }, [editConfig, open]);

  const handleSubmit = async () => {
    if (!name.trim() || !host.trim() || !username.trim()) {
      setError('Name, host, and username are required');
      return;
    }

    if (authMethod === 'password' && !password && !editConfig?.password) {
      setError('Password is required');
      return;
    }

    if (authMethod === 'privateKey' && !privateKeyPath) {
      setError('Private key path is required');
      return;
    }

    setError('');
    setIsConnecting(true);

    try {
      const config: ConnectionConfig = {
        id: editConfig?.id ?? crypto.randomUUID(),
        name: name.trim(),
        host: host.trim(),
        port: 0,
        username: username.trim(),
        password: authMethod === 'password' ? password : undefined,
        privateKeyPath: authMethod === 'privateKey' ? privateKeyPath : undefined,
        privateKeyPassphrase: authMethod === 'privateKey' ? privateKeyPassphrase || undefined : undefined,
        defaultPath: defaultPath.trim() || undefined,
        sshPort: parseInt(sshPort) || 22,
        connectionTimeout: 30000,
        useAgent: false,
        savePassword,
      };

      if (editConfig) {
        await updateConnection(config);
      } else {
        await addConnection(config);
      }

      await connect(config);
      onOpenChange(false);
    } catch (e: unknown) {
      // Tauri returns AppError as { kind: string, message: string }
      let errMsg: string;
      if (typeof e === 'string') {
        errMsg = e;
      } else if (e && typeof e === 'object') {
        const errObj = e as Record<string, unknown>;
        if (typeof errObj.message === 'string') {
          errMsg = errObj.message;
        } else {
          errMsg = JSON.stringify(e);
        }
      } else {
        errMsg = String(e);
      }
      setError(errMsg);
    } finally {
      setIsConnecting(false);
    }
  };

  const browsePrivateKey = async () => {
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const selected = await open({
        multiple: false,
        title: 'Select Private Key',
      });
      if (selected) {
        setPrivateKeyPath(typeof selected === 'string' ? selected : selected);
      }
    } catch {
      // Dialog not available or cancelled
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px] bg-card border-border">
        <DialogHeader>
          <DialogTitle>{editConfig ? 'Edit Connection' : 'New Connection'}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Server"
              className="bg-background border-border"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 grid gap-2">
              <Label htmlFor="host">Host</Label>
              <Input
                id="host"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="192.168.1.1"
                className="bg-background border-border"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="port">Port</Label>
              <Input
                id="port"
                value={sshPort}
                onChange={(e) => setSSHPort(e.target.value)}
                className="bg-background border-border"
              />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="username">Username</Label>
            <Input
              id="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="root"
              className="bg-background border-border"
            />
          </div>

          <div className="grid gap-2">
            <Label>Authentication</Label>
            <div className="flex gap-2">
              <Button
                type="button"
                variant={authMethod === 'password' ? 'default' : 'secondary'}
                size="sm"
                onClick={() => setAuthMethod('password')}
              >
                Password
              </Button>
              <Button
                type="button"
                variant={authMethod === 'privateKey' ? 'default' : 'secondary'}
                size="sm"
                onClick={() => setAuthMethod('privateKey')}
              >
                Private Key
              </Button>
            </div>
          </div>

          {authMethod === 'password' ? (
            <div className="grid gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="bg-background border-border"
              />
            </div>
          ) : (
            <>
              <div className="grid gap-2">
                <Label htmlFor="keyPath">Private Key Path</Label>
                <div className="flex gap-2">
                  <Input
                    id="keyPath"
                    value={privateKeyPath}
                    onChange={(e) => setPrivateKeyPath(e.target.value)}
                    placeholder="~/.ssh/id_rsa"
                    className="bg-background border-border"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={browsePrivateKey}
                  >
                    Browse
                  </Button>
                </div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="passphrase">Key Passphrase (optional)</Label>
                <Input
                  id="passphrase"
                  type="password"
                  value={privateKeyPassphrase}
                  onChange={(e) => setPrivateKeyPassphrase(e.target.value)}
                  className="bg-background border-border"
                />
              </div>
            </>
          )}

          <div className="grid gap-2">
            <Label htmlFor="defaultPath">Default Remote Path (optional)</Label>
            <Input
              id="defaultPath"
              value={defaultPath}
              onChange={(e) => setDefaultPath(e.target.value)}
              placeholder="/home/user"
              className="bg-background border-border"
            />
          </div>

          {authMethod === 'password' && (
            <div className="flex items-center gap-2">
              <Switch
                id="savePassword"
                checked={savePassword}
                onCheckedChange={setSavePassword}
              />
              <Label htmlFor="savePassword" className="text-sm text-muted-foreground">
                Save password in keychain
              </Label>
            </div>
          )}

          {error && (
            <div className="text-sm text-destructive bg-destructive/10 p-2 rounded">
              {error}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isConnecting}>
            {isConnecting ? 'Connecting...' : editConfig ? 'Save & Connect' : 'Connect'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
