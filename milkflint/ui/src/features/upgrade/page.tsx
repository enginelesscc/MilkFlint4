// The router validates the image before the user chooses whether to keep
// settings. Offer a backup before confirming an upgrade.
import { tr, trNodes } from '@/lib/i18n';
import { CheckCircle2Icon, CloudUploadIcon, FileIcon, LoaderCircleIcon, TriangleAlertIcon, XCircleIcon } from 'lucide-react';
import { type ChangeEvent, type ReactElement, type ReactNode, useCallback, useEffect, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { usePoll } from '@/hooks/use-poll';
import { type Board, firmwareName, getBoard, getInfo } from '@/lib/api/system';
import { FIRMWARE_RELEASES } from '@/lib/apk-version';
import { formatBytes, formatDuration } from '@/lib/format';
import { href } from '@/lib/router';
import { cn, errorMessage } from '@/lib/utils';
import { type RestartPhase, waitForRouterAndReload } from '../backup-reset/api';
import { BackupFirst } from '../backup-reset/backup-first';
import { type Check, checkImage, discardImage, startUpgrade, uploadImage, type Validation, validateImage } from './api';
import { erasedText, type KeepChoice, keepChoice } from './keep';

type Stage =
  | { kind: 'idle' }
  | { kind: 'uploading'; name: string; progress: number }
  | { kind: 'checking'; name: string }
  | { kind: 'ready'; name: string; validation: Validation; check: Check; choice: KeepChoice }
  | { kind: 'upgrading'; since: number; phase: RestartPhase }
  | { kind: 'error'; message: string };

/** How long an upgrade usually takes, from Install until the router answers again. */
const UPGRADE_SECONDS = 120;
/** The uploaded image stays in RAM until sysupgrade runs. */
const MAX_IMAGE_BYTES = 128 * 1024 * 1024;
/** When Install was pressed (ms since 1970), kept over the reload so the page can tell how it went. */
const STARTED_KEY = 'milkflint.upgrade-started';

const PHASES: Record<RestartPhase, string> = {
  get starting(): string {
    return tr('Starting the upgrade…');
  },
  get offline(): string {
    return tr('Installing firmware and restarting the router…');
  },
  get back(): string {
    return tr('Router reconnected. Reloading…');
  },
};

/** Where the upgrade has got to, a countdown to the router's usual return, then a note that it's taking longer. */
function UpgradeCountdown({ since, phase }: { since: number; phase: RestartPhase }): ReactElement {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(t);
    };
  }, []);
  const elapsed = Math.min(UPGRADE_SECONDS, Math.floor((now - since) / 1000));
  const left = UPGRADE_SECONDS - elapsed;
  return (
    <div className="flex flex-col gap-2 border-t pt-4">
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">{PHASES[phase]}</span>
          <span className="text-xs text-muted-foreground">
            {phase === 'back'
              ? tr('Sign in again to see the new firmware.')
              : left > 0
                ? tr('The router usually reconnects in about two minutes.')
                : tr('The router is taking longer than usual to restart. Checking again…')}
          </span>
        </div>
        <span
          className="text-2xl font-semibold tabular"
          aria-label={tr('{0} minutes {1} seconds left', String(Math.floor(left / 60)), String(left % 60))}
        >
          {String(Math.floor(left / 60))}:{String(left % 60).padStart(2, '0')}
        </span>
      </div>
      <Progress value={phase === 'back' ? 100 : (elapsed / UPGRADE_SECONDS) * 100} aria-label={tr('Upgrade progress')} />
    </div>
  );
}

/** A label above its value, one of the cells of the page's opening answer. */
function Cell({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-5 py-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium break-words">{children}</dd>
    </div>
  );
}

/** What the router runs now, and how the last upgrade went. */
function RunningNow({
  board,
  outcome,
}: {
  board: Board | undefined;
  outcome: { restarted: boolean; uptime: number } | undefined;
}): ReactElement {
  return (
    <Card className="gap-0 py-0">
      {outcome !== undefined && (
        <div className="border-b px-5 py-4">
          {outcome.restarted ? (
            <Note tone="success" icon={<CheckCircle2Icon />} title={tr('Upgrade finished')}>
              {trNodes(
                'The router restarted {0} ago and runs {1}.',
                formatDuration(outcome.uptime),
                firmwareName(board?.release) ?? tr('the new firmware'),
              )}
            </Note>
          ) : (
            <Note tone="warning" icon={<TriangleAlertIcon />} title={tr('The router didn’t restart')}>
              {trNodes(
                'The upgrade did not finish. Check the {0} for details before you try again.',
                <a href={href('logs')} className="font-medium link">
                  {tr('system log')}
                </a>,
              )}
            </Note>
          )}
        </div>
      )}
      <dl className="grid divide-y md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] md:divide-x md:divide-y-0">
        <Cell label={tr('Running now')}>{firmwareName(board?.release) ?? '—'}</Cell>
        <Cell label={tr('Model')}>{board?.model ?? '—'}</Cell>
        <Cell label="Kernel">{board?.kernel ?? '—'}</Cell>
      </dl>
    </Card>
  );
}

/** A file's detail on one line: the label, then its value. */
function Detail({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="grid gap-1 py-2.5 text-sm sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 font-medium break-all">{children}</dd>
    </div>
  );
}

export function UpgradePage(): ReactElement {
  const board = usePoll(getBoard, 60_000).data;
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  // set from the image when it's checked (./keep.ts)
  const [keep, setKeep] = useState(false);
  const [force, setForce] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [outcome, setOutcome] = useState<{ restarted: boolean; uptime: number }>();
  const running = board?.release?.distribution;
  const version = board?.release?.version;

  // After an upgrade's reload (and signing in again): did the router restart?
  // If it was up for longer than since Install, it didn't.
  useEffect(() => {
    let started = NaN;
    try {
      started = Number(sessionStorage.getItem(STARTED_KEY) ?? NaN);
    } catch {
      // storage blocked: nothing to report
    }
    if (Number.isNaN(started)) return;
    void getInfo()
      .then((info) => {
        setOutcome({ restarted: info.uptime < (Date.now() - started) / 1000, uptime: info.uptime });
        try {
          sessionStorage.removeItem(STARTED_KEY);
        } catch {
          // shown once more next time, no harm
        }
      })
      .catch(() => undefined);
  }, []);

  const upload = useCallback(
    async (file: File): Promise<void> => {
      if (file.size > MAX_IMAGE_BYTES) {
        setStage({
          kind: 'error',
          message: tr('{0} ({1}) exceeds the firmware upload limit.', file.name, formatBytes(file.size)),
        });
        return;
      }
      setForce(false);
      try {
        setStage({ kind: 'uploading', name: file.name, progress: 0 });
        await uploadImage(file, (progress) => {
          setStage({ kind: 'uploading', name: file.name, progress });
        });
        setStage({ kind: 'checking', name: file.name });
        const [validation, check] = await Promise.all([validateImage(), checkImage()]);
        const choice = keepChoice({ running, version, image: file.name, allowBackup: validation.allow_backup });
        setKeep(choice.keep);
        setStage({ kind: 'ready', name: file.name, validation, check, choice });
      } catch (err) {
        setStage({ kind: 'error', message: errorMessage(err) });
      }
    },
    [running, version],
  );

  // A firmware file dropped anywhere on the page is uploaded while the drop
  // zone shows; at other times a drop does nothing (rather than the browser
  // opening the file and leaving the page).
  const canDrop = stage.kind === 'idle' || stage.kind === 'error';
  useEffect(() => {
    let depth = 0; // dragenter/dragleave come for every element crossed
    const enter = (e: DragEvent): void => {
      depth += 1;
      if (canDrop && e.dataTransfer?.types.includes('Files') === true) setDragging(true);
    };
    const leave = (): void => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (e: DragEvent): void => {
      e.preventDefault();
      if (e.dataTransfer !== null) e.dataTransfer.dropEffect = canDrop ? 'copy' : 'none';
    };
    const drop = (e: DragEvent): void => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (canDrop && file !== undefined) void upload(file);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [canDrop, upload]);

  const choose = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file !== undefined) void upload(file);
  };

  const discard = async (): Promise<void> => {
    setDiscarding(true);
    try {
      await discardImage();
      setStage({ kind: 'idle' });
    } catch (err) {
      setStage({ kind: 'error', message: errorMessage(err) });
    } finally {
      setDiscarding(false);
    }
  };

  const upgrade = async (): Promise<void> => {
    setConfirming(false);
    setOutcome(undefined);
    const since = Date.now();
    try {
      sessionStorage.setItem(STARTED_KEY, String(since));
    } catch {
      // no report after the reload, the upgrade still runs
    }
    setStage({ kind: 'upgrading', since, phase: 'starting' });
    try {
      await startUpgrade(keep, force);
    } catch {
      // the router may already be going down
    }
    await waitForRouterAndReload((phase) => {
      setStage({ kind: 'upgrading', since, phase });
    });
  };

  const ready = stage.kind === 'ready' ? stage : undefined;
  const failedTests =
    ready === undefined
      ? []
      : Object.entries(ready.validation.tests ?? {})
          .filter(([, ok]) => !ok)
          .map(([name]) => name);
  const installable = ready !== undefined && (ready.validation.valid || (force && ready.validation.forceable === true));
  const erasing = !keep;

  return (
    <>
      <PageHeader
        title={tr('Upgrade')}
        description={tr(
          'Upload and check a firmware image before installing it. Review the Keep settings option before you continue.',
        )}
      />
      <div className="flex flex-col gap-4">
        <RunningNow board={board} outcome={stage.kind === 'idle' ? outcome : undefined} />

        <Card>
          <CardHeading title={tr('Firmware image')} description={tr('Choose a sysupgrade image built for this router model.')} />
          <CardContent className="flex flex-col gap-4">
            {stage.kind === 'upgrading' ? (
              <>
                <Note
                  tone="info"
                  icon={<LoaderCircleIcon className="animate-spin" />}
                  title={tr('Installing firmware. Keep the router connected to power.')}
                >
                  {keep
                    ? tr('The lights may flash during installation. This page will reload when the router reconnects.')
                    : tr(
                        'The lights may flash during installation. After the reset, reconnect to the router and open http://192.168.1.1/.',
                      )}
                </Note>
                <UpgradeCountdown since={stage.since} phase={stage.phase} />
              </>
            ) : stage.kind === 'uploading' || stage.kind === 'checking' ? (
              <div className="flex flex-col gap-2 py-2">
                <div className="flex min-w-0 items-center gap-2 text-sm">
                  <FileIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 truncate font-medium">{stage.name}</span>
                  <span className="ml-auto shrink-0 text-muted-foreground">
                    {stage.kind === 'uploading' ? tr('Uploading…') : tr('Checking the image…')}
                  </span>
                </div>
                <Progress
                  value={stage.kind === 'uploading' ? stage.progress * 100 : 100}
                  aria-label={stage.kind === 'uploading' ? tr('Upload progress') : tr('Checking the image')}
                />
              </div>
            ) : ready !== undefined ? (
              <div className="flex flex-col gap-4">
                <dl className="divide-y border-y">
                  <Detail label={tr('File')}>{ready.name}</Detail>
                  <Detail label={tr('Size')}>{ready.check.size === undefined ? '—' : formatBytes(ready.check.size)}</Detail>
                  <Detail label="SHA-256">
                    <span className="font-mono text-xs font-normal">{ready.check.sha256 ?? '—'}</span>
                  </Detail>
                </dl>
                {ready.validation.valid ? (
                  <Note tone="success" icon={<CheckCircle2Icon />} title={tr('Image validation passed')}>
                    {tr('Compare the SHA-256 checksum with the one published for this image before installing.')}
                  </Note>
                ) : (
                  <Note tone="destructive" icon={<XCircleIcon />} title={tr('Image validation failed')}>
                    {failedTests.length > 0
                      ? tr('Failed checks: {0}.', failedTests.join(', '))
                      : tr('The image did not pass the compatibility checks.')}
                    {ready.check.test_output !== undefined && ready.check.test_output !== '' && (
                      <pre className="mt-1 max-h-32 overflow-auto font-mono text-xs whitespace-pre-wrap">
                        {ready.check.test_output}
                      </pre>
                    )}
                  </Note>
                )}
                <div className="divide-y border-t">
                  <Field
                    id="up-keep"
                    label={tr('Keep settings')}
                    // why it can't be kept is the switch's state, so it shows in every theme
                    hint={ready.choice.allowed ? ready.choice.reason : undefined}
                    status={ready.choice.allowed ? undefined : ready.choice.reason}
                    why={
                      <div className="flex flex-col gap-1.5">
                        <p>{tr('Keep the current router address, admin password and Wi-Fi settings.')}</p>
                        <p>{tr('Turn this off to erase all settings and start with the new firmware’s defaults.')}</p>
                        <p>
                          {tr(
                            'When switching firmware or upgrading across major versions, check the release notes for compatibility before keeping your settings.',
                          )}
                        </p>
                        <p className="text-muted-foreground">
                          {trNodes('A clean install uses {0}.', <code className="font-mono text-foreground">sysupgrade -n</code>)}
                        </p>
                      </div>
                    }
                  >
                    <div className="flex items-center gap-3">
                      <Switch id="up-keep" checked={keep} disabled={!ready.choice.allowed} onCheckedChange={setKeep} />
                      <span className="text-sm">{keep ? tr('Kept') : tr('Erased')}</span>
                    </div>
                  </Field>
                  {!ready.validation.valid && ready.validation.forceable === true && (
                    <Field
                      id="up-force"
                      label={tr('Install anyway')}
                      hint={tr(
                        'An incompatible image can prevent the router from starting. Continue only if you have verified that the image supports this router.',
                      )}
                    >
                      <Switch id="up-force" checked={force} onCheckedChange={setForce} />
                    </Field>
                  )}
                </div>
                {erasing && (
                  <Note tone="warning" icon={<TriangleAlertIcon />} title={tr('Installing will erase all settings')}>
                    {erasedText(ready.choice.kind)}
                  </Note>
                )}
              </div>
            ) : (
              <>
                {stage.kind === 'error' && (
                  <Note tone="destructive" icon={<TriangleAlertIcon />} title={tr('Couldn’t check the image')}>
                    {stage.message}
                  </Note>
                )}
                <label
                  className={cn(
                    'flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center transition-colors duration-fast hover:bg-accent/50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                    dragging && 'border-primary bg-primary-subtle hover:bg-primary-subtle',
                  )}
                >
                  <CloudUploadIcon className={cn('size-6 text-muted-foreground', dragging && 'text-primary')} aria-hidden />
                  <span className="text-sm font-medium">
                    {dragging ? tr('Drop the file to upload it') : tr('Choose a firmware image or drop it here')}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {tr('The router checks the image after upload. Installation requires a separate confirmation.')}
                  </span>
                  <input type="file" className="sr-only" accept=".bin,.img,.gz,.itb" onChange={choose} />
                </label>
                <p className="text-sm text-muted-foreground">
                  {trNodes(
                    'Download firmware from the MilkFlint4 {0}. Choose a file ending in sysupgrade.bin.',
                    <a href={FIRMWARE_RELEASES} target="_blank" rel="noreferrer" className="font-medium link">
                      {tr('releases page')}
                    </a>,
                  )}
                </p>
              </>
            )}
          </CardContent>
          {ready !== undefined && (
            <CardFooter className="justify-end">
              <Button variant="ghost" disabled={discarding} onClick={() => void discard()}>
                {tr('Discard')}
              </Button>
              <Button
                disabled={!installable || discarding}
                onClick={() => {
                  setConfirming(true);
                }}
              >
                {tr('Install…')}
              </Button>
            </CardFooter>
          )}
        </Card>
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {erasing ? tr('Install firmware and erase all settings?') : tr('Install firmware and keep settings?')}
            </DialogTitle>
            <DialogDescription>
              {tr('The router will install')} <span className="font-mono text-xs break-all text-foreground">{ready?.name}</span>{' '}
              {tr('and restart. Expect a few minutes of downtime. Keep the router connected to power.')}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 text-sm">
            {erasing ? (
              <Note tone="destructive" icon={<TriangleAlertIcon />} title={tr('All settings will be erased')}>
                {trNodes(
                  '{0} You can restore a compatible backup from {1}.',
                  erasedText(ready?.choice.kind ?? 'unknown'),
                  <a href={href('backup-reset')} className="font-medium link">
                    {tr('Backup & reset')}
                  </a>,
                )}
              </Note>
            ) : (
              <Note tone="success" icon={<CheckCircle2Icon />} title={tr('Current settings will be kept')}>
                {tr('The router will keep its address, admin password and Wi-Fi settings.')}
              </Note>
            )}
            {force && (
              <Note tone="warning" icon={<TriangleAlertIcon />} title={tr('Image validation failed')}>
                {tr(
                  'You chose to continue despite the failed checks. An incompatible image can prevent the router from starting.',
                )}
              </Note>
            )}
            <BackupFirst />
          </div>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setConfirming(false);
              }}
            >
              {tr('Cancel')}
            </Button>
            <Button variant={erasing || force ? 'destructive' : 'default'} onClick={() => void upgrade()}>
              {erasing ? tr('Erase and install') : tr('Install and restart')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
