// The Smart Queue page: SQM with CAKE on the internet connection. It opens on
// the answer (whether the line is shaped, at what speeds, and how long
// packets wait in CAKE, every 2 s), or, while it's off, on what it does and
// how to set it up. The line's speeds and connection type come next, the
// rest under More settings, and everything sqm-scripts and CAKE take in the
// advanced sheet. How the queues sit on the CPUs is at the bottom.
import { tr, trNodes } from '@/lib/i18n';
import { SlidersHorizontalIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, useCallback, useEffect, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveBar } from '@/components/save-bar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { getDevices, getInterfaces } from '@/lib/api/network';
import { getConfig } from '@/lib/api/uci';
import { cpuText } from '@/lib/network-text';
import { cn } from '@/lib/utils';
import { useWed } from '../tuning/use-wed';
import { WedNotice } from '../tuning/wed-notice';
import { advancedData } from './advanced';
import { AdvancedSheet, type TabId } from './advanced-sheet';
import { ShapingNow } from './answer';
import { useSqmLive } from './live';
import { type SqmData, type SqmErrors, type SqmForm, sqmData, toChanges, validate } from './model';
import { multiQueueThresholdKbit, usesMultiQueue } from './multi-queue';
import { PowerSwitch } from '@/components/power-switch';
import { QueuesCard } from './queues';
import { shapingProblems } from './running';
import { SettingsCard } from './settings';

async function loadSqm(): Promise<SqmData> {
  const [sqm, firewall, interfaces, devices, milkflint] = await Promise.all([
    getConfig('sqm').catch(() => undefined),
    getConfig('firewall'),
    getInterfaces(),
    getDevices(),
    getConfig('milkflint').catch(() => undefined),
  ]);
  // A pre-2.0 backup can still contain the switch for the old kernel's
  // DSCP restore hook. It no longer owns either of CAKE's squash options.
  for (const section of milkflint ?? []) {
    if (section['.name'] === 'cake') delete section['dscp_restore'];
  }
  const wan = interfaces.find((i) => i.interface === 'wan');
  return sqmData({
    sqm,
    firewall,
    milkflint,
    wanDevice: wan?.l3_device ?? wan?.device,
    wanProto: wan?.proto,
    devices: Object.keys(devices),
  });
}

/** a problem once it has lasted this long: a save restarts Smart Queue, which takes a few seconds */
const SETTLE_MS = 10_000;

/** value once it has stayed the same for ms; undefined until then */
function useLasting(value: string | undefined, ms: number): string | undefined {
  const [lasting, setLasting] = useState<string>();
  useEffect(() => {
    const t = window.setTimeout(
      () => {
        setLasting(value);
      },
      value === undefined ? 0 : ms,
    );
    return () => {
      window.clearTimeout(t);
    };
  }, [value, ms]);
  return value === lasting ? value : undefined;
}

// The header's way into the advanced sheet; why it can't open, when it can't
function AdvancedButton({ why, onClick }: { why: string | undefined; onClick: () => void }): ReactElement {
  // aria-disabled rather than disabled: a disabled button gets no pointer events, so no tooltip
  const button = (
    <Button
      variant="outline"
      aria-disabled={why !== undefined}
      className={cn(why !== undefined && 'cursor-not-allowed opacity-50')}
      onClick={() => {
        if (why === undefined) onClick();
      }}
    >
      <SlidersHorizontalIcon />
      {tr('Advanced')}
    </Button>
  );
  if (why === undefined) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{why}</TooltipContent>
    </Tooltip>
  );
}

export function SqmPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadSqm);
  const [edit, setEdit] = useState<SqmForm>();
  // hardware offloading with WED turns Smart Queue off; turning it on here turns WED off
  const wed = useWed();
  const reloadWed = wed.reload;
  const onApplied = useCallback(() => {
    setEdit(undefined);
    reload();
    reloadWed();
  }, [reload, reloadWed]);
  const { state, apply } = useApply(onApplied);
  // the advanced sheet, open at a tab
  const [advanced, setAdvanced] = useState<TabId>();
  const live = useSqmLive();
  const form = edit ?? data?.form;
  const errors: SqmErrors = form === undefined || data === undefined ? {} : validate(form, data);
  // what tc runs against what's saved, once it has lasted past a restart
  const running = live.data === undefined || data === undefined ? [] : shapingProblems(data.queue, live.data.net.qdiscs);
  const problems = useLasting(running.length === 0 ? undefined : running.join('\n'), SETTLE_MS)?.split('\n') ?? [];
  // Functional update: several edits in one render can't overwrite each other.
  const set = <K extends keyof SqmForm>(key: K, value: SqmForm[K]): void => {
    setEdit((current) => {
      const base = current ?? data?.form;
      return base === undefined ? undefined : { ...base, [key]: value };
    });
  };
  const dirty = edit !== undefined && JSON.stringify(edit) !== JSON.stringify(data?.form);
  // Forwarding flows in hardware bypasses the software queues.
  const offloadOn = data?.offloading?.hardware === true && data.offloading.software;
  const offloadConflict = !wed.on && offloadOn && form?.enabled === true && !form.offloadOff;
  const advancedWhy =
    data === undefined
      ? tr('Loading…')
      : data.queue === undefined
        ? tr('Enable Smart Queue and save your changes first.')
        : dirty
          ? tr('Save or discard your pending changes first.')
          : state.phase === 'applying'
            ? tr('Saving…')
            : undefined;
  // multi-queue as saved, and why its queues don't spread over the CPUs now
  const saved = data?.form;
  const pppoeLine = data?.pppoe !== undefined;
  const mqOn = saved !== undefined && usesMultiQueue(Math.round(Number(saved.downloadMbit) * 1000), saved.multiQueue, pppoeLine);
  const net = live.data?.net;
  // a download queue per CPU: by the RSS rings, or by packet steering (a PPPoE
  // line's, or an Ethernet line's with RSS off: sqm-scripts' XPS)
  const perCpu = net?.queues.some((q) => q.download && q.cpu !== undefined) === true;
  const spreadBy = !mqOn || !perCpu ? undefined : net.rss?.spreading === true ? 'RSS' : tr('packet steering');
  const multiQueueText =
    saved === undefined
      ? '—'
      : (saved.multiQueue === 'auto'
          ? tr(
              'Automatic, {0} at this speed (from {1} Mbit/s{2})',
              mqOn ? 'on' : 'off',
              String(multiQueueThresholdKbit(pppoeLine) / 1000),
              pppoeLine ? ' ' + tr('on PPPoE') : '',
            )
          : saved.multiQueue === 'on'
            ? tr('On')
            : tr('Off')) + (spreadBy === undefined ? '' : tr(', a queue per CPU by {0}', spreadBy));
  const rssNote =
    net !== undefined && net.rss?.spreading !== true && !perCpu
      ? tr(
          'RSS isn’t spreading downloads now, so they all use one queue{0}.',
          net.rps.length > 0 ? tr(', and packet steering spreads the rest over {0}', cpuText(net.rps)) : '',
        )
      : undefined;

  return (
    <>
      <PageHeader
        title="Smart Queue"
        description={tr('Reduce latency on busy connections with Smart Queue Management (SQM) and CAKE.')}
        actions={
          <>
            {form !== undefined && data?.installed === true && (
              <PowerSwitch
                name="Smart Queue"
                on={form.enabled}
                saved={data.form.enabled}
                onChange={(v) => {
                  set('enabled', v);
                }}
              />
            )}
            <AdvancedButton
              why={advancedWhy}
              onClick={() => {
                setAdvanced('down');
              }}
            />
          </>
        }
      />
      {advanced !== undefined && data?.queue !== undefined && (
        <AdvancedSheet
          data={advancedData(data.queue, data.milkflint, data.pppoe !== undefined)}
          tab={advanced}
          rssNote={rssNote}
          onClose={() => {
            setAdvanced(undefined);
          }}
          onSave={(changes) => {
            setAdvanced(undefined);
            void apply(changes);
          }}
        />
      )}
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || form === undefined || data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            <ShapingNow live={live} problems={problems} savedOn={data.form.enabled} />
            {!data.installed && (
              <Alert variant="warning">
                <TriangleAlertIcon />
                <AlertTitle>{tr('Smart Queue is unavailable')}</AlertTitle>
                <AlertDescription>
                  {tr('This firmware is missing sqm-scripts. Install the package or use a firmware image that includes it.')}
                </AlertDescription>
              </Alert>
            )}
            {wed.on && (
              <WedNotice title={tr('Hardware offloading (WED) is active')} turningOff={form.enabled}>
                {form.enabled
                  ? tr('Traffic handled by WED bypasses Smart Queue.')
                  : tr('Your previous queue settings are saved. Enabling Smart Queue here will disable WED.')}
              </WedNotice>
            )}
            {offloadConflict && (
              <Alert variant="warning">
                <TriangleAlertIcon />
                <AlertTitle>{tr('Hardware flow offloading bypasses Smart Queue')}</AlertTitle>
                <AlertDescription>
                  {tr('CAKE cannot shape connections handled by hardware offloading. You can leave software offloading enabled.')}
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => {
                      set('offloadOff', true);
                    }}
                  >
                    {tr('Disable hardware offloading when I save')}
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            {form.enabled && data.pppoe !== undefined && form.device !== data.pppoe && (
              <Alert variant="warning">
                <TriangleAlertIcon />
                <AlertTitle>{tr('Smart Queue is using the physical port')}</AlertTitle>
                <AlertDescription>
                  {tr('This connection uses PPPoE, but Smart Queue is attached to')} {form.device}
                  {tr(
                    '. CAKE cannot inspect the traffic inside PPPoE frames, so per-device fairness, ECN, ACK filtering and priorities are unavailable. Use the PPPoE interface',
                  )}{' '}
                  {data.pppoe} {tr('to shape the IP traffic directly.')}
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => {
                      if (data.pppoe !== undefined) set('device', data.pppoe);
                    }}
                  >
                    {trNodes('Shape {0} instead', data.pppoe)}
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
              {data.installed && <SettingsCard form={form} data={data} errors={errors} set={set} />}
              {live.data !== undefined && (
                <QueuesCard
                  live={live.data}
                  multiQueue={multiQueueText}
                  spread={spreadBy !== undefined}
                  rssNote={rssNote}
                  advanced={{
                    why: advancedWhy,
                    open: () => {
                      setAdvanced('down');
                    },
                  }}
                />
              )}
            </div>
          </>
        )}
      </div>
      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={data?.installed !== true || offloadConflict || Object.keys(errors).length > 0}
        onSave={() => {
          if (form === undefined || data?.installed !== true || offloadConflict) return;
          // Smart Queue on is WED off: its changes first, so this page's own stand
          void apply([...(wed.on && form.enabled ? wed.offChanges() : []), ...toChanges(form, data)]);
        }}
        onRevert={() => {
          setEdit(undefined);
        }}
      />
    </>
  );
}
