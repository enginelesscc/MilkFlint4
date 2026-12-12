// Backup & reset: save the settings to a file (restoring one is LuCI's, in a
// new tab), restart the router, or erase everything. A factory reset asks
// for "reset" typed out, and says what the router is afterwards: no
// password and Wi-Fi off, so only a cable reaches it.
import { DownloadIcon, LoaderCircleIcon, PowerIcon, RotateCcwIcon, TriangleAlertIcon, UploadIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useId, useRef, useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { reboot } from '@/lib/api/system';
import { errorMessage } from '@/lib/utils';
import { factoryReset, MAX_BACKUP_BYTES, restoreBackup, saveBackup, uploadBackup, waitForRouterAndReload } from './api';
import { BackupFirst } from './backup-first';

type Busy = 'restarting' | 'resetting' | 'restoring' | undefined;

/** What a factory reset leaves the router as. */
const AFTER_RESET =
  'The router comes back as new, at http://192.168.1.1/, with no admin password and Wi-Fi off: only a device on a cable can sign in.';

/** One of the page's actions: what it does on the left, its button on the right (below on a phone). */
function Action({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }): ReactElement {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-3 px-5 py-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-8">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        <div className="max-w-prose text-sm text-muted-foreground">{children}</div>
      </div>
      <div className="flex flex-wrap gap-2 md:justify-end">{action}</div>
    </section>
  );
}

export function BackupResetPage(): ReactElement {
  const [dialog, setDialog] = useState<'restart' | 'reset' | 'restore'>();
  const [busy, setBusy] = useState<Busy>();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [restoreFile, setRestoreFile] = useState<File>();
  const restoreInput = useRef<HTMLInputElement>(null);

  const backup = async (): Promise<void> => {
    setError(undefined);
    setSaving(true);
    try {
      await saveBackup();
    } catch (err) {
      setError(errorMessage(err));
    }
    setSaving(false);
  };

  const run = async (what: 'restart' | 'reset'): Promise<void> => {
    setDialog(undefined);
    setBusy(what === 'restart' ? 'restarting' : 'resetting');
    try {
      await (what === 'restart' ? reboot() : factoryReset());
    } catch {
      // the router may drop the connection while answering
    }
    await waitForRouterAndReload();
  };

  const restore = async (): Promise<void> => {
    if (restoreFile === undefined) return;
    setDialog(undefined);
    setBusy('restoring');
    setError(undefined);
    try {
      await uploadBackup(restoreFile);
      await restoreBackup();
    } catch (err) {
      setBusy(undefined);
      setError(errorMessage(err));
      return;
    }
    await waitForRouterAndReload();
  };

  const chooseRestore = (file: File | undefined): void => {
    if (file === undefined) return;
    setError(undefined);
    if (file.size > MAX_BACKUP_BYTES) {
      setError('This backup is larger than 32 MB. Choose a smaller configuration backup.');
      return;
    }
    if (!file.name.toLowerCase().endsWith('.tar.gz') && !file.name.toLowerCase().endsWith('.tgz')) {
      setError('Choose an OpenWrt configuration backup ending in .tar.gz or .tgz.');
      return;
    }
    setRestoreFile(file);
    setDialog('restore');
  };

  return (
    <>
      <PageHeader title="Backup & reset" description="Back up your settings, restart the router or restore factory defaults." />
      <div className="flex flex-col gap-4">
        {busy !== undefined && (
          <Alert variant="info" role="status">
            <LoaderCircleIcon className="animate-spin" />
            <AlertTitle>
              {busy === 'restarting'
                ? 'Restarting…'
                : busy === 'restoring'
                  ? 'Restoring settings…'
                  : 'Resetting to factory settings…'}
            </AlertTitle>
            <AlertDescription>
              {busy === 'restarting'
                ? 'This usually takes about a minute. The page will reload when the router reconnects.'
                : busy === 'restoring'
                  ? 'The router will restart after restoring your settings. This page will reload when it reconnects.'
                  : `${AFTER_RESET} Connect by Ethernet to set up the router again.`}
            </AlertDescription>
          </Alert>
        )}
        {error !== undefined && (
          <Alert variant="destructive" role="alert">
            <TriangleAlertIcon />
            <AlertTitle>Backup or restore failed</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Card className="gap-0 divide-y py-0">
          <Action
            title="Backup & restore"
            action={
              <>
                <Button variant="outline" onClick={() => void backup()} disabled={busy !== undefined || saving}>
                  {saving ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />} Download backup
                </Button>
                <Button variant="ghost" onClick={() => restoreInput.current?.click()} disabled={busy !== undefined || saving}>
                  <UploadIcon /> Restore backup
                </Button>
                <input
                  ref={restoreInput}
                  type="file"
                  accept=".tar.gz,.tgz,application/gzip"
                  className="sr-only"
                  onChange={(event) => {
                    chooseRestore(event.currentTarget.files?.[0]);
                    event.currentTarget.value = '';
                  }}
                />
              </>
            }
          >
            <p>The backup contains all router settings, including passwords. Store it somewhere secure.</p>
            <p className="mt-1">Select a compatible OpenWrt backup archive (.tar.gz).</p>
          </Action>
          <Action
            title="Restart"
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setDialog('restart');
                }}
                disabled={busy !== undefined}
              >
                <PowerIcon /> Restart router
              </Button>
            }
          >
            Internet and Wi-Fi will be unavailable for about a minute. Your settings will be kept. Sign in again after the
            restart.
          </Action>
          <Action
            title="Factory reset"
            action={
              <Button
                variant="destructive"
                onClick={() => {
                  setConfirmText('');
                  setDialog('reset');
                }}
                disabled={busy !== undefined}
              >
                <RotateCcwIcon /> Reset to factory settings
              </Button>
            }
          >
            Remove all settings and return the router to its initial configuration. {AFTER_RESET}
          </Action>
        </Card>
      </div>

      <Dialog
        open={dialog !== undefined}
        onOpenChange={(open) => {
          if (!open) setDialog(undefined);
        }}
      >
        <DialogContent>
          {dialog === 'reset' ? (
            <>
              <DialogHeader>
                <DialogTitle>Erase all settings?</DialogTitle>
                <DialogDescription>
                  This erases the current configuration. You’ll need a backup to restore it. To confirm, type{' '}
                  <span className="font-mono font-semibold text-foreground">reset</span> to confirm.
                </DialogDescription>
              </DialogHeader>
              <Note tone="warning" icon={<TriangleAlertIcon />} title="Wi-Fi will be off after the reset">
                {AFTER_RESET}
              </Note>
              <BackupFirst />
              <div className="flex flex-col gap-2">
                <Label htmlFor="confirm-reset">Type reset to confirm</Label>
                <Input
                  id="confirm-reset"
                  autoComplete="off"
                  value={confirmText}
                  onChange={(e) => {
                    setConfirmText(e.target.value);
                  }}
                />
              </div>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDialog(undefined);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={confirmText.trim().toLowerCase() !== 'reset'}
                  onClick={() => void run('reset')}
                >
                  Erase and restart
                </Button>
              </DialogFooter>
            </>
          ) : dialog === 'restore' ? (
            <>
              <DialogHeader>
                <DialogTitle>Restore this configuration?</DialogTitle>
                <DialogDescription>
                  {restoreFile?.name ?? 'The selected backup'} will replace the router’s current settings. The firmware itself is
                  not changed.
                </DialogDescription>
              </DialogHeader>
              <Note tone="warning" icon={<TriangleAlertIcon />} title="Check the backup before restoring">
                Use a backup from this router or a compatible MilkFlint/OpenWrt build. Your current settings will be replaced, and
                the router will restart.
              </Note>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDialog(undefined);
                  }}
                >
                  Cancel
                </Button>
                <Button variant="destructive" disabled={restoreFile === undefined} onClick={() => void restore()}>
                  Restore and restart
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Restart the router?</DialogTitle>
                <DialogDescription>The internet and Wi-Fi drop for about a minute while it restarts.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDialog(undefined);
                  }}
                >
                  Cancel
                </Button>
                <Button onClick={() => void run('restart')}>Restart</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
