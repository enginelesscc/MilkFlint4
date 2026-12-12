// Zones (fw4 zone, forwarding and defaults sections) as OpenWrt lays them
// out: one row per zone with the networks it covers, its three policies
// (input: connections to the router; output: from the router; forward:
// between its own networks), masquerading, MSS clamping and the zones it may
// forward to; the defaults for what no zone covers; then NAT rules. A zone or
// the defaults open in a side sheet that shows the section as it will be
// saved. Only what changed is written, so a policy a zone takes from the
// defaults stays unset.
import { tr, trNodes } from '@/lib/i18n';
import { CheckIcon, PlusIcon, SettingsIcon, ShieldIcon, SquarePenIcon, Trash2Icon } from 'lucide-react';
import { type ReactElement, useId, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import type { Change, Section } from '@/lib/api/uci';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';
import { useWed } from '../tuning/use-wed';
import { WedNotice } from '../tuning/wed-notice';
import type { Counters, FirewallData } from './api';
import { type Actions, rowClick } from './forms';
import {
  editSection,
  enabledChange,
  isInternetZone,
  managedBy,
  type Policy,
  SYN_RATE_FW4,
  SYN_RATE_MILKFLINT,
  synRateError,
  synRateLabel,
  synRateText,
  synRateValues,
  type Values,
  type Zone,
  zoneTitle,
  zoneUsers,
} from './model';
import { NatTable } from './nat';
import { Segmented, SwitchRow } from './parts';
import { FieldLabel, Opt, UciPreview } from './sheet-parts';
import { GroupHeader, HeadRow, HeaderButton, RowButton, VerdictBadge } from './table-parts';

const policies = [
  {
    value: 'ACCEPT',
    get label(): string {
      return tr('accept');
    },
  },
  {
    value: 'REJECT',
    get label(): string {
      return tr('reject');
    },
  },
  {
    value: 'DROP',
    get label(): string {
      return tr('drop');
    },
  },
] as const;

const policyHints: Record<Policy, string> = {
  get ACCEPT(): string {
    return tr('Let it through.');
  },
  get REJECT(): string {
    return tr('Block it with a reply, so the other end knows at once.');
  },
  get DROP(): string {
    return tr('Block it silently: the other end hears nothing.');
  },
};

/** A policy as three choices, with what the chosen one does under it. */
function PolicyField({
  label,
  opt,
  hint,
  value,
  onChange,
}: {
  label: string;
  opt: string;
  hint: string;
  value: Policy;
  onChange: (p: Policy) => void;
}): ReactElement {
  return (
    <div className="grid gap-1.5">
      <FieldLabel label={label} opt={opt} />
      <p className="-mt-1 text-xs text-muted-foreground">{hint}</p>
      <Segmented<Policy> label={label} value={value} options={policies} onChange={onChange} />
      <p className="text-xs text-muted-foreground">{policyHints[value]}</p>
    </div>
  );
}

const pairKey = (src: string, dest: string): string => `${src}>${dest}`;

/** Forwardings that are on, as "src>dest". */
function forwardingsOn(data: FirewallData): Set<string> {
  return new Set(data.cfg.forwardings.filter((f) => f.enabled).map((f) => pairKey(f.src, f.dest)));
}

/**
 * Turn forwardings on and off, as LuCI does: one that's no longer wanted is
 * deleted, one that's wanted is turned back on if it's there but off, or
 * added.
 */
function forwardingChanges(
  data: FirewallData,
  want: ReadonlySet<string>,
  scope: (src: string, dest: string) => boolean,
): Change[] {
  const on = forwardingsOn(data);
  const changes: Change[] = [];
  for (const f of data.cfg.forwardings) {
    if (scope(f.src, f.dest) && f.enabled && !want.has(pairKey(f.src, f.dest)))
      changes.push({ op: 'delete', config: 'firewall', section: f.section });
  }
  for (const p of want) {
    if (on.has(p)) continue;
    const [src = '', dest = ''] = p.split('>');
    const off = data.cfg.forwardings.find((f) => f.src === src && f.dest === dest);
    changes.push(
      off === undefined
        ? { op: 'add', config: 'firewall', type: 'forwarding', values: { src, dest } }
        : enabledChange(off.section, true),
    );
  }
  return changes;
}

interface ZoneForm {
  name: string;
  networks: string[];
  input: Policy;
  output: Policy;
  forward: Policy;
  masq: boolean;
  mtuFix: boolean;
  /** zones it may start connections to */
  to: string[];
  /** zones that may start connections to it */
  from: string[];
}

function zoneForm(zone: Zone | undefined, data: FirewallData): ZoneForm {
  const wan = data.cfg.zones.find(isInternetZone)?.name;
  if (zone === undefined) {
    return {
      name: '',
      networks: [],
      input: 'REJECT',
      output: 'ACCEPT',
      forward: 'REJECT',
      masq: false,
      mtuFix: false,
      to: wan === undefined ? [] : [wan],
      from: [],
    };
  }
  const on = data.cfg.forwardings.filter((f) => f.enabled);
  return {
    name: zone.name,
    networks: zone.networks,
    input: zone.input,
    output: zone.output,
    forward: zone.forward,
    masq: zone.masq,
    mtuFix: zone.mtuFix,
    to: on.filter((f) => f.src === zone.name).map((f) => f.dest),
    from: on.filter((f) => f.dest === zone.name).map((f) => f.src),
  };
}

function zoneChanges(f: ZoneForm, zone: Zone | undefined, data: FirewallData): Change[] {
  const was = zoneForm(zone, data);
  const values: Values = {};
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  if (zone === undefined) values['name'] = f.name;
  if (zone === undefined || !same(f.networks, was.networks)) values['network'] = f.networks;
  if (zone === undefined || f.input !== was.input) values['input'] = f.input;
  if (zone === undefined || f.output !== was.output) values['output'] = f.output;
  if (zone === undefined || f.forward !== was.forward) values['forward'] = f.forward;
  if (f.masq !== was.masq) values['masq'] = f.masq ? '1' : undefined;
  if (f.mtuFix !== was.mtuFix) values['mtu_fix'] = f.mtuFix ? '1' : undefined;
  const section = zone === undefined ? undefined : data.sections.find((s) => s['.name'] === zone.section);
  const changes = Object.keys(values).length === 0 ? [] : editSection('zone', section, values);
  const want = new Set([...f.to.map((d) => pairKey(f.name, d)), ...f.from.map((s) => pairKey(s, f.name))]);
  changes.push(...forwardingChanges(data, want, (src, dest) => src === f.name || dest === f.name));
  return changes;
}

/** Zone chips to pick from: other zones, each on or off. */
function ZoneChips({
  id,
  zones,
  value,
  onChange,
  label,
}: {
  id: string;
  zones: readonly string[];
  value: readonly string[];
  onChange: (v: string[]) => void;
  label: string;
}): ReactElement {
  if (zones.length === 0) return <p className="text-xs text-muted-foreground">{tr('No other zones.')}</p>;
  return (
    <div id={id} className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {zones.map((z) => {
        const on = value.includes(z);
        return (
          <button
            key={z}
            type="button"
            aria-pressed={on}
            onClick={() => {
              onChange(on ? value.filter((x) => x !== z) : [...value, z]);
            }}
            className={cn(
              'flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs transition-colors',
              on ? 'border-primary/40 bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent',
            )}
          >
            {on && <CheckIcon className="size-3" />}
            {z}
          </button>
        );
      })}
    </div>
  );
}

function ZoneSheet({
  zone,
  data,
  onClose,
  onSave,
}: {
  zone: Zone | undefined;
  data: FirewallData;
  onClose: () => void;
  onSave: (c: Change[]) => void;
}): ReactElement {
  const id = useId();
  const [f, setF] = useState(() => zoneForm(zone, data));
  const set = <K extends keyof ZoneForm>(key: K, value: ZoneForm[K]): void => {
    setF((x) => ({ ...x, [key]: value }));
  };
  const nameError =
    zone !== undefined
      ? undefined
      : !/^[A-Za-z][A-Za-z0-9_]{0,10}$/.test(f.name)
        ? tr('Up to 11 letters, digits and _, starting with a letter.')
        : data.cfg.zones.some((z) => z.name === f.name)
          ? tr('There’s a zone with that name already.')
          : undefined;
  const changes = nameError === undefined ? zoneChanges(f, zone, data) : [];
  const section = zone === undefined ? undefined : data.sections.find((s) => s['.name'] === zone.section);
  const others = data.cfg.zones.filter((z) => z.name !== zone?.name).map((z) => z.name);
  const elsewhere = new Map<string, string>();
  for (const z of data.cfg.zones) if (z.name !== zone?.name) for (const n of z.networks) elsewhere.set(n, z.name);
  const networks = [...new Set([...data.networks.map((n) => n.name), ...f.networks])];
  const internet = f.name === 'wan' || f.networks.includes('wan') || f.networks.includes('wan6');
  const forwardNotes = changes.flatMap((c) => {
    if (c.op === 'add' && c.type === 'forwarding')
      return [tr('adds {0} → {1}', String(c.values['src']), String(c.values['dest']))];
    if (c.op === 'delete') {
      const fw = data.cfg.forwardings.find((x) => x.section === c.section);
      return fw === undefined ? [] : [tr('removes {0} → {1}', fw.src, fw.dest)];
    }
    if (c.op === 'unset' && c.options.includes('enabled')) {
      const fw = data.cfg.forwardings.find((x) => x.section === c.section);
      return fw === undefined ? [] : [tr('turns on {0} → {1}', fw.src, fw.dest)];
    }
    return [];
  });
  const managed = zone === undefined ? undefined : managedBy[zone.section];

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent aria-describedby={`${id}-desc`}>
        <div className="border-b px-6 py-4">
          <SheetTitle className="pr-8">{zone === undefined ? tr('New zone') : `Zone ${zone.name}`}</SheetTitle>
          <SheetDescription id={`${id}-desc`} className="mt-0.5 text-xs">
            {zone === undefined
              ? tr('A group of networks with the same rules, e.g. one for smart-home gadgets. It starts locked down.')
              : managed !== undefined
                ? tr('{0}, made by the {1} page.', zoneTitle(zone.name, data.cfg), managed.title)
                : zoneTitle(zone.name, data.cfg) === zone.name
                  ? tr('A firewall zone: networks that share these rules.')
                  : tr('{0}: networks that share these rules.', zoneTitle(zone.name, data.cfg))}
          </SheetDescription>
        </div>
        <div className="flex-1 overflow-y-auto">
          <div className="flex flex-col gap-5 px-6 py-5">
            <div className="grid gap-1.5">
              <FieldLabel htmlFor={`${id}-name`} label="Name" opt="name" />
              <Input
                id={`${id}-name`}
                className="font-mono"
                value={f.name}
                placeholder="iot"
                disabled={zone !== undefined}
                aria-invalid={f.name !== '' && nameError !== undefined}
                onChange={(e) => {
                  set('name', e.target.value.trim());
                }}
              />
              <p
                className={cn('text-xs', f.name !== '' && nameError !== undefined ? 'text-destructive' : 'text-muted-foreground')}
              >
                {f.name !== '' && nameError !== undefined
                  ? nameError
                  : zone === undefined
                    ? tr('Rules and forwards refer to zones by name.')
                    : tr('Rules and forwards refer to it by name, so it stays.')}
              </p>
            </div>
            <div className="grid gap-1.5">
              <FieldLabel label={tr('Networks')} opt="network" />
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr('Networks')}>
                {networks.map((n) => {
                  const on = f.networks.includes(n);
                  const live = data.networks.find((x) => x.name === n);
                  const other = elsewhere.get(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={on}
                      title={other === undefined ? undefined : tr('Also in zone {0}', other)}
                      onClick={() => {
                        set('networks', on ? f.networks.filter((x) => x !== n) : [...f.networks, n]);
                      }}
                      className={cn(
                        'flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-xs transition-colors',
                        on ? 'border-primary/40 bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent',
                        on && other !== undefined && 'border-warning/60 bg-warning/10 text-warning',
                      )}
                    >
                      <span
                        className={cn('size-1.5 rounded-full', live?.up === true ? 'bg-success' : 'bg-muted-foreground/40')}
                      />
                      {n}
                      {live?.device !== undefined && <span className="opacity-60">{live.device}</span>}
                    </button>
                  );
                })}
              </div>
              <p className={cn('text-xs', f.networks.some((n) => elsewhere.has(n)) ? 'text-warning' : 'text-muted-foreground')}>
                {f.networks.some((n) => elsewhere.has(n))
                  ? tr(
                      '{0}: a network belongs in one zone only.',
                      f.networks
                        .filter((n) => elsewhere.has(n))
                        .map((n) => tr('{0} is also in {1}', n, elsewhere.get(n) ?? ''))
                        .join('; '),
                    )
                  : tr('The interfaces it covers. A green dot means the interface is up.')}
              </p>
            </div>
            <PolicyField
              label={tr('Input')}
              opt="input"
              hint={tr('Connections from this zone to the router itself: its web page, DNS, DHCP.')}
              value={f.input}
              onChange={(p) => {
                set('input', p);
              }}
            />
            {internet && f.input === 'ACCEPT' && (
              <Alert variant="destructive">
                <AlertDescription>
                  {tr('Anyone on the internet could reach the router’s login and every service on it.')}
                </AlertDescription>
              </Alert>
            )}
            {f.name === 'lan' && f.input !== 'ACCEPT' && (
              <Alert variant="warning">
                <AlertDescription>{tr('Devices at home lose this page, DNS and DHCP unless rules allow them.')}</AlertDescription>
              </Alert>
            )}
            <PolicyField
              label={tr('Output')}
              opt="output"
              hint={tr('Connections from the router into this zone. Usually accept.')}
              value={f.output}
              onChange={(p) => {
                set('output', p);
              }}
            />
            <PolicyField
              label={tr('Forward')}
              opt="forward"
              hint={tr(
                'Between the zone’s own networks; only matters when it covers more than one. Other zones: forwarding, below.',
              )}
              value={f.forward}
              onChange={(p) => {
                set('forward', p);
              }}
            />
            <SwitchRow
              id={`${id}-masq`}
              checked={f.masq}
              onChange={(v) => {
                set('masq', v);
              }}
              title={
                <span className="flex items-center gap-2">
                  Masquerading <Opt>masq</Opt>
                </span>
              }
              hint={tr(
                'Traffic leaving through this zone takes the router’s address (NAT): how your devices share one internet address. On for the internet zone.',
              )}
            />
            <SwitchRow
              id={`${id}-mtu`}
              checked={f.mtuFix}
              onChange={(v) => {
                set('mtuFix', v);
              }}
              title={
                <span className="flex items-center gap-2">
                  {tr('MSS clamping')} <Opt>mtu_fix</Opt>
                </span>
              }
              hint={tr('Fits TCP to links that carry smaller packets, like PPPoE or a VPN. On for the internet zone.')}
            />
            <div className="flex flex-col gap-3 border-t pt-5">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  {tr('Forwarding')} <Opt>forwarding</Opt>
                </h3>
                <p className="text-xs text-muted-foreground">
                  {tr('Between zones, one way each: replies always come back. Anything else falls to the defaults.')}
                </p>
              </div>
              <div className="grid gap-1.5">
                <span className="text-sm">{tr('May start connections to')}</span>
                <ZoneChips
                  id={`${id}-to`}
                  label={tr('May start connections to')}
                  zones={others}
                  value={f.to}
                  onChange={(v) => {
                    set('to', v);
                  }}
                />
              </div>
              <div className="grid gap-1.5">
                <span className="text-sm">{tr('Accepts connections from')}</span>
                <ZoneChips
                  id={`${id}-from`}
                  label={tr('Accepts connections from')}
                  zones={others}
                  value={f.from}
                  onChange={(v) => {
                    set('from', v);
                  }}
                />
              </div>
            </div>
          </div>
          <div className="border-t px-6 py-5">
            <UciPreview type="zone" original={section} changes={changes} />
            {forwardNotes.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">{trNodes('Forwarding: {0}.', forwardNotes.join('; '))}</p>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-6 py-3">
          <p className="text-xs text-muted-foreground">
            {nameError !== undefined
              ? tr('Give it a name to save.')
              : changes.length === 0
                ? tr('No changes yet.')
                : tr(changes.length === 1 ? '{0} change to apply.' : '{0} changes to apply.', String(changes.length))}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              {tr('Cancel')}
            </Button>
            <Button
              disabled={nameError !== undefined || changes.length === 0}
              onClick={() => {
                onSave(changes);
              }}
            >
              {tr('Save zone')}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

interface DefaultsForm {
  input: Policy;
  output: Policy;
  forward: Policy;
  synFlood: boolean;
  /** new connections a second per address, as typed; '' is fw4's own */
  synRate: string;
  dropInvalid: boolean;
  offload: boolean;
  offloadHw: boolean;
}

function DefaultsSheet({
  data,
  onClose,
  onSave,
}: {
  data: FirewallData;
  onClose: () => void;
  onSave: (c: Change[]) => void;
}): ReactElement {
  const id = useId();
  const d = data.cfg.defaults;
  const was: DefaultsForm = {
    input: d.input,
    output: d.output,
    forward: d.forward,
    synFlood: d.synFlood,
    synRate: synRateText(d.synRate),
    dropInvalid: d.dropInvalid,
    offload: d.offload,
    offloadHw: d.offloadHw,
  };
  const [f, setF] = useState(was);
  const rateError = f.synRate === was.synRate ? undefined : synRateError(f.synRate);
  const set = <K extends keyof DefaultsForm>(key: K, value: DefaultsForm[K]): void => {
    setF((x) => ({ ...x, [key]: value }));
  };
  const bit = (on: boolean): string => (on ? '1' : '0');
  const values: Values = {};
  if (f.input !== was.input) values['input'] = f.input;
  if (f.output !== was.output) values['output'] = f.output;
  if (f.forward !== was.forward) values['forward'] = f.forward;
  if (f.synFlood !== was.synFlood) values[d.synFloodOption] = bit(f.synFlood);
  if (f.synRate !== was.synRate && rateError === undefined) Object.assign(values, synRateValues(f.synRate));
  if (f.dropInvalid !== was.dropInvalid) values['drop_invalid'] = bit(f.dropInvalid);
  if (f.offload !== was.offload) values['flow_offloading'] = bit(f.offload);
  if (f.offloadHw !== was.offloadHw) values['flow_offloading_hw'] = bit(f.offloadHw);
  const section: Section | undefined = data.sections.find((s) => s['.name'] === d.section);
  // hardware offloading with WED needs both kinds of flow offloading: either one off here turns WED off,
  // which puts back what it had turned off; the firewall's own options stay as this sheet sets them
  const wed = useWed();
  const wedOff = wed.on && (!f.offload || !f.offloadHw);
  const changes = Object.keys(values).length === 0 ? [] : editSection('defaults', section, values);
  const toggle = (
    key: 'synFlood' | 'dropInvalid' | 'offload' | 'offloadHw',
    label: string,
    opt: string,
    hint: string,
    disabled = false,
    why?: ReactElement | string,
  ): ReactElement => (
    <SwitchRow
      id={`${id}-${key}`}
      checked={f[key]}
      disabled={disabled}
      onChange={(v) => {
        set(key, v);
      }}
      title={
        <span className="flex items-center gap-2">
          {label} <Opt>{opt}</Opt>
        </span>
      }
      hint={hint}
      why={why}
    />
  );

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent aria-describedby={`${id}-desc`}>
        <div className="border-b px-6 py-4">
          <SheetTitle className="pr-8">{tr('Defaults')}</SheetTitle>
          <SheetDescription id={`${id}-desc`} className="mt-0.5 text-xs">
            {tr('For whatever no zone, forwarding or rule decides, and settings for the whole firewall.')}
          </SheetDescription>
        </div>
        <div className="flex-1 overflow-y-auto">
          <div className="flex flex-col gap-5 px-6 py-5">
            <PolicyField
              label={tr('Forward')}
              opt="forward"
              hint={tr(
                'Between zones when no forwarding allows it, the internet to your devices’ IPv6 addresses included. MilkFlint’s default, drop, keeps them silent.',
              )}
              value={f.forward}
              onChange={(p) => {
                set('forward', p);
              }}
            />
            {f.forward === 'ACCEPT' && (
              <Alert variant="destructive">
                <AlertDescription>{tr('Every zone could reach every other, the internet included.')}</AlertDescription>
              </Alert>
            )}
            <PolicyField
              label={tr('Input')}
              opt="input"
              hint={tr('To the router from networks in no zone.')}
              value={f.input}
              onChange={(p) => {
                set('input', p);
              }}
            />
            <PolicyField
              label={tr('Output')}
              opt="output"
              hint={tr('From the router to networks in no zone.')}
              value={f.output}
              onChange={(p) => {
                set('output', p);
              }}
            />
            {toggle(
              'synFlood',
              tr('SYN flood protection'),
              d.synFloodOption,
              tr(
                'Limits how fast each address may open new connections to the router itself. Connections through the router to the internet aren’t counted.',
              ),
            )}
            <div className="grid gap-1.5">
              <FieldLabel htmlFor={`${id}-synrate`} label={tr('New connections a second, per address')} opt="synflood_rate" />
              <Input
                id={`${id}-synrate`}
                inputMode="numeric"
                className="tabular"
                value={f.synRate}
                placeholder={String(SYN_RATE_FW4)}
                disabled={!f.synFlood}
                aria-invalid={rateError !== undefined}
                onChange={(e) => {
                  set('synRate', e.target.value.trim());
                }}
              />
              <p className={cn('text-xs', rateError === undefined ? 'text-muted-foreground' : 'text-destructive')}>
                {rateError ??
                  tr(
                    'Each device, and each address on the internet, may open this many to the router (its pages, SSH, DNS over TCP), and twice as many at once (synflood_burst); more wait a second to be sent again. Empty is OpenWrt’s {0}; MilkFlint sets {1}.',
                    String(SYN_RATE_FW4),
                    String(SYN_RATE_MILKFLINT),
                  )}
              </p>
            </div>
            {toggle(
              'dropInvalid',
              tr('Drop invalid packets'),
              'drop_invalid',
              tr('Packets that belong to no known connection. Off is OpenWrt’s default.'),
            )}
            {toggle(
              'offload',
              tr('Software flow offloading'),
              'flow_offloading',
              tr(
                'Established connections take a shortcut through the router: less CPU at high speeds. Smart Queue still shapes them. MilkFlint turns it on.',
              ),
              false,
              <>
                {trNodes(
                  'Once a connection is allowed, later packets skip most firewall and routing work. Recommended: On for home routers. Turn Off only while troubleshooting. Hardware offloading and WED need this on too. UCI option: {0}.',
                  <code className="font-mono">firewall.@defaults[0].flow_offloading</code>,
                )}
              </>,
            )}
            {toggle(
              'offloadHw',
              tr('Hardware flow offloading'),
              'flow_offloading_hw',
              tr(
                'The Ethernet chip forwards established connections by itself: no CPU at all, but Smart Queue can’t shape them. Needs software offloading.',
              ),
              !f.offload && !f.offloadHw,
              <>
                {trNodes(
                  'The SoC’s flow engine forwards established flows without the CPU. Recommended: leave Off unless you also run WED from Tuning — hardware-forwarded packets bypass Smart Queue, so latency under load comes back. Needs software offloading. UCI option: {0}.',
                  <code className="font-mono">firewall.@defaults[0].flow_offloading_hw</code>,
                )}
              </>,
            )}
            {wed.on && (
              <WedNotice title={tr('Hardware offloading runs with Wireless Ethernet Dispatch (WED)')} turningOff={wedOff}>
                {wedOff
                  ? tr('WED needs both software and hardware flow offloading.')
                  : tr(
                      'Both kinds of flow offloading are on for it, and Smart Queue is off. Turning either off here turns WED off too, and Smart Queue comes back.',
                    )}
              </WedNotice>
            )}
            {f.offloadHw && !wed.on && (
              <Alert variant="warning">
                <AlertDescription>
                  {trNodes(
                    'Smart Queue can’t shape what bypasses the CPU: latency under load comes back ({0}).',
                    <a href={href('sqm')} className="underline">
                      Smart Queue
                    </a>,
                  )}
                </AlertDescription>
              </Alert>
            )}
          </div>
          <div className="border-t px-6 py-5">
            <UciPreview type="defaults" original={section} changes={changes} />
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-6 py-3">
          <p className="text-xs text-muted-foreground">
            {changes.length === 0 ? tr('No changes yet.') : tr('Applies to the whole firewall.')}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              {tr('Cancel')}
            </Button>
            <Button
              disabled={changes.length === 0 || rateError !== undefined}
              onClick={() => {
                onSave([...(wedOff ? wed.offChanges({ keepFirewall: true }) : []), ...changes]);
              }}
            >
              {tr('Save defaults')}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

const columns = [
  { label: 'Zone' },
  {
    get label(): string {
      return tr('Networks');
    },
  },
  {
    get label(): string {
      return tr('Input');
    },
  },
  {
    get label(): string {
      return tr('Output');
    },
  },
  {
    get label(): string {
      return tr('Forward');
    },
  },
  { label: 'Masq' },
  { label: 'MSS' },
  {
    get label(): string {
      return tr('Forwards to');
    },
  },
  {
    get label(): string {
      return tr('Actions');
    },
    className: 'w-24',
    hidden: true,
  },
] as const;

function Flag({ on }: { on: boolean }): ReactElement {
  return on ? (
    <CheckIcon className="size-4 text-success" aria-label={tr('on')} />
  ) : (
    <span className="text-muted-foreground">—</span>
  );
}

function Chips({ items }: { items: readonly string[] }): ReactElement {
  if (items.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {items.map((x) => (
        <span key={x} className="rounded border bg-muted px-1.5 py-px font-mono text-xs">
          {x}
        </span>
      ))}
    </span>
  );
}

type Open = { kind: 'zone'; zone: Zone | undefined } | { kind: 'defaults' };

export function ZonesTab({
  data,
  counters,
  actions,
}: {
  data: FirewallData;
  counters: Counters | undefined;
  actions: Actions;
}): ReactElement {
  const [open, setOpen] = useState<Open>();
  const { cfg } = data;
  const on = cfg.forwardings.filter((f) => f.enabled);
  const close = (): void => {
    setOpen(undefined);
  };
  const save = (changes: Change[]): void => {
    setOpen(undefined);
    actions.apply(changes);
  };
  const remove = (z: Zone): void => {
    const users = zoneUsers(cfg, z.name);
    actions.confirm({
      title: tr('Delete zone {0}?', z.name),
      body: tr(
        'Its networks are left in no zone, so only the defaults apply to them, and its forwardings go too.{0}',
        users.length === 0
          ? ''
          : ' ' + tr('These still name it, and the firewall skips them until you change them: {0}.', users.join(', ')),
      ),
      action: tr('Delete zone'),
      changes: [
        { op: 'delete', config: 'firewall', section: z.section },
        ...cfg.forwardings
          .filter((f) => f.src === z.name || f.dest === z.name)
          .map((f): Change => ({ op: 'delete', config: 'firewall', section: f.section })),
      ],
    });
  };
  const editDefaults = (
    <HeaderButton
      onClick={() => {
        setOpen({ kind: 'defaults' });
      }}
    >
      <SettingsIcon /> {tr('Edit')}
    </HeaderButton>
  );
  const defaultsNotes = [
    cfg.defaults.synFlood ? tr('SYN flood protection {0}', synRateLabel(cfg.defaults.synRate)) : tr('no SYN flood protection'),
    cfg.defaults.dropInvalid && tr('drops invalid'),
    cfg.defaults.offloadHw ? tr('hardware offloading') : cfg.defaults.offload && tr('software offloading'),
  ].filter((x): x is string => typeof x === 'string');
  const zoneActions = (z: Zone): ReactElement => (
    <span className="flex items-center justify-end">
      <RowButton
        label={tr('Edit zone {0}', z.name)}
        icon={SquarePenIcon}
        onClick={() => {
          setOpen({ kind: 'zone', zone: z });
        }}
      />
      <RowButton
        label={tr('Delete zone {0}', z.name)}
        icon={Trash2Icon}
        disabled={actions.applying}
        onClick={() => {
          remove(z);
        }}
      />
    </span>
  );
  const zoneName = (z: Zone): ReactElement => {
    const managed = managedBy[z.section];
    const title = zoneTitle(z.name, cfg) === z.name ? '' : zoneTitle(z.name, cfg);
    return (
      <span className="flex flex-col">
        <span className="flex items-center gap-1.5">
          <ShieldIcon className="size-3.5 text-muted-foreground" />
          <span className="font-mono text-xs font-medium">{z.name}</span>
        </span>
        <span className="text-xs text-muted-foreground">
          {managed === undefined ? title : tr('{0} · {1} page', zoneTitle(z.name, cfg), managed.title)}
        </span>
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {tr(cfg.zones.length === 1 ? '{0} zone' : '{0} zones', cfg.zones.length)},{' '}
          {tr(on.length === 1 ? '{0} forwarding' : '{0} forwardings', on.length)}
        </p>
        <Button
          size="sm"
          disabled={actions.applying}
          onClick={() => {
            setOpen({ kind: 'zone', zone: undefined });
          }}
        >
          <PlusIcon /> {tr('Add zone')}
        </Button>
      </div>
      <div className="flex flex-col gap-2">
        <Card className="gap-0 overflow-hidden py-0">
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[52rem] border-collapse text-sm">
              <thead>
                <HeadRow columns={columns} />
              </thead>
              <tbody>
                <GroupHeader
                  title={<span className="font-medium">{tr('Zones')}</span>}
                  count={cfg.zones.length}
                  noun={['zone', 'zones']}
                  colSpan={columns.length}
                />
                {cfg.zones.map((z) => (
                  <tr
                    key={z.section}
                    onClick={rowClick(() => {
                      setOpen({ kind: 'zone', zone: z });
                    })}
                    className="cursor-pointer border-b last:border-b-0 hover:bg-muted/60"
                  >
                    <td className="px-3 py-2">{zoneName(z)}</td>
                    <td className="px-3 py-2">
                      <Chips items={z.networks} />
                    </td>
                    <td className="px-3 py-2">
                      <VerdictBadge verdict={z.input} />
                    </td>
                    <td className="px-3 py-2">
                      <VerdictBadge verdict={z.output} />
                    </td>
                    <td className="px-3 py-2">
                      <VerdictBadge verdict={z.forward} />
                    </td>
                    <td className="px-3 py-2">
                      <Flag on={z.masq} />
                    </td>
                    <td className="px-3 py-2">
                      <Flag on={z.mtuFix} />
                    </td>
                    <td className="px-3 py-2">
                      <Chips items={on.filter((f) => f.src === z.name).map((f) => f.dest)} />
                    </td>
                    <td className="px-2 py-1">{zoneActions(z)}</td>
                  </tr>
                ))}
              </tbody>
              <tbody>
                <GroupHeader title={<span className="font-medium">{tr('Defaults')}</span>} colSpan={columns.length} />
                <tr>
                  <td className="px-3 py-2">
                    <span className="flex flex-col">
                      <span className="font-mono text-xs font-medium">{tr('defaults')}</span>
                      <span className="text-xs text-muted-foreground">{tr('what no zone covers')}</span>
                    </span>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">—</td>
                  <td className="px-3 py-2">
                    <VerdictBadge verdict={cfg.defaults.input} />
                  </td>
                  <td className="px-3 py-2">
                    <VerdictBadge verdict={cfg.defaults.output} />
                  </td>
                  <td className="px-3 py-2">
                    <VerdictBadge verdict={cfg.defaults.forward} />
                  </td>
                  <td colSpan={3} className="px-3 py-2 text-xs text-muted-foreground">
                    {defaultsNotes.length === 0 ? '—' : defaultsNotes.join(' · ')}
                  </td>
                  <td className="px-2 py-1">
                    <span className="flex justify-end">
                      <RowButton
                        label={tr('Edit the defaults')}
                        icon={SquarePenIcon}
                        onClick={() => {
                          setOpen({ kind: 'defaults' });
                        }}
                      />
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="lg:hidden">
            <GroupHeader
              title={<span className="font-medium">{tr('Zones')}</span>}
              count={cfg.zones.length}
              noun={['zone', 'zones']}
            />
            <ul className="divide-y">
              {cfg.zones.map((z) => (
                <li key={z.section} className="flex flex-col gap-2 px-4 py-3">
                  <span className="flex items-start justify-between gap-2">
                    {zoneName(z)}
                    {zoneActions(z)}
                  </span>
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 text-xs">
                    <dt className="text-muted-foreground">{tr('Networks')}</dt>
                    <dd>
                      <Chips items={z.networks} />
                    </dd>
                    <dt className="text-muted-foreground">{tr('To the router (input)')}</dt>
                    <dd>
                      <VerdictBadge verdict={z.input} />
                    </dd>
                    <dt className="text-muted-foreground">{tr('From the router (output)')}</dt>
                    <dd>
                      <VerdictBadge verdict={z.output} />
                    </dd>
                    <dt className="text-muted-foreground">{tr('Within the zone (forward)')}</dt>
                    <dd>
                      <VerdictBadge verdict={z.forward} />
                    </dd>
                    <dt className="text-muted-foreground">Masquerading</dt>
                    <dd>{z.masq ? tr('On') : tr('Off')}</dd>
                    <dt className="text-muted-foreground">{tr('MSS clamping')}</dt>
                    <dd>{z.mtuFix ? tr('On') : tr('Off')}</dd>
                    <dt className="text-muted-foreground">{tr('Forwards to')}</dt>
                    <dd>
                      <Chips items={on.filter((f) => f.src === z.name).map((f) => f.dest)} />
                    </dd>
                  </dl>
                </li>
              ))}
            </ul>
            <GroupHeader title={<span className="font-medium">{tr('Defaults')}</span>} action={editDefaults} />
            <div className="flex flex-col gap-2 px-4 py-3">
              <span className="flex flex-col">
                <span className="font-mono text-xs font-medium">{tr('defaults')}</span>
                <span className="text-xs text-muted-foreground">{tr('what no zone covers')}</span>
              </span>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 text-xs">
                <dt className="text-muted-foreground">{tr('To the router (input)')}</dt>
                <dd>
                  <VerdictBadge verdict={cfg.defaults.input} />
                </dd>
                <dt className="text-muted-foreground">{tr('From the router (output)')}</dt>
                <dd>
                  <VerdictBadge verdict={cfg.defaults.output} />
                </dd>
                <dt className="text-muted-foreground">{tr('Between zones (forward)')}</dt>
                <dd>
                  <VerdictBadge verdict={cfg.defaults.forward} />
                </dd>
                {defaultsNotes.length > 0 && (
                  <>
                    <dt className="text-muted-foreground">{tr('Also')}</dt>
                    <dd>{defaultsNotes.join(' · ')}</dd>
                  </>
                )}
              </dl>
            </div>
          </div>
        </Card>
        <p className="text-xs text-muted-foreground lg:text-right">
          {tr(
            'Input: connections to the router · Output: from the router · Forward: between a zone’s own networks · Forwards to: zones it may start connections to, one way; replies always come back.',
          )}
        </p>
      </div>
      <NatTable data={data} counters={counters} actions={actions} />
      {cfg.ipsets + cfg.includes > 0 && (
        <p className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          {trNodes(
            'Your firewall also has {0}{1}{2}; they keep working, but are preserved, but are not editable in this version of MilkFlint.',
            cfg.ipsets > 0 && tr(cfg.ipsets === 1 ? '{0} IP set' : '{0} IP sets', String(cfg.ipsets)),
            cfg.ipsets > 0 && cfg.includes > 0 && ' ' + tr('and') + ' ',
            cfg.includes > 0 && tr(cfg.includes === 1 ? '{0} custom include' : '{0} custom includes', String(cfg.includes)),
          )}
        </p>
      )}
      {open?.kind === 'zone' && <ZoneSheet zone={open.zone} data={data} onClose={close} onSave={save} />}
      {open?.kind === 'defaults' && <DefaultsSheet data={data} onClose={close} onSave={save} />}
    </div>
  );
}
