// Show wake schedules and requests for each active band.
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
    c.accepted > 0 ? tr('{0} accepted', String(c.accepted)) : undefined,
    offered > 0 ? tr('{0} with a different schedule proposed', String(offered)) : undefined,
    c.rejected > 0 ? tr('{0} rejected', String(c.rejected)) : undefined,
    c.lost > 0 ? tr('{0} lost on restart', String(c.lost)) : undefined,
  ].filter((p) => p !== undefined);
  return parts.length === 0
    ? tr('No device has requested a wake schedule since the radio started.')
    : tr('Wake requests since startup: {0}.', parts.join(', '));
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
  const [ending, setEnding] = useState(false);
  const t = band.twt;

  if (t === undefined || band.device === undefined) {
    return <p className="text-sm text-muted-foreground">{tr('Wake schedule information is unavailable.')}</p>;
  }
  if (!t.running) return <p className="text-sm text-muted-foreground">{tr('Wi-Fi is off on this band.')}</p>;
  if (!t.offered)
    return (
      <p className="text-sm text-muted-foreground">
        {tr('To offer wake schedules, enable Target Wake Time on this band and use Wi-Fi 6 or later.')}
      </p>
    );

  const device = band.device;
  const end = (mac: string, flow: number): void => {
    setError(undefined);
    setEnding(true);
    endTwt(device, mac, String(flow))
      .then(reload, (e: unknown) => {
        setError(e instanceof Error ? e.message : tr('The radio could not end the wake schedule.'));
      })
      .finally(() => {
        setEnding(false);
      });
  };
  const line = requests(t);

  return (
    <>
      <p className="text-sm">
        {t.stations === 0
          ? tr('No devices connected.')
          : tr('Devices that support Target Wake Time on this band: {0} of {1}.', String(t.capable.length), String(t.stations))}
      </p>
      {t.agreements.length > 0 && (
        <ul className="flex flex-col gap-2">
          {t.agreements.map((a) => (
            <li key={`${a.sta}-${String(a.id)}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{names.get(a.sta) ?? a.sta}</span>
                <span className="text-xs text-muted-foreground">
                  {twtScheduleLabel(a.interval_us, a.wake_us)}
                  {a.announced === 1 ? tr(', announces when it wakes') : ''}
                  {a.trigger === 1 ? tr(', transmits on request') : ''}
                </span>
              </div>
              {t.can_end === true && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={ending}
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
