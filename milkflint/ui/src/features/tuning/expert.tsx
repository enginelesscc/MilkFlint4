// Performance tuning's expert options, each with what it does now beside it:
// the CPUs' threads and receive interrupts, how the internet port groups
// what it receives (GRO), how Smart Queue treats ECN and L4S, and the Wi-Fi
// driver's queue. Every control names the option it writes under "Why?".
import { tr, trNodes } from '@/lib/i18n';
import type { ReactElement } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { formatNumber } from '@/lib/format';
import type { Whole } from '../sqm/gso';
import { explain } from '@/components/explain';
import type { GroPort, TuningStatus } from './api';
import type { SetForm } from './essentials';
import {
  AQL_OWN_TOTAL,
  type AqlTotal,
  aqlAutoTotal,
  ecnDropChoices,
  ecnDropLabel,
  ecnNow,
  l4sChoices,
  l4sLabel,
  l4sNow,
  retriesLabel,
  retryChoices,
  rxDelayChoices,
  rxDelayLabel,
  voAggrChoices,
  voAggrLabel,
} from './knobs';
import { NowRow } from './now-row';
import {
  type Aql,
  aqlHighOf,
  aqlInUse,
  type Errors,
  type Gro,
  groLabels,
  groNow,
  groReason,
  groSizes,
  holdMs,
  sizeLabel,
  type TuningData,
  type TuningForm,
  type UdpFwd,
} from './model';

const mf = (section: string, option: string): string => `milkflint.${section}.${option}`;

/** "Hardware offloading is on": a line at the top of a card whose settings it passes by. */
function WedLine({ children }: { children: string }): ReactElement {
  return <p className="py-3 text-sm text-muted-foreground">{children}</p>;
}

export function CpuCard({
  form,
  status,
  rss,
  set,
}: {
  form: TuningForm;
  status: TuningStatus | undefined;
  rss: boolean;
  set: SetForm;
}): ReactElement {
  const now = status?.knobs.rx_delay;
  const choices = [...rxDelayChoices, ...(rxDelayChoices.includes(form.rxDelay) ? [] : [form.rxDelay])];
  return (
    <Card>
      <CardHeading
        title={tr('CPUs and interrupts')}
        description={tr(
          'Where the drivers’ threads run, and how long the Ethernet holds back an interrupt to collect more packets.',
        )}
      />
      <CardContent className="divide-y">
        {rss ? (
          <>
            <Field
              id="wifiAll"
              label={tr('Wi-Fi threads on every CPU')}
              {...explain(
                tr(
                  'The Wi-Fi driver’s threads may run on CPU 0 too, so they wait less for a free CPU under load, for a little more CPU in all. Off keeps them on CPUs 1–3, with the receive rings.',
                ),
                [mf('steering', 'wifi_all')],
              )}
            >
              <Switch
                id="wifiAll"
                checked={form.wifiAll}
                onCheckedChange={(v) => {
                  set('wifiAll', v);
                }}
              />
            </Field>
            <Field
              id="ringsRt"
              label={tr('Internet receive threads first')}
              {...explain(
                tr(
                  'The receive rings’ threads run as soon as they wake (real-time priority) instead of waiting behind other work on their CPU: shorter delays under load, for a little more CPU.',
                ),
                [mf('steering', 'rings_rt')],
              )}
            >
              <Switch
                id="ringsRt"
                checked={form.ringsRt}
                onCheckedChange={(v) => {
                  set('ringsRt', v);
                }}
              />
            </Field>
          </>
        ) : (
          <p className="py-3.5 text-sm text-muted-foreground">
            {tr('The Wi-Fi and receive thread settings are for RSS packet steering, which isn’t in use.')}
          </p>
        )}
        <Field
          id="rxDelay"
          label={tr('Longest receive interrupt delay')}
          {...explain(
            tr(
              'Shorter: received packets reach their CPU sooner, so pings and games wait less while something downloads, for more interrupts and a little more CPU under load. One setting for every port.',
            ),
            [mf('steering', 'rx_delay')],
          )}
        >
          <Select
            value={form.rxDelay === '' ? 'default' : form.rxDelay}
            onValueChange={(v) => {
              set('rxDelay', v === 'default' ? '' : v);
            }}
          >
            <SelectTrigger id="rxDelay">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {choices.map((v) => (
                <SelectItem key={v === '' ? 'default' : v} value={v === '' ? 'default' : v}>
                  {v === ''
                    ? `${rxDelayLabel('')} (default)`
                    : v === '0'
                      ? tr('No limit: the driver’s own choice, up to 260 µs')
                      : rxDelayLabel(v)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {status !== undefined && (
          <NowRow label={tr('In use now')}>
            {now === null || now === undefined ? tr('Not in this image') : rxDelayLabel(now)}
          </NowRow>
        )}
      </CardContent>
    </Card>
  );
}

export function GroCard({
  form,
  data,
  port,
  set,
}: {
  form: TuningForm;
  data: TuningData;
  port: GroPort | undefined;
  set: SetForm;
}): ReactElement {
  const dev = port?.dev ?? tr('the internet port');
  const q = data.sqm;
  const plain = form.gro === 'plain' || (form.gro === 'auto' && port?.auto === 'plain');
  const groHint: Record<Gro, string> = {
    auto: tr(
      'Plain GRO, up to 16 KB a group, when Smart Queue takes GRO packets whole; fraglist GRO otherwise.{0}',
      port === undefined ? '' : ' ' + tr('Now {0}: {1}.', port.auto === 'plain' ? 'plain' : 'fraglist', groReason(port)),
    ),
    fraglist: tr(
      'OpenWrt’s default: a group keeps its packets, so the Wi-Fi port only has to unchain them again, and groups up to 64 KB. Taken whole, a group that size holds Smart Queue’s queue longer, and a ping waits behind it.',
    ),
    plain: tr(
      'The packets are merged into one, in groups no bigger than the largest GRO packet below. Smaller groups let pings and games through Smart Queue sooner. With flow offloading on, UDP costs more CPU (the Wi-Fi port copies and checksums it apart), so UDP GRO forwarding stays off.',
    ),
    off: tr('Every packet goes through Smart Queue and the firewall on its own: far more CPU. For troubleshooting.'),
  };
  return (
    <Card>
      <CardHeading
        title={tr('Receive grouping (GRO)')}
        description={tr('How {0} groups the packets of each download before Smart Queue and the firewall handle them.', dev)}
      />
      <CardContent className="divide-y">
        <Field id="gro" label="GRO" {...explain(groHint[form.gro], [mf('gro', 'mode')])}>
          <Select
            value={form.gro}
            onValueChange={(v) => {
              set('gro', v as Gro);
            }}
          >
            <SelectTrigger id="gro">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">{tr('Automatic (default)')}</SelectItem>
              <SelectItem value="fraglist">{groLabels.fraglist}</SelectItem>
              <SelectItem value="plain">{groLabels.plain}</SelectItem>
              <SelectItem value="off">{groLabels.off}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field
          id="udpFwd"
          label={tr('UDP GRO forwarding')}
          {...explain(
            tr(
              'Lets plain GRO group forwarded UDP too (QUIC, games, VPNs); fraglist GRO groups it anyway. With flow offloading on it costs a Wi-Fi client more than it saves.',
            ),
            [mf('gro', 'udp_fwd')],
          )}
        >
          <Select
            value={form.udpFwd}
            onValueChange={(v) => {
              set('udpFwd', v as UdpFwd);
            }}
          >
            <SelectTrigger id="udpFwd">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">{tr('Automatic: on with plain GRO while flow offloading is off (default)')}</SelectItem>
              <SelectItem value="on">{tr('On')}</SelectItem>
              <SelectItem value="off">{tr('Off')}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field
          id="whole"
          label={tr('Smart Queue takes GRO packets whole')}
          status={q === undefined || q.download <= 0 ? tr('Smart Queue isn’t shaping downloads.') : undefined}
          {...explain(
            q === undefined || q.download <= 0
              ? tr('Whole saves CPU; split lets a ping overtake sooner.')
              : tr(
                  'Whole saves CPU; split lets a ping overtake sooner. A 64 KB group holds the download queue {0} at your {1} Mbit/s{2}. Smart Queue restarts for a moment when this changes.',
                  holdMs(65536, q.download),
                  formatNumber(q.download / 1000),
                  q.multiQueue ? tr(', longer in each multi-queue CAKE queue, which share the speed') : '',
                ),
            [mf('gro', 'whole'), `sqm.${q?.section ?? '<queue>'}.iqdisc_opts (no-split-gso)`],
          )}
        >
          <Select
            value={form.whole}
            disabled={q === undefined}
            onValueChange={(v) => {
              set('whole', v as Whole);
            }}
          >
            <SelectTrigger id="whole">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">{tr('Automatic: from 500 Mbit/s (default)')}</SelectItem>
              <SelectItem value="on">{tr('Always')}</SelectItem>
              <SelectItem value="off">{tr('Never: split each one')}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field
          id="groMax"
          label={tr('Largest GRO packet')}
          {...explain(
            tr(
              'Plain GRO only: fraglist GRO always groups up to 64 KB.{0} Smaller groups hold a Smart Queue queue for less time when it takes them whole, for a little more CPU.',
              plain ? '' : ' ' + tr('Not in use now.'),
            ),
            [mf('gro', 'max_size')],
          )}
        >
          <Select
            value={form.groMax === '' ? 'default' : form.groMax}
            onValueChange={(v) => {
              set('groMax', v === 'default' ? '' : v);
            }}
          >
            <SelectTrigger id="groMax">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[...groSizes, ...(groSizes.includes(form.groMax) ? [] : [form.groMax])].map((v) => (
                <SelectItem key={v === '' ? 'default' : v} value={v === '' ? 'default' : v}>
                  {v === '' ? tr('Automatic: 16 KB when Smart Queue takes groups whole, else 64 KB (default)') : sizeLabel(v)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {port !== undefined && (
          <>
            <NowRow label={tr('In use now on {0}', port.dev)}>{groNow(port)}</NowRow>
            <NowRow label="Smart Queue">{port.whole ? tr('takes GRO packets whole') : tr('splits GRO packets')}</NowRow>
            <NowRow label={tr('Flow offloading')}>{port.offload ? tr('on') : tr('off')}</NowRow>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function EcnCard({
  form,
  status,
  targetMs,
  set,
  wedOn,
}: {
  form: TuningForm;
  status: TuningStatus | undefined;
  /** the queue delay Smart Queue aims for, ms; null if it isn't known */
  targetMs: number | null;
  set: SetForm;
  /** hardware offloading with WED is on, and Smart Queue off for it */
  wedOn: boolean;
}): ReactElement {
  return (
    <Card>
      <CardHeading
        title="Smart Queue: ECN"
        description={tr('How Smart Queue (CAKE) treats traffic that asks to be slowed by marks (ECN) rather than drops.')}
      />
      <CardContent className="divide-y">
        {wedOn && (
          <WedLine>{tr('Hardware offloading (WED) is on and Smart Queue off for it: these wait until it runs again.')}</WedLine>
        )}
        <Field
          id="ecnDrop"
          label={tr('Drop from downloads that ignore the marks')}
          {...explain(
            tr(
              'Some servers answer Smart Queue’s marks and keep sending as fast as before, and their queue grows until Smart Queue drops from them instead, as from a download without ECN; then they slow down. Sooner keeps that queue short; the times are at the Standard latency target, half that at Low (Smart Queue page). L4S traffic has its own setting below.',
            ),
            [mf('cake', 'ecn_drop')],
          )}
        >
          <Select
            value={form.ecnDrop === '' ? 'default' : form.ecnDrop}
            onValueChange={(v) => {
              set('ecnDrop', v === 'default' ? '' : v);
            }}
          >
            <SelectTrigger id="ecnDrop">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[...ecnDropChoices, ...(ecnDropChoices.includes(form.ecnDrop) ? [] : [form.ecnDrop])].map((v) => (
                <SelectItem key={v === '' ? 'default' : v} value={v === '' ? 'default' : v}>
                  {v === ''
                    ? `${ecnDropLabel('')} (default)`
                    : v === '0'
                      ? tr('{0} (as CAKE upstream)', ecnDropLabel(v))
                      : ecnDropLabel(v)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {status !== undefined && (
          <NowRow label={tr('In use now')}>{ecnNow(status.knobs.cake_ecn, status.knobs.cake_loaded)}</NowRow>
        )}
        <Field
          id="l4s"
          label={tr('Mark L4S traffic by how long it waited')}
          {...explain(
            tr(
              'Some apps and servers (Apple’s, for one) use L4S, a kind of ECN that slows down a little for each mark and needs many of them. Smart Queue marks their packets by how long each waited, more of them the longer, from your Latency target up. Sooner keeps their queue shorter at more of their speed. Off, they get only the few marks other ECN traffic gets and hold a longer queue. Other traffic isn’t affected, and the change takes effect at once.',
            ),
            [mf('cake', 'l4s')],
          )}
        >
          <Select
            value={form.l4s === '' ? 'default' : form.l4s}
            onValueChange={(v) => {
              set('l4s', v === 'default' ? '' : v);
            }}
          >
            <SelectTrigger id="l4s">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[...l4sChoices, ...(l4sChoices.includes(form.l4s) ? [] : [form.l4s])].map((v) => (
                <SelectItem key={v === '' ? 'default' : v} value={v === '' ? 'default' : v}>
                  {l4sLabel(v, targetMs)}
                  {v === ''
                    ? ' (default)'
                    : v === '0'
                      ? ' ' + tr('(as CAKE upstream)')
                      : v === '60'
                        ? tr(': shorter queue, less speed')
                        : v === '200'
                          ? tr(': more speed, longer queue')
                          : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {status !== undefined && (
          <NowRow label={tr('L4S in use now')}>{l4sNow(status.knobs.cake_l4s, status.knobs.cake_loaded, targetMs)}</NowRow>
        )}
      </CardContent>
    </Card>
  );
}

export function AqlCard({
  form,
  errors,
  status,
  set,
  wedOn,
}: {
  form: TuningForm;
  errors: Errors;
  status: TuningStatus | undefined;
  set: SetForm;
  /** hardware offloading with WED is on: what it forwards passes these settings by */
  wedOn: boolean;
}): ReactElement {
  const radios = status?.radios ?? [];
  const first = radios[0];
  const same =
    first !== undefined && radios.every((r) => r.low === first.low && r.high === first.high && r.threshold === first.threshold);
  const high = aqlHighOf(form);
  const retriesNow = status?.knobs.wifi_retries ?? null;
  const voAggrNow = status?.knobs.wifi_vo_aggr ?? null;
  return (
    <Card>
      <CardHeading
        title={tr('Wi-Fi driver queue')}
        description={tr(
          'How much airtime of best-effort traffic each device may have waiting in the Wi-Fi driver (AQL), and how often it sends a frame.',
        )}
      />
      <CardContent className="divide-y">
        {wedOn && (
          <WedLine>
            {tr(
              'Hardware offloading (WED) is on: connections it forwards pass these by. They still apply to what goes through the router’s software.',
            )}
          </WedLine>
        )}
        <Field
          id="aql"
          label={tr('Queue limit (AQL)')}
          {...explain(
            tr('Shorter keeps latency down when a device’s Wi-Fi is slower than the download. Every radio takes it at once.'),
            [mf('wifi', 'aql_be')],
          )}
        >
          <Select
            value={form.aql}
            onValueChange={(v) => {
              set('aql', v as Aql);
            }}
          >
            <SelectTrigger id="aql">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">{tr('2,500 / 5,000 µs (default)')}</SelectItem>
              <SelectItem value="off">{tr('5,000 / 12,000 µs (mac80211’s own)')}</SelectItem>
              <SelectItem value="custom">{tr('Custom')}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        {form.aql === 'custom' && (
          <>
            <Field
              id="aqlLow"
              label={tr('Low limit')}
              hint={tr('µs per device, while the radio has more than its total below waiting: usually two or more busy devices.')}
              error={errors.aqlLow}
            >
              <Input
                id="aqlLow"
                inputMode="numeric"
                className="w-28 tabular"
                value={form.aqlLow}
                aria-invalid={errors.aqlLow !== undefined}
                aria-describedby={errors.aqlLow === undefined ? undefined : 'aqlLow-error'}
                onChange={(e) => {
                  set('aqlLow', e.target.value.trim());
                }}
              />
            </Field>
            <Field
              id="aqlHigh"
              label={tr('High limit')}
              hint={tr('µs per device, the rest of the time: with one busy device, nearly always.')}
              error={errors.aqlHigh}
            >
              <Input
                id="aqlHigh"
                inputMode="numeric"
                className="w-28 tabular"
                value={form.aqlHigh}
                aria-invalid={errors.aqlHigh !== undefined}
                aria-describedby={errors.aqlHigh === undefined ? undefined : 'aqlHigh-error'}
                onChange={(e) => {
                  set('aqlHigh', e.target.value.trim());
                }}
              />
            </Field>
          </>
        )}
        <Field
          id="aqlTotal"
          label={tr('Radio’s total')}
          {...explain(
            tr(
              'Once this much airtime is waiting for all devices together, each is held to its low limit, so several busy devices share this total rather than each keeping the high limit waiting. Smaller keeps latency down when the Wi-Fi is full, at a little speed. It never holds back a device on its own, and every radio takes it at once.',
            ),
            [mf('wifi', 'aql_threshold')],
          )}
          error={errors.aqlTotal}
        >
          <Select
            value={form.aqlTotal}
            onValueChange={(v) => {
              set('aqlTotal', v as AqlTotal);
            }}
          >
            <SelectTrigger id="aqlTotal">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">
                {Number.isNaN(high)
                  ? tr('Automatic: 1.2 times the high limit (default)')
                  : form.aql === 'off'
                    ? tr('{0} µs (default with mac80211’s limits)', formatNumber(aqlAutoTotal(high, true)))
                    : tr('{0} µs, 1.2 times the high limit (default)', formatNumber(aqlAutoTotal(high, false)))}
              </SelectItem>
              {(form.aql !== 'off' || form.aqlTotal === 'own') && (
                <SelectItem value="own">{trNodes('{0} µs (mac80211’s own)', formatNumber(AQL_OWN_TOTAL))}</SelectItem>
              )}
              <SelectItem value="custom">{tr('Custom')}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        {form.aqlTotal === 'custom' && (
          <Field
            id="aqlTotalCustom"
            label={tr('Custom total')}
            hint={tr('µs, from the high limit{0} to 50,000.', Number.isNaN(high) ? '' : ` (${formatNumber(high)})`)}
          >
            <Input
              id="aqlTotalCustom"
              inputMode="numeric"
              className="w-28 tabular"
              value={form.aqlTotalCustom}
              aria-invalid={errors.aqlTotal !== undefined}
              onChange={(e) => {
                set('aqlTotalCustom', e.target.value.trim());
              }}
            />
          </Field>
        )}
        {status !== undefined &&
          (same || first === undefined ? (
            <NowRow
              label={
                radios.length > 1 ? tr('Queue limit in use now, {0} radios', String(radios.length)) : tr('Queue limit in use now')
              }
            >
              {first === undefined ? tr('no radios') : aqlInUse(first)}
            </NowRow>
          ) : (
            radios.map((r) => (
              <NowRow key={r.phy} label={tr('Queue limit in use now, {0}', r.phy)}>
                {aqlInUse(r)}
              </NowRow>
            ))
          ))}
        <Field
          id="retries"
          label={tr('Sends per frame')}
          {...explain(
            tr(
              'How many times the driver sends a data frame before it gives up on it. Fewer: when the air is busy, a device’s later frames wait less behind one that keeps failing, and TCP resends what was given up. For a crowded neighbourhood; otherwise leave it.',
            ),
            [mf('wifi', 'retries')],
          )}
        >
          <Select
            value={form.retries === '' ? 'default' : form.retries}
            onValueChange={(v) => {
              set('retries', v === 'default' ? '' : v);
            }}
          >
            <SelectTrigger id="retries">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[...retryChoices, ...(retryChoices.includes(form.retries) ? [] : [form.retries])].map((v) => (
                <SelectItem key={v === '' ? 'default' : v} value={v === '' ? 'default' : v}>
                  {v === '' ? tr('{0} (default, as stock)', retriesLabel('')) : retriesLabel(v)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {retriesNow !== null && <NowRow label={tr('Sends in use now')}>{retriesLabel(retriesNow)}</NowRow>}
        <Field
          id="voAggr"
          label={tr('Voice queue aggregation')}
          {...explain(
            tr(
              'Sends traffic marked as voice in groups of frames, as everything else is sent. Without it, a device that has just joined and gets nothing else can stay at the lowest rate, and even a modest flow then takes the air from everyone. Stock OpenWrt leaves it off: turn it off if a device starts dropping out during calls.',
            ),
            [mf('wifi', 'vo_aggr')],
          )}
        >
          <Select
            value={form.voAggr === '' ? 'on' : form.voAggr}
            onValueChange={(v) => {
              set('voAggr', v === 'on' ? '' : v);
            }}
          >
            <SelectTrigger id="voAggr">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {voAggrChoices.map((v) => (
                <SelectItem key={v === '' ? 'on' : v} value={v === '' ? 'on' : v}>
                  {voAggrLabel(v)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {voAggrNow !== null && (
          <NowRow label={tr('Voice queue aggregation in use now')}>{voAggrNow ? tr('On') : tr('Off')}</NowRow>
        )}
      </CardContent>
    </Card>
  );
}
