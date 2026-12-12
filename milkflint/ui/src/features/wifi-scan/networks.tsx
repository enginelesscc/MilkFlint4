// Nearby networks' first tab: the answer for each band (how crowded its
// channel is, where it's quietest) with the scan and its cost, then the radar
// of what the router hears, each band's channels by how crowded they are, and
// every network heard, which opens in a side sheet.
import { tr, trNodes } from '@/lib/i18n';
import { InfoIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useMemo, useRef, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { usePoll } from '@/hooks/use-poll';
import { getRegulatory } from '@/lib/api/wireless';
import { href } from '@/lib/router';
import { cn, errorMessage } from '@/lib/utils';
import { getScan, loadRadios, type ScanState, scanTargets, startScan } from './api';
import { ScanAnswer } from './answer';
import { ChannelCrowding } from './crowding';
import { NetworkSheet } from './detail';
import { NetworkList } from './list';
import {
  ago,
  allowedChannels,
  blockLabel,
  ownChannelsOf,
  quietestLabel,
  type Radio,
  scannedBands,
  scanIfaces,
  STALE_AFTER_S,
} from './model';
import { type Blip, type OwnChannel, Radar } from './radar';
import { bandLabel, bandOrder, channelLoads, emptyNarrower, layoutSectors, overlapMhz, quietest, spanOf } from './spectrum';

function Legend({ swatch, children }: { swatch: string; children: ReactNode }): ReactElement {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={swatch} aria-hidden="true" />
      {children}
    </span>
  );
}

export function NearbyNetworks(): ReactElement {
  const radiosPoll = usePoll(loadRadios, 30_000);
  const radios = useMemo(() => radiosPoll.data ?? [], [radiosPoll.data]);
  // a scan asked for here, until the router has it: the start time of the scan it replaces, and its APs
  const [asked, setAsked] = useState<{ replaces: number | undefined; ifaces: string[] }>();
  const [fast, setFast] = useState(false);
  const starting = useRef(false);
  const scan = usePoll(getScan, fast ? 1000 : 60_000);
  const [startError, setStartError] = useState<string>();
  const [hover, setHover] = useState<string>();
  const [selected, setSelected] = useState<string>();
  const country = radios.find((r) => r.country !== undefined)?.country;
  const rules = usePoll(
    () => (country === undefined ? Promise.resolve(undefined) : getRegulatory(country)),
    3_600_000,
    country ?? '',
  ).data?.rules;

  const state = scan.data;
  const running = state?.state === 'running';
  // from the click on: a real scan can be over before a poll sees it running
  const waiting = asked !== undefined && state?.started === asked.replaces;
  const scanning = running || waiting;
  // keep polling quickly until the scan is over
  if (scanning !== fast) setFast(scanning);
  // while a new scan runs, the last one's results stay up
  const [lastDone, setLastDone] = useState<ScanState>();
  if (state?.state === 'done' && state !== lastDone) setLastDone(state);
  const shown = state?.state === 'done' ? state : lastDone;

  const networks = useMemo(() => shown?.networks ?? [], [shown]);
  const scanned = useMemo(() => scannedBands(shown), [shown]);
  const bands = useMemo(
    () => bandOrder.filter((b) => radios.some((r) => r.band === b) || networks.some((n) => n.band === b)),
    [radios, networks],
  );
  const sectors = useMemo(() => layoutSectors(bands), [bands]);
  const blips = useMemo(
    (): Blip[] =>
      networks.map((n) => {
        const span = radios.find((r) => r.band === n.band)?.span;
        return { network: n, shares: span !== undefined && overlapMhz(spanOf(n), span) > 0 };
      }),
    [networks, radios],
  );
  const own = useMemo(
    (): OwnChannel[] => radios.flatMap((r) => (r.span === undefined ? [] : [{ band: r.band, span: r.span, label: tr('YOU') }])),
    [radios],
  );

  const scannable = radios.filter((r) => r.online && r.ifname !== undefined);
  const listening = new Set(running ? scanTargets(state) : (asked?.ifaces ?? []));
  const selectedNetwork = networks.find((n) => n.bssid === selected);
  const failed = (shown?.radios ?? []).filter((r) => r.error !== null);
  const finishedAgo = shown?.finished === undefined || state === undefined ? undefined : state.now - shown.finished;
  const stale = !scanning && finishedAgo !== undefined && finishedAgo >= STALE_AFTER_S;
  // sequential bands: wall time is the sum (not the longest single band)
  const longest = (shown?.radios ?? []).reduce((sum, r) => sum + (r.duration_ms ?? 0), 0);

  const onScan = async (chosen: readonly Radio[]): Promise<void> => {
    // two clicks before the page redraws (a fast double click) ask for one scan
    if (scanning || starting.current) return;
    starting.current = true;
    setStartError(undefined);
    setSelected(undefined);
    const ifaces = scanIfaces(chosen);
    setAsked({ replaces: state?.started, ifaces });
    try {
      await startScan(ifaces);
      scan.refresh();
    } catch (err) {
      setAsked(undefined);
      setStartError(errorMessage(err));
    } finally {
      starting.current = false;
    }
  };

  const elapsed = running ? Math.max(0, state.now - (state.started ?? state.now)) : undefined;
  const status = scanning
    ? tr('Listening…{0}', elapsed === undefined ? '' : ` ${String(elapsed)} s`)
    : finishedAgo === undefined
      ? state === undefined
        ? tr('Reading the last scan…')
        : tr('Not scanned yet.')
      : tr(
          networks.length === 1 ? 'Last scan {0}{1}: {2} network heard.' : 'Last scan {0}{1}: {2} networks heard.',
          ago(finishedAgo),
          longest > 0 ? ' ' + tr('(took {0} s)', (longest / 1000).toFixed(1)) : '',
          String(networks.length),
        );
  const radarStatus = running
    ? tr('Listening… {0} s', String(elapsed ?? 0))
    : waiting
      ? tr('Listening…')
      : state === undefined
        ? undefined
        : state.state === 'none'
          ? tr('Not scanned yet')
          : networks.length === 0 && state.state === 'done'
            ? tr('Nothing heard')
            : undefined;

  return (
    <div className="flex flex-col gap-4">
      {startError !== undefined && (
        <Alert variant="destructive" role="alert">
          <TriangleAlertIcon />
          <AlertTitle>{tr('The scan didn’t start')}</AlertTitle>
          <AlertDescription>{startError}</AlertDescription>
        </Alert>
      )}
      {state?.state === 'failed' && (
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertTitle>{tr('The scan didn’t finish')}</AlertTitle>
          <AlertDescription>{tr('The router gave up on it. Try again in a moment.')}</AlertDescription>
        </Alert>
      )}
      {!scanning && failed.length > 0 && (
        <Alert variant="warning">
          <TriangleAlertIcon />
          <AlertTitle>{tr('Not every band scanned')}</AlertTitle>
          <AlertDescription>{failed.map((r) => `${bandLabel(r.band ?? r.phy)}: ${r.error ?? ''}`).join('. ')}</AlertDescription>
        </Alert>
      )}
      {radiosPoll.data !== undefined && scannable.length === 0 && (
        <Alert variant="info">
          <InfoIcon />
          <AlertTitle>{tr('No band is on air')}</AlertTitle>
          <AlertDescription>
            <p>
              {trNodes(
                'A band scans from its own network, so turn one on in {0} first.',
                <a href={href('wifi')} className="font-medium text-primary underline underline-offset-4">
                  {tr('Networks & radios')}
                </a>,
              )}
            </p>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <ScanAnswer
            radios={radiosPoll.data}
            networks={networks}
            rules={rules}
            scanned={scanned}
            listening={listening}
            scanning={scanning}
            scannable={scannable}
            status={status}
            stale={stale ? finishedAgo : undefined}
            onScan={(chosen) => void onScan(chosen)}
          />
        </div>

        <Card className="lg:col-span-3">
          <CardHeading
            title={tr('Around the router')}
            description={
              finishedAgo === undefined || scanning ? tr('This router in the middle, the Wi-Fi it hears around it.') : undefined
            }
            status={
              finishedAgo === undefined || scanning
                ? undefined
                : tr(
                    networks.length === 1
                      ? '{0} network, scanned {1}. Pick one for its details.'
                      : '{0} networks, scanned {1}. Pick one for its details.',
                    String(networks.length),
                    ago(finishedAgo),
                  )
            }
          />
          <CardContent className="flex flex-col gap-4">
            {sectors.length === 0 ? (
              <Skeleton className="mx-auto aspect-square w-full max-w-[34rem] rounded-full" />
            ) : (
              <Radar
                sectors={sectors}
                blips={blips}
                own={own}
                scanning={scanning}
                stale={stale}
                focused={hover ?? selected}
                onFocus={setHover}
                onSelect={(b) => {
                  setSelected((s) => (s === b ? undefined : b));
                }}
                status={radarStatus}
              />
            )}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
              <Legend swatch="size-2.5 rounded-full bg-primary">{tr('On your channels')}</Legend>
              <Legend swatch="size-2.5 rounded-full bg-foreground/50">{tr('Elsewhere')}</Legend>
              <Legend swatch="size-2.5 rounded-full border-[1.5px] border-muted-foreground">{tr('Hidden name')}</Legend>
              <Legend swatch="h-2.5 w-4 rounded-sm border-t-2 border-primary bg-primary/10">{tr('Your channels')}</Legend>
            </div>
            <p className="mx-auto max-w-md text-center text-xs text-balance text-muted-foreground">
              {tr(
                'The nearer the middle, the stronger a network is here (the rings are dBm). Its place on the rim is its channel, and its arc the channels it covers.',
              )}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeading
          title={tr('Channel crowding')}
          description={tr('Channels ranked by nearby networks, with stronger signals weighted more heavily.')}
        />
        <CardContent>
          {shown === undefined ? (
            <p className="text-sm text-muted-foreground">
              {state === undefined ? tr('Reading the last scan…') : tr('Scan to see how crowded each channel is.')}
            </p>
          ) : (
            <div
              className={cn(
                'grid gap-6',
                bands.length > 1 && 'lg:grid-cols-[2fr_3fr]',
                bands.length > 2 && 'xl:grid-cols-[2fr_3fr_3fr]',
              )}
            >
              {bands.map((b) => {
                const radio = radios.find((r) => r.band === b);
                const here = networks.filter((n) => n.band === b);
                const allowed = allowedChannels(b, rules);
                const best = radio === undefined ? undefined : quietest(b, radio.width, here, allowed);
                const free = radio === undefined ? undefined : emptyNarrower(b, radio.width, here, allowed);
                return (
                  <section key={b} aria-label={bandLabel(b)} className="flex min-w-0 flex-col gap-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
                      <h3 className="shrink-0 text-sm font-semibold whitespace-nowrap">{bandLabel(b)}</h3>
                      <span className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
                        <Legend swatch="size-2 rounded-sm bg-primary">{tr('Yours')}</Legend>
                        {best !== undefined && radio !== undefined && (
                          <Legend swatch="size-2 rounded-sm bg-success">{quietestLabel(b, radio.width, best.channels)}</Legend>
                        )}
                        {free !== undefined && (
                          <Legend swatch="size-2 rounded-sm bg-success/40">
                            {trNodes('Empty at {0} MHz: {1}', free.width, free.blocks.map(blockLabel).join(', '))}
                          </Legend>
                        )}
                      </span>
                    </div>
                    {scanned.has(b) ? (
                      <ChannelCrowding
                        band={b}
                        loads={channelLoads(b, networks)}
                        own={new Set(radio?.span === undefined ? [] : ownChannelsOf(b, radio.span))}
                        quiet={best?.channels}
                        empty={free?.blocks}
                        marks={b === '5g' ? [36, 64, 100, 120, 144, 165] : [1, 61, 121, 181, 233]}
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {trNodes('The last scan didn’t listen on {0}.', bandLabel(b))}
                      </p>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="gap-0 pb-0">
        <CardHeading
          title={tr('Networks')}
          status={
            networks.length === 0
              ? tr('What the scan hears shows here.')
              : tr('{0} heard. Pick one for its details.', String(networks.length))
          }
        />
        <div className="pt-4">
          <NetworkList
            stale={stale}
            blips={blips}
            bands={bands}
            scanned={shown !== undefined}
            focused={hover}
            selected={selected}
            onFocus={setHover}
            onSelect={(b) => {
              setSelected((s) => (s === b ? undefined : b));
            }}
          />
        </div>
      </Card>

      {selectedNetwork !== undefined && (
        <NetworkSheet
          network={selectedNetwork}
          radios={radios}
          onClose={() => {
            setSelected(undefined);
            setHover(undefined);
          }}
        />
      )}
    </div>
  );
}
