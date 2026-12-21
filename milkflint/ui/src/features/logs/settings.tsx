import { tr, trNodes } from '@/lib/i18n';
import { type ReactElement, useCallback, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { LoadError } from '@/components/page-states';
import { SaveBar } from '@/components/save-bar';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { DiagnosticsCard } from './diagnostics';
import { explain } from '@/components/explain';
import { MoreSettings } from '@/components/more-settings';
import { getLogSettings, type LogSettings, logSettingsChanges } from './api';

const sizes = ['1', '3', '10'];
const intervals = ['5', '10', '30', '60'];

// what the Wi-Fi log adds to its device lines, each with its own switch
const wifiParts: { key: 'channel' | 'mu' | 'rrm' | 'net'; option: string; title: string; hint: string }[] = [
  {
    key: 'channel',
    option: 'wifi_channel',
    get title(): string {
      return tr('Channel use');
    },
    get hint(): string {
      return tr(
        'Record how much time the channel spends on local traffic, nearby networks and interference. Each sample queries the Wi-Fi chip.',
      );
    },
  },
  {
    key: 'mu',
    option: 'wifi_mu',
    get title(): string {
      return tr('MU/OFDMA counters');
    },
    get hint(): string {
      return tr(
        'Record multi-user and beamforming statistics once a minute. The driver polls the Wi-Fi chip twice a second while these counters are enabled.',
      );
    },
  },
  {
    key: 'rrm',
    option: 'wifi_rrm',
    get title(): string {
      return tr('Device signal reports');
    },
    get hint(): string {
      return tr(
        'Request an 802.11k signal report every 10 minutes from supported devices. For devices with connection problems, request up to one report per minute.',
      );
    },
  },
  {
    key: 'net',
    option: 'wifi_net',
    get title(): string {
      return tr('Network Quality');
    },
    get hint(): string {
      return tr('Include gateway, internet and DNS response times alongside the Wi-Fi measurements.');
    },
  },
];

const uci = (option: string): string => `milkflint.logs.${option}`;

export function LogSettingsCard({
  onApplied,
  kfenceAvailable,
}: {
  onApplied: () => void;
  kfenceAvailable: boolean;
}): ReactElement | null {
  const { data, error, loading, reload } = useLoad(getLogSettings);
  const [edit, setEdit] = useState<LogSettings>();
  const applied = useCallback(() => {
    setEdit(undefined);
    reload();
    onApplied();
  }, [reload, onApplied]);
  const { state, apply } = useApply(applied);
  const form = edit ?? data;
  const set = <K extends keyof LogSettings>(key: K, value: LogSettings[K]): void => {
    setEdit((current) => {
      const base = current ?? data;
      return base === undefined ? undefined : { ...base, [key]: value };
    });
  };
  const dirty = edit !== undefined && JSON.stringify(edit) !== JSON.stringify(data);

  if (error !== undefined && data === undefined) return <LoadError error={error} retry={reload} />;
  if (loading || form === undefined) return null;
  const partsOff = wifiParts.filter((p) => !form[p.key]).map((p) => p.title);
  return (
    <>
      <ApplyStatus state={state} />
      <Card>
        <CardHeading title={tr('Log settings')} description={tr('Choose which events to record and how long to keep them.')} />
        <CardContent>
          <div className="grid gap-x-10 xl:grid-cols-2">
            <section aria-labelledby="logs-which" className="flex min-w-0 flex-col">
              <h3 id="logs-which" className="border-b pb-2 text-sm font-semibold">
                {tr('Which logs')}
              </h3>
              <div className="divide-y">
                <Field
                  id="logs-wifi"
                  label={tr('Wi-Fi log')}
                  {...explain(
                    tr(
                      'Record Wi-Fi events, signal strength, speeds, packet retries, failures and queued airtime. NO TX means the router received traffic from a device but sent none back.',
                    ),
                    [uci('wifi')],
                  )}
                >
                  <Switch
                    id="logs-wifi"
                    checked={form.wifi}
                    onCheckedChange={(v) => {
                      set('wifi', v);
                    }}
                  />
                </Field>
                <Field
                  id="logs-radar"
                  label={tr('Radar log')}
                  {...explain(
                    tr(
                      'Save 5 GHz radar checks, detections and channel changes. The router keeps up to 64 KB in /root/milkflint-wifi. These events also appear in Networks & radios.',
                    ),
                    [uci('radar')],
                  )}
                >
                  <Switch
                    id="logs-radar"
                    checked={form.radar}
                    onCheckedChange={(v) => {
                      set('radar', v);
                    }}
                  />
                </Field>
                <Field
                  id="logs-dns"
                  label={tr('DNS log')}
                  {...explain(
                    tr(
                      'Record failed, unanswered or slow DNS requests (over 500 ms), including the domain and device. The router briefly holds all queries in memory to measure response times. Changing this setting restarts DNS and briefly interrupts lookups.',
                    ),
                    [uci('dns'), 'dhcp.@dnsmasq[0].logqueries'],
                  )}
                >
                  <Switch
                    id="logs-dns"
                    checked={form.dns}
                    onCheckedChange={(v) => {
                      set('dns', v);
                    }}
                  />
                </Field>
              </div>
            </section>
            <section aria-labelledby="logs-where" className="flex min-w-0 flex-col max-xl:mt-4">
              <h3 id="logs-where" className="border-b pb-2 text-sm font-semibold">
                {tr('Storage and sampling')}
              </h3>
              <div className="divide-y">
                <Field
                  id="logs-persist"
                  label={tr('Keep logs across restarts')}
                  {...explain(
                    tr(
                      'Keep logs after restarts. When there’s room, the router backs up logs and AdGuard Home DNS requests. These can reveal device names and IP addresses.',
                    ),
                    [uci('persist')],
                  )}
                >
                  <Switch
                    id="logs-persist"
                    checked={form.persist}
                    onCheckedChange={(v) => {
                      set('persist', v);
                    }}
                  />
                </Field>
                <Field
                  id="logs-size"
                  label={tr('Size per log')}
                  {...explain(tr('When a log reaches this size, the router removes its oldest half.'), [uci('size')])}
                >
                  <Select
                    value={form.size}
                    onValueChange={(v) => {
                      set('size', v);
                    }}
                  >
                    <SelectTrigger id="logs-size" className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {sizes.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s} MB
                        </SelectItem>
                      ))}
                      {!sizes.includes(form.size) && <SelectItem value={form.size}>{form.size} MB</SelectItem>}
                    </SelectContent>
                  </Select>
                </Field>
                <Field
                  id="logs-interval"
                  label={tr('Sample every')}
                  {...explain(
                    tr(
                      'Choose how often to sample active Wi-Fi devices and debug counters. Idle devices are sampled once a minute.',
                    ),
                    [uci('wifi_interval')],
                  )}
                >
                  <Select
                    value={form.interval}
                    disabled={!form.wifi && !form.counters && !form.snapshot}
                    onValueChange={(v) => {
                      set('interval', v);
                    }}
                  >
                    <SelectTrigger id="logs-interval" className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {intervals.map((s) => (
                        <SelectItem key={s} value={s}>
                          {trNodes('{0} seconds', s)}
                        </SelectItem>
                      ))}
                      {!intervals.includes(form.interval) && (
                        <SelectItem value={form.interval}>{trNodes('{0} seconds', form.interval)}</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </section>
          </div>
          <MoreSettings
            summary={!form.wifi ? tr('Wi-Fi log off') : partsOff.length === 0 ? undefined : tr('Off: {0}', partsOff.join(', '))}
          >
            <p className="py-3 text-sm text-muted-foreground">
              {form.wifi
                ? tr('Choose which details to include in the Wi-Fi log.')
                : tr('Enable the Wi-Fi log to include these details.')}
            </p>
            <div className="grid gap-x-10 divide-y xl:grid-cols-2 xl:divide-y-0">
              {wifiParts.map((p) => (
                <Field key={p.key} id={`logs-${p.key}`} label={p.title} {...explain(p.hint, [uci(p.option)])}>
                  <Switch
                    id={`logs-${p.key}`}
                    checked={form[p.key]}
                    disabled={!form.wifi}
                    onCheckedChange={(v) => {
                      set(p.key, v);
                    }}
                  />
                </Field>
              ))}
            </div>
          </MoreSettings>
        </CardContent>
      </Card>
      <DiagnosticsCard form={form} set={set} kfenceAvailable={kfenceAvailable} />
      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={false}
        onSave={() => {
          if (data !== undefined) void apply(logSettingsChanges(form, data, kfenceAvailable));
        }}
        onRevert={() => {
          setEdit(undefined);
        }}
      />
    </>
  );
}
