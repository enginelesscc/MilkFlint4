// What beamforming each band runs with now, from hostapd's config for each
// radio. OpenWrt turns on every kind the radio supports (wifi-scripts'
// defaults); each band's More settings on Networks & radios have switches for
// beamforming and MU-MIMO, which some Wi-Fi cards handle badly.
import { tr, trNodes } from '@/lib/i18n';
import { CheckIcon, MinusIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Card, CardContent } from '@/components/ui/card';
import { usePoll } from '@/hooks/use-poll';
import { type Beamforming, getBeamforming, getWirelessStatus } from '@/lib/api/wireless';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';

interface Band {
  radio: string;
  band: string;
  beamforming: Beamforming | undefined;
}

async function loadBands(): Promise<Band[]> {
  const status = await getWirelessStatus();
  return Promise.all(
    // a radio that's turned off has nothing to report
    Object.entries(status)
      .filter(([, r]) => r.disabled !== true)
      .map(async ([radio, r]): Promise<Band> => {
        const phy = r.iwinfo?.phy;
        return {
          radio,
          band: r.config?.band ?? '',
          beamforming: phy === undefined ? undefined : await getBeamforming(phy, r.config?.radio).catch(() => undefined),
        };
      }),
  );
}

function bandLabel(band: string): string {
  return band === '2g' ? '2.4 GHz' : band === '5g' ? '5 GHz' : band === '6g' ? '6 GHz' : band;
}

function Item({ on, children }: { on: boolean; children: string }): ReactElement {
  return (
    <li className={cn('flex items-center gap-2 text-sm', !on && 'text-muted-foreground')}>
      {on ? <CheckIcon className="size-4 shrink-0 text-success" /> : <MinusIcon className="size-4 shrink-0" />}
      {children}
      {!on && <span className="sr-only">{tr('(off)')}</span>}
    </li>
  );
}

function Generation({
  title,
  su,
  mu,
  receives,
  antennas,
}: {
  title: string;
  su: boolean;
  mu: boolean;
  receives: boolean;
  antennas?: number | null | undefined;
}): ReactElement {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{title}</span>
      <ul className="flex flex-col gap-1">
        <Item on={su}>
          {tr(
            'Single-user beamforming{0}',
            su && typeof antennas === 'number' ? tr(', with up to {0} antennas', String(antennas)) : '',
          )}
        </Item>
        <Item on={mu}>{tr('Multi-user beamforming (MU-MIMO)')}</Item>
        <Item on={receives}>{tr('Receives beamformed signals')}</Item>
      </ul>
    </div>
  );
}

export function BeamformingCard({ className }: { className?: string }): ReactElement | null {
  const bands = usePoll(loadBands, 30_000).data;
  if (bands === undefined || bands.length === 0) return null;

  return (
    <Card className={className}>
      <CardHeading
        title="Beamforming"
        description={tr(
          'Beamforming directs the Wi-Fi signal toward connected devices. Each band lists the features currently in use.',
        )}
        status={
          <>
            {trNodes(
              'Change beamforming settings in {0}.',
              <a href={href('wifi')} className="font-medium link">
                {tr('Networks & radios')}
              </a>,
            )}
          </>
        }
      />
      <CardContent className="@container">
        <div className="grid gap-x-8 gap-y-5 @min-[36rem]:grid-cols-2">
          {bands.map((b) => {
            const bf = b.beamforming;
            return (
              <div key={b.radio} className="flex min-w-0 flex-col gap-3">
                <h3 className="border-b pb-2 text-sm font-semibold">{bandLabel(b.band)}</h3>
                {bf === undefined ? (
                  <p className="text-sm text-muted-foreground">{tr('Beamforming status is unavailable.')}</p>
                ) : !bf.running ? (
                  <p className="text-sm text-muted-foreground">{tr('This network is off.')}</p>
                ) : bf.he === null && bf.vht === null && bf.eht === null ? (
                  <p className="text-sm text-muted-foreground">{tr('The current Wi-Fi mode does not support beamforming.')}</p>
                ) : (
                  <>
                    {bf.eht !== null && (
                      <Generation
                        title="Wi-Fi 7 (802.11be)"
                        su={bf.eht.su_beamformer}
                        mu={bf.eht.mu_beamformer}
                        receives={bf.eht.su_beamformee}
                      />
                    )}
                    {bf.he !== null && (
                      <Generation
                        title="Wi-Fi 6 (802.11ax)"
                        su={bf.he.su_beamformer}
                        mu={bf.he.mu_beamformer}
                        receives={bf.he.su_beamformee}
                      />
                    )}
                    {bf.vht !== null && (
                      <Generation
                        title="Wi-Fi 5 (802.11ac)"
                        su={bf.vht.su_beamformer}
                        mu={bf.vht.mu_beamformer}
                        receives={bf.vht.su_beamformee || bf.vht.mu_beamformee}
                        antennas={bf.vht.sounding_dimensions}
                      />
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
