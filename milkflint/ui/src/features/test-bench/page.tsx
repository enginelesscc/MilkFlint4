import { tr, trNodes } from '@/lib/i18n';
import { FlaskConicalIcon, LoaderCircleIcon, PowerIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, type SyntheticEvent, useEffect, useRef, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { usePoll } from '@/hooks/use-poll';
import { errorMessage } from '@/lib/utils';
import { type Bench, closeBench, coordinate, getStatus, newCode, openBench } from './api';
import { BenchView } from './bench-view';
import { HistoryCard } from './history-card';
import { benchMember, useMember } from './member';

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }): ReactElement {
  return (
    <li className="flex gap-3">
      <span
        className="flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium text-muted-foreground tabular"
        aria-hidden="true"
      >
        {n}
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-sm text-muted-foreground">{children}</span>
      </span>
    </li>
  );
}

function OpenCard({ onOpen }: { onOpen: (name: string) => Promise<void> }): ReactElement {
  const [name, setName] = useState(tr('Test bench'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async (e: SyntheticEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await onOpen(name.trim() === '' ? tr('Test bench') : name.trim());
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeading title={tr('The test bench is closed')} description={tr('Start a session to test several devices together.')} />
      <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
        <ol className="flex flex-col gap-4">
          <Step n={1} title={tr('Open the test bench')}>
            {tr('Use this device to choose a test plan and start each test.')}
          </Step>
          <Step n={2} title={tr('Add your other devices')}>
            {tr(
              'On each device, scan the QR code or enter the test code on the router’s sign-in page. The code only grants access to the test. No admin password is needed.',
            )}
          </Step>
          <Step n={3} title={tr('Run a plan')}>
            {tr(
              'Press Start to begin on all devices at the same time. The test ends automatically. Anyone taking part can stop it early.',
            )}
          </Step>
        </ol>
        <form
          onSubmit={(e) => void submit(e)}
          className="flex flex-col gap-3 self-start border-t pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="bench-name">{tr('Test bench name')}</Label>
            <Input
              id="bench-name"
              value={name}
              maxLength={32}
              onChange={(e) => {
                setName(e.target.value);
              }}
            />
          </div>
          {error !== undefined && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={busy}>
            {trNodes('{0} Open the bench', busy ? <LoaderCircleIcon className="animate-spin" /> : <FlaskConicalIcon />)}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function CloseButton({ onClose }: { onClose: () => Promise<void> }): ReactElement {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setError(undefined);
          setOpen(true);
        }}
      >
        <PowerIcon /> {tr('Close the bench')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr('Close the bench?')}</DialogTitle>
            <DialogDescription>
              {tr(
                'Closing the test bench disconnects all participants and stops any test in progress. The join code and QR code expire. You can still view completed tests.',
              )}
            </DialogDescription>
          </DialogHeader>
          {error !== undefined && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setOpen(false);
              }}
            >
              {tr('Cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                setError(undefined);
                void onClose()
                  .then(() => {
                    setOpen(false);
                  })
                  .catch((err: unknown) => {
                    setError(errorMessage(err));
                  })
                  .finally(() => {
                    setBusy(false);
                  });
              }}
            >
              {tr('Close the bench')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** This tab joins the open bench (once per bench), and coordinates it if nobody does. */
function useJoinOwnBench(bench: Bench | null | undefined, refresh: () => void): string | undefined {
  const member = benchMember();
  const state = useMember(member);
  const tried = useRef<string>(undefined);
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (bench === null || bench === undefined || tried.current === bench.id) return;
    if (state.status === 'in' && state.bench === bench.id) return;
    tried.current = bench.id;
    void (async () => {
      try {
        if (!(member.remembers(bench.id) && (await member.resume()))) await member.join({ token: bench.token });
        const me = member.getState().me;
        if ((bench.coordinator === null || bench.coordinator === undefined) && me !== undefined) await coordinate(me);
        setError(undefined);
        refresh();
      } catch (err) {
        setError(errorMessage(err));
      }
    })();
  }, [bench, member, state.status, state.bench, refresh]);
  return error;
}

export function TestBenchPage(): ReactElement {
  const { data, error, loading, refresh } = usePoll(getStatus, 5000);
  const member = benchMember();
  const state = useMember(member);
  const bench = data?.bench;
  const joinError = useJoinOwnBench(bench, refresh);

  const header = (
    <PageHeader
      title={tr('Test bench')}
      description={tr('Test speed, latency and DNS from several devices while monitoring the router.')}
      actions={
        bench !== undefined && bench !== null ? (
          <CloseButton
            onClose={async () => {
              await closeBench();
              refresh();
            }}
          />
        ) : undefined
      }
    />
  );

  if (data === undefined) {
    return (
      <>
        {header}
        {error !== undefined && !loading ? <LoadError error={error} retry={refresh} /> : <FormSkeleton />}
      </>
    );
  }

  return (
    <>
      {header}
      {bench === null || bench === undefined ? (
        <div className="flex flex-col gap-4">
          <OpenCard
            onOpen={async (name) => {
              await openBench(name, false);
              refresh();
            }}
          />
          <HistoryCard reader={{ admin: true }} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {joinError !== undefined && (
            <Alert variant="destructive">
              <TriangleAlertIcon />
              <AlertTitle>{tr("This device couldn't join the bench")}</AlertTitle>
              <AlertDescription>
                {trNodes('{0}. Reload the page to try again, or close the bench and open a new one.', joinError)}
              </AlertDescription>
            </Alert>
          )}
          <BenchView
            member={member}
            state={state}
            admin={{
              token: bench.token,
              code: bench.code,
              codeDisabled: bench.code_disabled,
              onNewCode: async () => {
                await newCode();
                refresh();
              },
              onTakeOver: async () => {
                if (state.me !== undefined) await coordinate(state.me);
                refresh();
              },
            }}
          />
          <HistoryCard reader={{ admin: true }} />
        </div>
      )}
    </>
  );
}
