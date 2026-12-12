// The radar scan, the second tab of Nearby networks: listen for radar on the
// 5 GHz radar channels for as long as you like, block by block, and see what
// the chip makes of what it hears. The router only listens (a monitor
// interface, which sends nothing), so it breaks no radar rule; but the radio
// can only listen where it's tuned, so the 5 GHz network is off for the whole
// scan. The scan runs on the router (radar-scan, with a watchdog that brings
// 5 GHz back), so a browser on 5 GHz losing the router meanwhile doesn't
// matter: the page catches up.
import { locale, tr, trNodes } from '@/lib/i18n';
import {
  ChevronRightIcon,
  CircleStopIcon,
  LoaderCircleIcon,
  SatelliteDishIcon,
  TriangleAlertIcon,
  WifiOffIcon,
} from 'lucide-react';
import { type ReactElement, type ReactNode, useMemo, useRef, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { Note } from '@/components/note';
import { LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { usePoll } from '@/hooks/use-poll';
import { getRadar, getWirelessStatus, type Radar } from '@/lib/api/wireless';
import { href } from '@/lib/router';
import { cn, errorMessage } from '@/lib/utils';
import { describeChannels } from '../wifi/channels';
import { type ChipReport, getChipReports, getScanStatus, type ScanBlock, startScan, stopScan } from './api';
import {
  blockLabel,
  blocksOf,
  capitalize,
  type ChannelState,
  channelState,
  durations,
  MAX_S,
  MIN_S,
  minutes,
  radarSummary,
  scanPlan,
} from './model';

interface Radio {
  radio: string;
  phy: string;
  radar: Radar | undefined;
}

async function loadRadio(): Promise<Radio | null> {
  const status = await getWirelessStatus();
  const entry = Object.entries(status).find(([, r]) => r.config?.band === '5g' && r.iwinfo?.phy !== undefined);
  if (entry === undefined) return null;
  const [radio, r] = entry;
  const phy = r.iwinfo?.phy ?? '';
  return { radio, phy, radar: await getRadar(phy).catch(() => undefined) };
}

function time(unixS: number): string {
  return new Date(unixS * 1000).toLocaleString(locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function StateBadge({ state }: { state: ChannelState }): ReactElement {
  switch (state.kind) {
    case 'off-limits':
      return <Badge variant="warning">{trNodes('Off limits, {0} min left', state.minutesLeft)}</Badge>;
    case 'checked':
      return <Badge variant="success">{tr('No radar heard')}</Badge>;
    case 'unchecked':
      return <Badge variant="secondary">{tr('Not checked yet')}</Badge>;
  }
}

/** One of the chip's radar reports: the pattern it matched and the pulses it measured, in its own units. */
function ReportDetails({ report }: { report: ChipReport }): ReactElement {
  const [open, setOpen] = useState(false);
  const pattern = [
    report.long === 1 && tr('long pulses'),
    report.constant === 1 && tr('a fixed rate'),
    report.staggered === 1 && tr('staggered rates'),
  ]
    .filter((p): p is string => typeof p === 'string')
    .join(', ');
  const pulses = (report.periodic_pulses ?? 0) + (report.long_pulses ?? 0);
  const powers = report.pulses.map((p) => p.power);
  const widths = report.pulses.map((p) => p.width);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-medium">{trNodes('Radar pattern {0}', String(report.type ?? '?'))}</span>
        {report.time !== undefined && <span className="text-xs text-muted-foreground tabular">{time(report.time)}</span>}
        {report.freq !== undefined && report.width !== undefined && report.center !== undefined && (
          <span className="text-muted-foreground">
            {trNodes('on {0} ({1} MHz)', String((report.freq - 5000) / 5), String(report.width))}
          </span>
        )}
      </div>
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">{tr('Pulses')}</dt>
        <dd>
          {trNodes(
            '{0} counted{1}{2}',
            String(pulses),
            pattern === '' ? '' : `, ${pattern}`,
            (report.hw_pulses ?? 0) > 0 ? ' ' + tr('({0} raw)', String(report.hw_pulses)) : '',
          )}
        </dd>
        {(report.pri_const ?? 0) > 0 && (
          <>
            <dt className="text-muted-foreground">{tr('Interval between pulses')}</dt>
            <dd>{trNodes('{0} (chip units)', String(report.pri_const))}</dd>
          </>
        )}
        {powers.length > 0 && (
          <>
            <dt className="text-muted-foreground">{tr('Strength (pulse power)')}</dt>
            <dd>
              {trNodes('{0} to {1} (chip units, not calibrated)', String(Math.min(...powers)), String(Math.max(...powers)))}
            </dd>
            <dt className="text-muted-foreground">{tr('Pulse width')}</dt>
            <dd>{trNodes('{0} to {1} (chip units)', String(Math.min(...widths)), String(Math.max(...widths)))}</dd>
          </>
        )}
      </dl>
      {report.pulses.length > 0 && (
        <Button
          variant="link"
          size="sm"
          className="self-start px-0"
          aria-expanded={open}
          onClick={() => {
            setOpen((o) => !o);
          }}
        >
          {open ? tr('Hide the pulses') : tr('Show the {0} pulses', String(report.pulses.length))}
        </Button>
      )}
      {open && (
        <div className="overflow-x-auto">
          <table className="w-full max-w-md text-xs tabular">
            <thead className="text-muted-foreground">
              <tr className="text-left">
                <th className="py-1 font-normal">{tr('List')}</th>
                <th className="py-1 font-normal">{tr('Start')}</th>
                <th className="py-1 font-normal">{tr('Width')}</th>
                <th className="py-1 font-normal">{tr('Power')}</th>
              </tr>
            </thead>
            <tbody>
              {report.pulses.map((p, i) => (
                <tr key={`${p.kind}-${String(p.start)}-${String(i)}`}>
                  <td>{p.kind}</td>
                  <td>{String(p.start)}</td>
                  <td>{String(p.width)}</td>
                  <td>{String(p.power)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const statusBadge: Record<
  ScanBlock['status'],
  { label: string; variant: 'secondary' | 'outline' | 'info' | 'success' | 'warning' | 'destructive' }
> = {
  waiting: {
    get label(): string {
      return tr('Waiting');
    },
    variant: 'outline',
  },
  listening: {
    get label(): string {
      return tr('Listening');
    },
    variant: 'info',
  },
  clear: {
    get label(): string {
      return tr('No radar heard');
    },
    variant: 'success',
  },
  radar: {
    get label(): string {
      return tr('Radar heard');
    },
    variant: 'warning',
  },
  stopped: {
    get label(): string {
      return tr('Stopped');
    },
    variant: 'outline',
  },
  skipped: {
    get label(): string {
      return tr('Skipped');
    },
    variant: 'outline',
  },
  failed: {
    get label(): string {
      return tr('Failed');
    },
    variant: 'destructive',
  },
};

function BlockRow({ block, seconds }: { block: ScanBlock; seconds: number }): ReactElement {
  const badge = statusBadge[block.status];
  const elapsed = block.elapsed ?? 0;
  const text =
    block.status === 'clear'
      ? tr('Listened for {0}: nothing the chip took for radar.', minutes(elapsed))
      : block.heard_after !== undefined
        ? tr(
            'Radar heard {0} s in{1}. Listened for {2} in all.',
            String(block.heard_after),
            (block.off_limits ?? []).length > 0
              ? tr(': {0} off limits for 30 minutes', describeChannels(block.off_limits ?? []))
              : '',
            minutes(elapsed),
          )
        : block.status === 'stopped'
          ? tr('Stopped after {0}, no radar heard by then.', minutes(elapsed))
          : block.status === 'skipped'
            ? tr('Not listened to: the scan ended first.')
            : block.status === 'failed'
              ? tr('The radio couldn’t be tuned there ({0}).', block.error ?? tr('unknown'))
              : undefined;
  return (
    <li className="flex flex-col gap-2 px-5 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{blockLabel(block)}</span>
        <Badge variant={badge.variant}>{badge.label}</Badge>
      </div>
      {block.status === 'listening' && (
        <div className="flex items-center gap-3">
          <Progress
            value={(100 * elapsed) / seconds}
            className="flex-1"
            aria-label={tr('{0}: listened so far', blockLabel(block))}
          />
          <span className="text-xs text-muted-foreground tabular">
            {String(elapsed)} / {String(seconds)} s
          </span>
        </div>
      )}
      {text !== undefined && <p className="text-sm text-muted-foreground">{text}</p>}
      {(block.reports ?? []).length > 0 && (
        <div className="flex flex-col gap-3 border-l-2 pl-3">
          {(block.reports ?? []).map((r) => (
            <ReportDetails key={r.seq} report={r} />
          ))}
        </div>
      )}
    </li>
  );
}

function LinkOn({ children }: { children: ReactNode }): ReactElement {
  return (
    <a href={href('wifi')} className="inline-flex items-center gap-0.5 font-medium link underline-offset-4">
      {children}
      <ChevronRightIcon className="size-4" aria-hidden />
    </a>
  );
}

export function RadarScanPanel(): ReactElement {
  const radioPoll = usePoll(loadRadio, 30_000);
  const radio = radioPoll.data;
  const [fast, setFast] = useState(false);
  const status = usePoll(getScanStatus, fast ? 1000 : 15_000);
  const reports = usePoll(
    () => (radio === null || radio === undefined ? Promise.resolve(null) : getChipReports(radio.phy)),
    15_000,
    radio?.phy ?? '',
  );
  const options = useMemo(() => blocksOf(radio?.radar), [radio]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [duration, setDuration] = useState('60');
  const [custom, setCustom] = useState('90');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState<string>();
  const starting = useRef(false);

  const s = status.data;
  const active = s?.state === 'starting' || s?.state === 'running';
  // poll quickly while a scan runs (or the router can't be reached, which a scan can cause)
  const wantFast = active || busy || (status.error !== undefined && s !== undefined && s.state !== 'done');
  if (wantFast !== fast) setFast(wantFast);

  const seconds = duration === 'custom' ? Math.round(Number(custom)) : Number(duration);
  const chosen = options.filter((o) => picked.has(o.key));
  const plan = scanPlan(chosen.length, seconds);
  const canStart = radio !== null && radio !== undefined && plan.ok && !active;

  const start = async (): Promise<void> => {
    if (starting.current || radio === null || radio === undefined) return;
    starting.current = true;
    setBusy(true);
    setStartError(undefined);
    setConfirming(false);
    try {
      await startScan(
        radio.radio,
        radio.phy,
        chosen.map((o) => ({ freq: o.freq, width: o.width, center: o.center })),
        seconds,
      );
      status.refresh();
    } catch (err) {
      setStartError(errorMessage(err));
    } finally {
      starting.current = false;
      setBusy(false);
    }
  };

  const unreachable = status.error !== undefined && s !== undefined && s.state !== 'done';
  const blocks = s !== undefined && s.state !== 'none' ? (s.blocks ?? []) : [];

  const scanCard = blocks.length > 0 && s !== undefined && (
    <Card className="gap-0 pb-0">
      <CardHeading
        title={active ? tr('Scanning') : tr('Last scan')}
        status={
          <>
            {s.started === undefined ? '' : tr('Started {0}', time(s.started))}
            {s.seconds === undefined ? '' : tr(', {0} per block', minutes(s.seconds))}
            {s.ended === undefined ? '' : tr('; ended {0}', time(s.ended))}
            {active
              ? tr('. The 5 GHz network is off until it ends.')
              : s.channel_moved !== undefined && s.channel_moved !== null
                ? tr(
                    '. 5 GHz moved from channel {0} to {1} so the band could return after radar.',
                    s.channel_moved.from ?? '?',
                    s.channel_moved.to,
                  )
                : s.restored === false
                  ? tr('. 5 GHz did not come back — its channel may be off limits for up to about 30 minutes after radar.')
                  : '.'}
          </>
        }
        {...(active
          ? {
              action: (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void stopScan().then(() => {
                      status.refresh();
                    });
                  }}
                >
                  <CircleStopIcon />
                  {tr('Stop and bring 5 GHz back')}
                </Button>
              ),
            }
          : {})}
      />
      {s.error !== undefined && s.error !== null && (
        <div className="px-5 pt-3">
          <Note tone="warning" icon={<TriangleAlertIcon />}>
            {capitalize(s.error)}.
          </Note>
        </div>
      )}
      {!active && s.channel_moved !== undefined && s.channel_moved !== null && (
        <div className="px-5 pt-3">
          <Note tone="warning" icon={<TriangleAlertIcon />} title={tr('5 GHz channel changed')}>
            {trNodes(
              'Radar (or a false detect) put the previous channel off limits for about 30 minutes. The radio was moved to channel {0} so 5 GHz came back. You can pick another channel on Networks & radios when the old one is usable again.',
              s.channel_moved.to,
            )}
          </Note>
        </div>
      )}
      {!active && s.restored === false && (s.channel_moved === undefined || s.channel_moved === null) && (
        <div className="px-5 pt-3">
          <Note tone="destructive" icon={<TriangleAlertIcon />} title={tr('5 GHz is still down')}>
            {tr(
              'The scan ended but no access point came back. If radar was heard on its channel, that channel can stay off limits for about 30 minutes (reboots usually do not shorten it). Use 2.4 GHz meanwhile, or set 5 GHz to a non-DFS channel such as 36 on Networks & radios.',
            )}
          </Note>
        </div>
      )}
      <ul className="mt-4 divide-y border-t">
        {blocks.map((b) => (
          <BlockRow key={`${String(b.freq)}-${String(b.width)}`} block={b} seconds={s.seconds ?? 60} />
        ))}
      </ul>
    </Card>
  );

  return (
    <div className="flex flex-col gap-4">
      {radioPoll.error !== undefined && radio === undefined && <LoadError error={radioPoll.error} retry={radioPoll.refresh} />}
      {radio === null && (
        <Alert>
          <WifiOffIcon />
          <AlertTitle>{tr('No 5 GHz radio')}</AlertTitle>
          <AlertDescription>
            <p>
              {tr('Radar channels are on 5 GHz, so the scan needs the 5 GHz radio.')} <LinkOn>{tr('Networks & radios')}</LinkOn>
            </p>
          </AlertDescription>
        </Alert>
      )}
      {unreachable && (
        <Alert variant="warning" role="status">
          <WifiOffIcon />
          <AlertTitle>{tr('Can’t reach the router right now')}</AlertTitle>
          <AlertDescription>
            {tr(
              'The scan temporarily takes 5 GHz offline. If you connect on that band, reconnect when the scan finishes. This page will refresh automatically.',
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* while it runs, the scan is the answer */}
      {active && scanCard}

      {radio !== null && !active && (
        <Card className="gap-0">
          <CardHeading
            title={tr('5 GHz radar channels')}
            status={radio === undefined ? tr('Reading the radio…') : radarSummary(radio.radar, options)}
          />
          {radio === undefined ? (
            <div className="px-5 pt-4">
              <Skeleton className="h-40 rounded-lg" />
            </div>
          ) : (
            <>
              {options.length > 0 && (
                <ul className="mt-4 divide-y border-y" aria-label={tr('Blocks to listen on')}>
                  {options.map((o) => (
                    <li key={o.key} className="flex items-center gap-3 px-5 py-3">
                      <Switch
                        id={`block-${o.key}`}
                        aria-label={tr('Listen on {0}', blockLabel(o))}
                        checked={picked.has(o.key)}
                        onCheckedChange={(on) => {
                          setPicked((p) => {
                            const next = new Set(p);
                            if (on) next.add(o.key);
                            else next.delete(o.key);
                            return next;
                          });
                        }}
                      />
                      <label
                        htmlFor={`block-${o.key}`}
                        className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center justify-between gap-x-3 gap-y-1.5 sm:justify-start"
                      >
                        <span className="text-sm font-medium sm:w-56">{blockLabel(o)}</span>
                        <StateBadge state={channelState(radio.radar, o.channels)} />
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              <CardContent className="flex flex-col">
                <div className="divide-y">
                  <Field id="scan-duration" label={tr('Listen on each for')}>
                    <Select value={duration} onValueChange={setDuration}>
                      <SelectTrigger id="scan-duration">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {durations.map((d) => (
                          <SelectItem key={d.value} value={d.value}>
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  {duration === 'custom' && (
                    <Field id="scan-seconds" label={tr('Seconds')} hint={tr('{0} to {1}.', String(MIN_S), String(MAX_S))}>
                      <Input
                        id="scan-seconds"
                        type="number"
                        inputMode="numeric"
                        min={MIN_S}
                        max={MAX_S}
                        className="w-32"
                        value={custom}
                        onChange={(e) => {
                          setCustom(e.target.value);
                        }}
                      />
                    </Field>
                  )}
                </div>
                <div className="flex flex-col gap-3 border-t pt-4">
                  {plan.ok ? (
                    <Note tone="warning" icon={<WifiOffIcon />} title={plan.text}>
                      {tr(
                        'Its devices lose it until the scan ends, then reconnect (or use 2.4 GHz meanwhile). The router only listens there, sending nothing, so it keeps to the radar rules. If the chip takes noise for radar, those channels stay off limits for about 30 minutes — the scan may then move 5 GHz to channel 36 so the band comes back.',
                      )}
                    </Note>
                  ) : (
                    <p className={cn('text-sm', chosen.length > 0 ? 'text-destructive' : 'text-muted-foreground')}>{plan.text}</p>
                  )}
                  {startError !== undefined && (
                    <Note tone="destructive" icon={<TriangleAlertIcon />} title={tr('The scan didn’t start')}>
                      {startError}
                    </Note>
                  )}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Button
                      disabled={!canStart || busy}
                      onClick={() => {
                        setConfirming(true);
                      }}
                    >
                      {busy ? <LoaderCircleIcon className="motion-safe:animate-spin" /> : <SatelliteDishIcon />}
                      {tr('Start scan')}
                    </Button>
                    <p className="text-xs text-muted-foreground">
                      {tr(
                        'Radar near homes is rare, and Wi-Fi radar detectors sometimes take noise for radar: the chip’s reports help tell.',
                      )}
                    </p>
                  </div>
                </div>
              </CardContent>
            </>
          )}
        </Card>
      )}

      {!active && scanCard}

      <Card className="gap-0">
        <CardHeading
          title={tr('The chip’s radar reports')}
          description={tr(
            'Each time the Wi-Fi chip heard radar, in scans and in normal use: which of its radar patterns matched, and the pulses it measured, in its own units.',
          )}
        />
        <CardContent className="flex flex-col gap-3 pt-4">
          {reports.data === undefined ? (
            <p className="text-sm text-muted-foreground">{tr('Reading them…')}</p>
          ) : reports.data === null ? (
            <p className="text-sm text-muted-foreground">
              {tr(
                'This Wi-Fi driver doesn’t keep them (MilkFlint’s own driver does): radar is still detected and logged, without the details.',
              )}
            </p>
          ) : reports.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">{tr('None since the driver last started.')}</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {[...reports.data].reverse().map((r) => (
                <li key={r.seq} className="py-3 first:pt-0 last:pb-0">
                  <ReportDetails report={r} />
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-muted-foreground">
            {tr('The log of radar events is on')} <LinkOn>{tr('Networks & radios')}</LinkOn>
          </p>
        </CardContent>
      </Card>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{trNodes('Turn 5 GHz off for about {0}?', minutes(plan.total))}</DialogTitle>
            <DialogDescription>
              {trNodes(
                'The router listens for radar on {0}, {1} each, with the 5 GHz network off. Devices on it lose it until the scan ends; if this browser is one of them, the page catches up afterwards. You can stop the scan early. Hearing radar (or a false detect) puts those channels off limits for about 30 minutes; if that includes your home channel, MilkFlint moves 5 GHz to channel 36 so the band returns.',
                chosen.length === 1 ? tr('one block') : tr('{0} blocks', String(chosen.length)),
                minutes(plan.ok ? seconds : 0),
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setConfirming(false);
              }}
            >
              {tr('Cancel')}
            </Button>
            <Button onClick={() => void start()}>{tr('Start scan')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
