// Target Wake Time on each band now: which devices can ask for it, the agreements
// the radio has, and how requests have gone. Its settings are above it, on the
// Wi-Fi driver page's Target Wake Time card.
import { tr } from '@/lib/i18n';
import { type ReactElement, useState } from 'react';
import { Button } from '@/components/ui/button';
import { usePoll } from '@/hooks/use-poll';
import { getLeases } from '@/lib/api/network';
import { endTwt, getTwt, getWirelessStatus, type TwtStatus } from '@/lib/api/wireless';
import { twtScheduleLabel } from './twt';

interface Band {
  radio: string;
  band: string;
  device: string | undefined;
  twt: TwtStatus | undefined;
}

interface Loaded {
  bands: Band[];
  names: Map<string, string>;
}

async function load(): Promise<Loaded> {
  const [status, leases] = await Promise.all([getWirelessStatus(), getLeases().catch(() => [])]);
  const bands = await Promise.all(
    // a radio that's turned off has nothing to report
    Object.entries(status)
      .filter(([, r]) => r.disabled !== true)
      .map(async ([radio, r]): Promise<Band> => {
        const device = r.iwinfo?.phy;
        return {
          radio,
          band: r.config?.band ?? '',
          device,
          twt: device === undefined ? undefined : await getTwt(device, r.config?.radio).catch(() => undefined),
        };
      }),
  );
  return {
    bands,
    names: new Map(leases.flatMap((l) => (l.hostname === undefined ? [] : [[l.macaddr.toLowerCase(), l.hostname]]))),
  };
}

function bandLabel(band: string): string {
  return band === '2g' ? '2.4 GHz' : band === '5g' ? '5 GHz' : band === '6g' ? '6 GHz' : band;
}

function requests(t: TwtStatus): string | undefined {
  const c = t.counters;
  if (c === null) return undefined;
  const offered = c.alternate + c.dictate;
  const parts = [
    c.accepted > 0 ? tr('{0} agreed', String(c.accepted)) : undefined,
    offered > 0 ? tr('{0} offered other terms', String(offered)) : undefined,
    c.rejected > 0 ? tr('{0} turned down', String(c.rejected)) : undefined,
    c.lost > 0 ? tr('{0} ended by a radio restart', String(c.lost)) : undefined,
  ].filter((p) => p !== undefined);
  return parts.length === 0
    ? tr('No device has asked since the radio started.')
    : tr('Since the radio started: {0}.', parts.join(', '));
}

function BandStatus({
  band,
  names,
  reload,
}: {
  band: Band;
  names: ReadonlyMap<string, string>;
  reload: () => void;
}): ReactElement {
  const [error, setError] = useState<string>();
  const t = band.twt;

  if (t === undefined || band.device === undefined) {
    return <p className="text-sm text-muted-foreground">{tr('Unknown: this firmware doesn’t report it.')}</p>;
  }
  if (!t.running) return <p className="text-sm text-muted-foreground">{tr('Off while this band’s network is off.')}</p>;
  if (!t.offered)
    return (
      <p className="text-sm text-muted-foreground">
        {tr('Not offered: it’s off for this band above, or the band’s Wi-Fi mode is older than Wi-Fi 6.')}
      </p>
    );

  const device = band.device;
  const end = (mac: string, flow: number): void => {
    setError(undefined);
    endTwt(device, mac, String(flow)).then(reload, (e: unknown) => {
      setError(e instanceof Error ? e.message : tr('The radio didn’t end it.'));
    });
  };
  const line = requests(t);

  return (
    <>
      <p className="text-sm">
        {t.stations === 0
          ? tr('No devices connected.')
          : tr(
              '{0} of {1} connected {2} can ask for it.',
              String(t.capable.length),
              String(t.stations),
              t.stations === 1 ? tr('device says it') : tr('devices say they'),
            )}
      </p>
      {t.agreements.length > 0 && (
        <ul className="flex flex-col gap-2">
          {t.agreements.map((a) => (
            <li key={`${a.sta}-${String(a.id)}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{names.get(a.sta) ?? a.sta}</span>
                <span className="text-xs text-muted-foreground">
                  {twtScheduleLabel(a.interval_us, a.wake_us)}
                  {a.announced === 1 ? tr(', says when it’s awake') : ''}
                  {a.trigger === 1 ? tr(', sends when asked') : ''}
                </span>
              </div>
              {t.can_end === true && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    end(a.sta, a.id);
                  }}
                >
                  {tr('End')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {line !== undefined && <p className="text-xs text-muted-foreground">{line}</p>}
      {error !== undefined && <p className="text-xs text-destructive">{error}</p>}
    </>
  );
}

/** Target Wake Time on each band now, for the card on the Wi-Fi driver page, under its settings. */
export function TwtLive(): ReactElement {
  const { data, refresh } = usePoll(load, 15_000);
  if (data === undefined) return <p className="text-sm text-muted-foreground">{tr('Reading the radios…')}</p>;
  const order = (band: string): number => ['2g', '5g', '6g'].indexOf(band);
  const bands = [...data.bands].sort((a, b) => order(a.band) - order(b.band));
  return (
    // the bands side by side like the settings above, each under its own hairline: no boxes
    <div className="@container">
      <div className="grid gap-x-8 gap-y-5 @min-[44rem]:grid-cols-2">
        {bands.map((b) => (
          <div key={b.radio} className="flex min-w-0 flex-col gap-2">
            <h4 className="border-b pb-2 text-sm font-semibold">{bandLabel(b.band)}</h4>
            <BandStatus band={b} names={data.names} reload={refresh} />
          </div>
        ))}
      </div>
    </div>
  );
}
