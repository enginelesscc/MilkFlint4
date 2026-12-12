// The Nearby networks page's opening answer: for each of this router's bands,
// how crowded its channel is and where it's quietest, by the last scan; then
// the scan itself (every band, or one) and what it costs.
import { tr, trNodes } from '@/lib/i18n';
import { ChevronRightIcon, ClockIcon, InfoIcon, LoaderCircleIcon, RadarIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Note } from '@/components/note';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { RegRule } from '@/lib/api/wireless';
import { href } from '@/lib/router';
import type { ScannedNetwork } from './api';
import { type BandAnswer, bandAnswer, type BandState, type Block, blockLabel, howLong, type Radio } from './model';
import { bandLabel } from './spectrum';

const stateBadge: Record<BandState, ReactElement> = {
  get off() {
    return <Badge variant="outline">{tr('Off')}</Badge>;
  },
  get unscanned() {
    return <Badge variant="secondary">{tr('Not scanned')}</Badge>;
  },
  get clear() {
    return <Badge variant="success">{tr('Clear')}</Badge>;
  },
  get shared() {
    return <Badge variant="info">{tr('Shared')}</Badge>;
  },
  get quieter() {
    return <Badge variant="warning">{tr('Quieter elsewhere')}</Badge>;
  },
};

const getRadarNote = () => ' ' + tr('(radar channels: it listens for radar for a minute before it starts)');

function blocksText(blocks: readonly Block[]): string {
  return blocks.map((b) => `${blockLabel(b.channels)}${b.dfs ? getRadarNote() : ''}`).join(' ' + tr('or') + ' ');
}

function Link({ children }: { children: ReactNode }): ReactElement {
  return (
    <a href={href('wifi')} className="inline-flex items-center gap-0.5 font-medium link underline-offset-4">
      {children}
      <ChevronRightIcon className="size-4" aria-hidden />
    </a>
  );
}

/** What the scan says about the band, in sentences. */
function BandText({ radio, a }: { radio: Radio; a: BandAnswer }): ReactElement {
  const band = bandLabel(radio.band);
  const yours = radio.width > 20 ? tr('your channels') : tr('your channel');
  if (a.state === 'off')
    return (
      <p className="text-sm text-muted-foreground">
        {trNodes('Not on air now, so it has no channel to share. {0}', <Link>{tr('Networks & radios')}</Link>)}
      </p>
    );
  if (a.state === 'unscanned')
    return <p className="text-sm text-muted-foreground">{trNodes('Scan it to see who shares {0}.', yours)}</p>;
  const loudest =
    a.loudest === undefined
      ? ''
      : tr(
          ', the loudest {0}{1}',
          a.loudest.ssid ?? 'a hidden one',
          a.loudest.signal === null ? '' : ' ' + tr('at {0} dBm', String(a.loudest.signal)),
        );
  return (
    <>
      <p className="text-sm">
        {a.sharing === 0
          ? tr('No other network overlaps {0}.', yours)
          : tr(
              '{0} other network{1} {2}{3}.',
              String(a.sharing),
              a.sharing === 1 ? ' overlaps' : tr('s overlap'),
              yours,
              loudest,
            )}{' '}
        <span className="text-muted-foreground">
          {a.heard === 0 ? tr('Nothing else heard on {0}.', band) : tr('{0} heard on {1} in all.', String(a.heard), band)}
        </span>
      </p>
      {a.move !== undefined ? (
        <p className="text-sm">
          {trNodes(
            'Quieter at {0} MHz: channel {1}{2}. {3}',
            radio.width,
            blockLabel(a.move.channels),
            a.move.dfs ? getRadarNote() : '',
            <Link>{tr('Change it')}</Link>,
          )}
        </p>
      ) : (
        a.heard > 0 && (
          <p className="text-sm text-muted-foreground">{trNodes('As quiet as anywhere on {0} at {1} MHz.', band, radio.width)}</p>
        )
      )}
      {a.free !== undefined && (
        <Note tone="info" icon={<InfoIcon />} className="text-muted-foreground">
          {trNodes(
            'No other network at all on channel {0}: room for {1} {2} MHz network there. Yours is {3} MHz, which no empty stretch here fits.',
            blocksText(a.free.blocks),
            a.free.width === 80 ? 'an' : 'a',
            a.free.width,
            radio.width,
          )}
        </Note>
      )}
    </>
  );
}

function BandRow({
  radio,
  a,
  listening,
  scanOne,
}: {
  radio: Radio;
  a: BandAnswer;
  /** This band is being scanned now. */
  listening: boolean;
  /** The button that scans this band alone, where there's a choice. */
  scanOne: ReactNode;
}): ReactElement {
  return (
    <li className="flex flex-col gap-2 px-5 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">{bandLabel(radio.band)}</h3>
            {listening ? (
              <Badge variant="info">
                <LoaderCircleIcon className="motion-safe:animate-spin" aria-hidden />
                {tr('Listening')}
              </Badge>
            ) : (
              stateBadge[a.state]
            )}
          </div>
          {a.where !== undefined && (
            <p className="text-xs text-muted-foreground tabular">
              {trNodes('Yours: {0} · {1} MHz{2}', a.where, radio.width, radio.auto ? ' ' + tr('· picked by Auto') : '')}
            </p>
          )}
        </div>
        {scanOne}
      </div>
      <BandText radio={radio} a={a} />
    </li>
  );
}

export function ScanAnswer({
  radios,
  networks,
  rules,
  scanned,
  listening,
  scanning,
  scannable,
  status,
  stale,
  onScan,
}: {
  /** Undefined while they load. */
  radios: readonly Radio[] | undefined;
  networks: readonly ScannedNetwork[];
  rules: readonly RegRule[] | undefined;
  /** The bands the last scan listened on. */
  scanned: ReadonlySet<string>;
  /** The AP ifnames (or legacy phys) being scanned now. */
  listening: ReadonlySet<string>;
  scanning: boolean;
  /** The radios that can scan: on air. */
  scannable: readonly Radio[];
  /** The last scan, in a line. */
  status: string;
  /** Seconds since the last scan, when it's old enough to say so. */
  stale: number | undefined;
  onScan: (radios: readonly Radio[]) => void;
}): ReactElement {
  const all =
    scannable.length === 2
      ? tr('Scan both bands')
      : scannable.length > 2
        ? tr('Scan every band')
        : scannable[0] === undefined
          ? tr('Scan')
          : tr('Scan {0}', bandLabel(scannable[0].band));
  return (
    <Card className="gap-0 pb-0">
      <CardHeading title={tr('Your channels')} description={tr('Channel activity near the router at the last scan.')} />
      {radios === undefined ? (
        <div className="flex flex-col gap-3 px-5 py-4">
          <Skeleton className="h-20 rounded-lg" />
          <Skeleton className="h-20 rounded-lg" />
        </div>
      ) : (
        <ul className="mt-2 divide-y border-t">
          {radios.map((r) => {
            const canScan = scannable.includes(r);
            return (
              <BandRow
                key={r.radio}
                radio={r}
                a={bandAnswer(r, networks, rules, scanned.has(r.band))}
                listening={
                  scanning &&
                  ((r.ifname !== undefined && listening.has(r.ifname)) || (r.phy !== undefined && listening.has(r.phy)))
                }
                scanOne={
                  scannable.length > 1 &&
                  canScan && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={scanning}
                      aria-label={tr('Scan {0} only', bandLabel(r.band))}
                      onClick={() => {
                        onScan([r]);
                      }}
                    >
                      {tr('Scan this band')}
                    </Button>
                  )
                }
              />
            );
          })}
        </ul>
      )}
      <div className="flex flex-col gap-3 border-t px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <p className="text-sm font-medium tabular">{status}</p>
          {scannable.length > 0 && (
            <Button
              disabled={scanning}
              onClick={() => {
                onScan(scannable);
              }}
            >
              {scanning ? <LoaderCircleIcon className="motion-safe:animate-spin" /> : <RadarIcon />}
              {scanning ? tr('Scanning…') : all}
            </Button>
          )}
        </div>
        {stale !== undefined && (
          <Note tone="warning" icon={<ClockIcon />}>
            {trNodes(
              'It’s been {0} since that scan. Networks come and go, and change channel, so scan again for what’s there now.',
              howLong(stale),
            )}
          </Note>
        )}
        <p className="text-xs text-muted-foreground">
          {tr(
            'Bands scan one after another. While a band scans, its devices can’t send or receive: a second or a few, as it listens on every channel.',
          )}
        </p>
      </div>
    </Card>
  );
}
