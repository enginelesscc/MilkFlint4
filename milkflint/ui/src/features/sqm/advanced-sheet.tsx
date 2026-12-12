// Smart Queue's advanced settings, in a sheet from the page's header: what
// sqm-scripts and CAKE take for the internet port's queue, as LuCI has
// them, by direction, with what CAKE will get and the file as it will be.
// The expert choices the page used to show (multi-queue, the upload's ACK
// filter and memory limit) are here too. It saves on its own, and only what
// changed (./advanced.ts).
import { ArrowDownIcon, ArrowUpIcon, CableIcon, ListIcon, type LucideIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useId, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import type { Change } from '@/lib/api/uci';
import { formatBitrate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Opt, UciPreview } from '../firewall/sheet-parts';
import {
  type AdvancedData,
  type AdvancedErrors,
  type AdvancedForm,
  advancedChanges,
  cakeCommand,
  cakeEffect,
  type Direction,
  type DirectionForm,
  downloadMq,
  RTT_PRESETS,
  scriptTins,
  validateAdvanced,
} from './advanced';
import { cakeTargetMs, NO_SPLIT_GSO_KBIT, takesWhole } from './gso';
import { linkPresets, lowMemlimit, presetOverhead } from './model';
import { multiQueueThresholdKbit, usesMultiQueue } from './multi-queue';

export type TabId = Direction | 'line' | 'queue';
const tabs: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: 'down', label: 'Download', icon: ArrowDownIcon },
  { id: 'up', label: 'Upload', icon: ArrowUpIcon },
  { id: 'line', label: 'Line', icon: CableIcon },
  { id: 'queue', label: 'Queue', icon: ListIcon },
];

const tins: Record<string, string> = {
  besteffort: 'One tin',
  diffserv3: '3 tins: bulk, best effort, voice',
  diffserv4: '4 tins: bulk, best effort, video, voice',
  diffserv8: '8 tins by DSCP',
  precedence: '8 tins by IP precedence',
};
const tinsShort: Record<string, string> = {
  besteffort: 'One tin',
  diffserv3: '3 tins',
  diffserv4: '4 tins',
  diffserv8: '8 tins',
  precedence: '8 tins (precedence)',
};
const isolation: Record<string, string> = {
  'triple-isolate': 'Fair by host both ways, then by flow',
  'dual-dsthost': 'Fair per device receiving, then by flow',
  'dual-srchost': 'Fair per device sending, then by flow',
  hosts: 'Fair per pair of hosts',
  srchost: 'Fair per sending host only',
  dsthost: 'Fair per receiving host only',
  flows: 'Fair per flow only',
  flowblind: 'No flow isolation',
};
const isolationShort: Record<string, string> = {
  'triple-isolate': 'Fair by host and flow',
  'dual-dsthost': 'Fair per device',
  'dual-srchost': 'Fair per device',
  hosts: 'Fair per host pair',
  srchost: 'Fair per sender',
  dsthost: 'Fair per receiver',
  flows: 'Fair per flow',
  flowblind: 'No flow isolation',
};
const rttLabels: Record<string, string> = {
  datacentre: '100 µs',
  lan: '1 ms',
  metro: '10 ms',
  regional: '30 ms',
  internet: '100 ms',
  oceanic: '300 ms',
  satellite: '1 s',
  interplanetary: '1 hour',
};
const verbosities = [
  { value: '0', label: 'Silent (0)' },
  { value: '1', label: 'Errors (1)' },
  { value: '2', label: 'Warnings (2)' },
  { value: '5', label: 'Information (5)' },
  { value: '8', label: 'Debug (8)' },
  { value: '10', label: 'Trace (10)' },
];

// Radix's Select can't hold '' as a value
const DEFAULT = '__default';
const enc = (v: string): string => (v === '' ? DEFAULT : v);
const dec = (v: string): string => (v === DEFAULT ? '' : v);

interface Option<T extends string> {
  value: T;
  label: string;
}

function Pick<T extends string>({
  id,
  value,
  options,
  onChange,
  disabled = false,
}: {
  id: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
}): ReactElement {
  // a value set by hand that no option names is shown as it is
  const all: readonly Option<string>[] = options.some((o) => o.value === value) ? options : [...options, { value, label: value }];
  return (
    <Select
      value={enc(value)}
      disabled={disabled}
      onValueChange={(v) => {
        onChange(dec(v) as T);
      }}
    >
      <SelectTrigger id={id}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {all.map((o) => (
          <SelectItem key={enc(o.value)} value={enc(o.value)}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Changed({ on }: { on: boolean }): ReactElement | null {
  if (!on) return null;
  return (
    <span className="ml-auto flex items-center gap-1 text-xs font-medium text-primary">
      <span className="size-1.5 rounded-full bg-primary" />
      changed
    </span>
  );
}

function Row({
  id,
  label,
  opt,
  hint,
  error,
  changed,
  children,
}: {
  id: string;
  label: string;
  opt: string;
  hint?: ReactNode;
  error?: string | undefined;
  changed: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2 text-sm font-medium">
        <label htmlFor={id}>{label}</label>
        <Opt>{opt}</Opt>
        <Changed on={changed} />
      </div>
      {children}
      {error !== undefined && <p className="text-xs text-destructive">{error}</p>}
      {hint !== undefined && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function SwitchField({
  id,
  label,
  opt,
  hint,
  checked,
  changed,
  error,
  disabled = false,
  onChange,
}: {
  id: string;
  label: string;
  opt: string;
  hint?: ReactNode;
  checked: boolean;
  changed: boolean;
  error?: string | undefined;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}): ReactElement {
  return (
    <div className={cn('flex items-start gap-3', disabled && 'opacity-60')}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center gap-2 text-sm font-medium">
          <label htmlFor={id}>{label}</label>
          <Opt>{opt}</Opt>
          <Changed on={changed} />
        </div>
        {error !== undefined && <p className="text-xs text-destructive">{error}</p>}
        {hint !== undefined && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <Switch id={id} className="mt-0.5" checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }): ReactElement {
  return (
    <section className="flex flex-col gap-4 border-t pt-5 first:border-t-0 first:pt-0">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** The command sqm-scripts runs for a direction, and what CAKE makes of it. */
function CakePreview({ f, data, dir }: { f: AdvancedForm; data: AdvancedData; dir: Direction }): ReactElement {
  const { sqm, opts } = cakeCommand(f, data, dir);
  const e = cakeEffect([...sqm, ...opts]);
  const target = cakeTargetMs(e.rtt in rttLabels ? e.rtt : `rtt ${e.rtt}`);
  const dev = dir === 'down' ? `ifb4${data.device}`.slice(0, 15) : data.device;
  const chips = [
    tinsShort[e.diffserv] ?? e.diffserv,
    isolationShort[e.isolation] ?? e.isolation,
    e.nat === 'nat' ? 'NAT-aware' : 'No NAT lookup',
    e.wash === 'wash' ? 'Clears DSCP' : 'Keeps DSCP',
    ...(dir === 'down' ? [e.ingress === 'ingress' ? 'Ingress mode' : 'Egress mode'] : []),
    ...(e.ackFilter === 'no-ack-filter' ? [] : [e.ackFilter === 'ack-filter' ? 'ACK filter' : 'Aggressive ACK filter']),
    e.gso === 'no-split-gso' ? 'GRO packets whole' : 'GRO packets split',
    `Target ${target === null ? '?' : target < 1 ? `${String(Math.round(target * 1000))} µs` : `${String(Math.round(target * 10) / 10)} ms`}`,
  ];
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-1.5 text-xs text-muted-foreground">
        <span>What CAKE gets</span>
        <span className="font-mono">{dev}</span>
      </div>
      <p className="px-3 py-2 font-mono text-xs leading-5 break-words">
        <span className="text-muted-foreground">tc qdisc add dev {dev} root </span>
        <span className="text-muted-foreground">{sqm.join(' ')}</span>
        {opts.length > 0 && <span className="text-primary"> {opts.join(' ')}</span>}
      </p>
      <div className="flex flex-wrap gap-1.5 border-t px-3 py-2">
        {chips.map((c) => (
          <Badge key={c} variant="secondary" className="font-normal">
            {c}
          </Badge>
        ))}
      </div>
      <p className="border-t px-3 py-1.5 text-xs text-muted-foreground">
        Grey text shows options set by sqm-scripts and other tabs. <span className="text-primary">Highlighted</span>: this
        direction’s options ({dir === 'down' ? 'iqdisc_opts' : 'eqdisc_opts'}). If a setting appears more than once, CAKE uses the
        last value.
      </p>
    </div>
  );
}

function DirectionTab({
  id,
  dir,
  f,
  data,
  errors,
  rssNote,
  setDir,
  set,
}: {
  id: string;
  dir: Direction;
  f: AdvancedForm;
  data: AdvancedData;
  errors: AdvancedErrors;
  /** why the download's queues don't spread over the CPUs now, when they don't */
  rssNote: string | undefined;
  setDir: <K extends keyof DirectionForm>(dir: Direction, key: K, value: DirectionForm[K]) => void;
  set: <K extends keyof AdvancedForm>(key: K, value: AdvancedForm[K]) => void;
}): ReactElement {
  const d = f[dir];
  const was = data.form[dir];
  const down = dir === 'down';
  const fid = (k: string): string => `${id}-${dir}-${k}`;
  const ch = (k: keyof DirectionForm): boolean => d[k] !== was[k];
  const rttChoice = d.rtt === '' || (RTT_PRESETS as readonly string[]).includes(d.rtt) ? d.rtt : 'custom';
  const scriptTin = scriptTins(f.script, dir, f.squashIngress);
  const mq = downloadMq(f, data);
  return (
    <>
      <CakePreview f={f} data={data} dir={dir} />
      {down && (
        <Group title="Queues">
          <Row
            id={fid('mq')}
            label="Multi-queue"
            opt="use_mq"
            changed={f.multiQueue !== data.form.multiQueue}
            hint={
              <>
                Run a CAKE queue on each CPU to share the shaping workload. Each queue handles fairness independently. On this
                connection, Automatic enables multiple queues at {multiQueueThresholdKbit(data.pppoe) / 1000} Mbit/s on this
                connection.
                {rssNote !== undefined && mq && <span className="mt-1 block text-warning">{rssNote}</span>}
              </>
            }
          >
            <Pick
              id={fid('mq')}
              value={f.multiQueue}
              options={[
                {
                  value: 'auto',
                  label: `Automatic: ${usesMultiQueue(data.downloadKbit, 'auto', data.pppoe) ? 'on' : 'off'} at ${formatBitrate(data.downloadKbit * 1000)}`,
                },
                { value: 'on', label: 'On (cake_mq)' },
                { value: 'off', label: 'Off: one CAKE' },
              ]}
              onChange={(v) => {
                set('multiQueue', v);
              }}
            />
          </Row>
        </Group>
      )}
      <Group title="Traffic classes and fairness">
        <Row
          id={fid('diffserv')}
          label="Priority tins"
          opt="diffserv"
          changed={ch('diffserv')}
          hint="CAKE uses DSCP marks to assign traffic to priority classes, also called tins. Each class gets a share of the available bandwidth."
        >
          <Pick
            id={fid('diffserv')}
            value={d.diffserv}
            options={[
              { value: '', label: `From the mode: ${tins[scriptTin] ?? scriptTin}` },
              ...Object.entries(tins).map(([value, label]) => ({ value, label: `${label} (${value})` })),
            ]}
            onChange={(v) => {
              setDir(dir, 'diffserv', v);
            }}
          />
        </Row>
        <Row
          id={fid('isolation')}
          label="Flow isolation"
          opt="flowmode"
          changed={ch('isolation')}
          hint={`Choose how CAKE divides bandwidth. ${down ? 'dual-dsthost' : 'dual-srchost'} gives each device a fair share ${down ? 'of the download' : 'of the upload'}.`}
        >
          <Pick
            id={fid('isolation')}
            value={d.isolation}
            options={[
              { value: '', label: 'CAKE’s default (triple-isolate)' },
              ...Object.entries(isolation).map(([value, label]) => ({ value, label: `${label} (${value})` })),
            ]}
            onChange={(v) => {
              setDir(dir, 'isolation', v);
            }}
          />
        </Row>
        <Row
          id={fid('nat')}
          label="NAT lookup"
          opt="nat"
          changed={ch('nat')}
          hint="Use the NAT table to identify individual devices that share the router’s public IP address."
        >
          <Pick
            id={fid('nat')}
            value={d.nat}
            options={[
              { value: '', label: 'On (sqm-scripts’ default)' },
              { value: 'nat', label: 'On (nat)' },
              { value: 'nonat', label: 'Off (nonat)' },
            ]}
            onChange={(v) => {
              setDir(dir, 'nat', v);
            }}
          />
        </Row>
      </Group>
      <Group title="DSCP marks">
        {down && (
          <>
            <SwitchField
              id={fid('squash_dscp')}
              label="Clear DSCP marks"
              opt="squash_dscp"
              checked={f.squashDscp}
              changed={f.squashDscp !== data.form.squashDscp}
              disabled={data.dscpRestore}
              hint={
                data.dscpRestore
                  ? 'Set by Keep devices’ priorities on downloads, on the page.'
                  : 'Remove the provider’s DSCP marks after CAKE assigns incoming packets to traffic classes.'
              }
              onChange={(v) => {
                set('squashDscp', v);
              }}
            />
            <SwitchField
              id={fid('squash_ingress')}
              label="Sort downloads by DSCP"
              opt="squash_ingress"
              checked={!f.squashIngress}
              changed={f.squashIngress !== data.form.squashIngress}
              disabled={data.dscpRestore}
              hint={
                data.dscpRestore
                  ? 'Set by Keep devices’ priorities on downloads, on the page.'
                  : 'Use incoming DSCP marks to classify downloads with layer_cake. By default, all downloads share one class.'
              }
              onChange={(v) => {
                set('squashIngress', !v);
              }}
            />
          </>
        )}
        <Row
          id={fid('wash')}
          label={down ? 'Override DSCP clearing' : 'Clear DSCP marks'}
          opt={down ? 'wash' : 'wash · nowash'}
          changed={ch('wash')}
          hint={
            down
              ? 'Override the Clear DSCP marks setting for this direction.'
              : 'Remove DSCP marks from uploads after CAKE assigns each packet to a traffic class.'
          }
        >
          <Pick
            id={fid('wash')}
            value={d.wash}
            options={[
              { value: '', label: down ? 'From Clear DSCP marks' : 'Keep them (CAKE’s default)' },
              { value: 'wash', label: 'Clear them (wash)' },
              { value: 'nowash', label: 'Keep them (nowash)' },
            ]}
            onChange={(v) => {
              setDir(dir, 'wash', v);
            }}
          />
        </Row>
      </Group>
      <Group title="Packets">
        <Row
          id={fid('ack')}
          label="ACK filter"
          opt="ack-filter"
          changed={ch('ackFilter')}
          hint={
            down
              ? 'Remove redundant TCP acknowledgements. This usually helps most on the upload side.'
              : 'Reduce upload traffic by removing redundant TCP acknowledgements. Aggressive filtering removes more packets and can cause connection problems.'
          }
        >
          <Pick
            id={fid('ack')}
            value={d.ackFilter}
            options={[
              { value: '', label: 'Off (CAKE’s default)' },
              { value: 'ack-filter', label: 'On (ack-filter)' },
              { value: 'ack-filter-aggressive', label: 'Aggressive (ack-filter-aggressive)' },
              { value: 'no-ack-filter', label: 'Off (no-ack-filter)' },
            ]}
            onChange={(v) => {
              setDir(dir, 'ackFilter', v);
            }}
          />
        </Row>
        {down ? (
          <Row
            id={fid('whole')}
            label="GRO packets"
            opt="no-split-gso"
            changed={f.whole !== data.form.whole}
            hint={`Packet aggregation (GRO) reduces CPU use. Splitting packets can improve latency. Automatic keeps packets together at ${String(NO_SPLIT_GSO_KBIT / 1000)} Mbit/s and above.`}
          >
            <Pick
              id={fid('whole')}
              value={f.whole}
              options={[
                {
                  value: 'auto',
                  label: `Automatic: ${takesWhole(data.downloadKbit, 'auto') ? 'whole' : 'split'} at ${formatBitrate(data.downloadKbit * 1000)}`,
                },
                { value: 'on', label: 'Always whole (no-split-gso)' },
                { value: 'off', label: 'Always split (split-gso)' },
              ]}
              onChange={(v) => {
                set('whole', v);
              }}
            />
          </Row>
        ) : (
          <Row
            id={fid('gso')}
            label="GSO packets"
            opt="split-gso"
            changed={ch('gso')}
            hint="By default, CAKE splits large packets to reduce the time smaller packets spend waiting."
          >
            <Pick
              id={fid('gso')}
              value={d.gso}
              options={[
                { value: '', label: 'Split (CAKE’s default)' },
                { value: 'split-gso', label: 'Split (split-gso)' },
                { value: 'no-split-gso', label: 'Whole (no-split-gso)' },
              ]}
              onChange={(v) => {
                setDir(dir, 'gso', v);
              }}
            />
          </Row>
        )}
        {down && (
          <>
            <SwitchField
              id={fid('ingress')}
              label="Ingress mode"
              opt="ingress"
              checked={d.ingress === 'ingress'}
              changed={ch('ingress')}
              hint="Count dropped packets towards the download rate because they have already used bandwidth on the line."
              onChange={(v) => {
                setDir(dir, 'ingress', v ? 'ingress' : '');
              }}
            />
            <SwitchField
              id={fid('autorate')}
              label="Estimate download speed"
              opt="autorate-ingress"
              checked={d.autorate}
              changed={ch('autorate')}
              error={errors['down.autorate']}
              // multi-queue CAKE can't: one set in LuCI can still be turned off
              disabled={mq && !d.autorate}
              hint={`CAKE measures how fast downloads arrive and shapes to that instead of the speed you set: for lines whose speed changes, such as 4G or 5G.${mq ? ' Not with multi-queue CAKE, which the download uses (Multi-queue, above).' : ''}`}
              onChange={(v) => {
                setDir(dir, 'autorate', v);
              }}
            />
          </>
        )}
      </Group>
      <Group title="Timing and memory">
        <Row
          id={fid('rtt')}
          label="Round trip (rtt)"
          opt="rtt"
          changed={ch('rtt')}
          error={errors[`${dir}.rtt`]}
          hint="Set the expected round-trip time. A lower value can reduce queue delay at the cost of some throughput."
        >
          <div className="flex gap-2">
            <Pick
              id={fid('rtt')}
              value={rttChoice}
              options={[
                { value: '', label: '100 ms (CAKE’s default)' },
                ...RTT_PRESETS.map((p) => ({ value: p, label: `${rttLabels[p] ?? p} (${p})` })),
                { value: 'custom', label: 'Custom' },
              ]}
              onChange={(v) => {
                setDir(dir, 'rtt', v === 'custom' ? (rttChoice === 'custom' ? d.rtt : '50ms') : v);
              }}
            />
            {rttChoice === 'custom' && (
              <Input
                aria-label="Round trip"
                className="w-28 shrink-0 tabular"
                value={d.rtt}
                aria-invalid={errors[`${dir}.rtt`] !== undefined}
                onChange={(e) => {
                  setDir(dir, 'rtt', e.target.value.trim());
                }}
              />
            )}
          </div>
        </Row>
        <Row
          id={fid('memlimit')}
          label="Memory limit"
          opt="memlimit"
          changed={ch('memlimit')}
          error={errors[`${dir}.memlimit`]}
          hint={
            down
              ? 'Limit the memory available to this queue. Leave blank for CAKE’s default, which allows four round trips of traffic with a minimum of 4 MiB.'
              : 'Limit queue memory. CAKE’s default allows four round trips of traffic with a minimum of 4 MiB. Low reserves 100 ms of upload traffic with a minimum of 1 MiB and adjusts to your upload rate.'
          }
        >
          <div className="flex gap-2">
            <Input
              id={fid('memlimit')}
              className="tabular"
              placeholder="Automatic"
              value={d.memlimit}
              aria-invalid={errors[`${dir}.memlimit`] !== undefined}
              onChange={(e) => {
                setDir(dir, 'memlimit', e.target.value.trim());
              }}
            />
            {!down && (
              <Button
                type="button"
                variant="outline"
                className="shrink-0"
                disabled={d.memlimit === String(lowMemlimit(data.uploadKbit))}
                onClick={() => {
                  setDir(dir, 'memlimit', String(lowMemlimit(data.uploadKbit)));
                }}
              >
                Low
              </Button>
            )}
          </div>
        </Row>
      </Group>
      <Group title="More">
        <Row
          id={fid('fwmark')}
          label="Class by firewall mark"
          opt="fwmark"
          changed={ch('fwmark')}
          error={errors[`${dir}.fwmark`]}
          hint="Use this mask to select a traffic class from the packet’s firewall mark. Class numbers start at 1 and take priority over DSCP. Leave blank to disable."
        >
          <Input
            id={fid('fwmark')}
            className="font-mono"
            placeholder="Off"
            value={d.fwmark}
            aria-invalid={errors[`${dir}.fwmark`] !== undefined}
            onChange={(e) => {
              setDir(dir, 'fwmark', e.target.value.trim());
            }}
          />
        </Row>
        <Row
          id={fid('extra')}
          label="Other options"
          opt={down ? 'iqdisc_opts' : 'eqdisc_opts'}
          changed={ch('extra')}
          error={errors[`${dir}.extra`]}
          hint="Additional CAKE options accepted by tc, such as conservative, raw, mpu 64 or overhead 18."
        >
          <Input
            id={fid('extra')}
            className="font-mono"
            placeholder="None"
            value={d.extra}
            aria-invalid={errors[`${dir}.extra`] !== undefined}
            onChange={(e) => {
              setDir(dir, 'extra', e.target.value);
            }}
          />
        </Row>
      </Group>
    </>
  );
}

function LineTab({
  id,
  f,
  data,
  errors,
  set,
  setF,
}: {
  id: string;
  f: AdvancedForm;
  data: AdvancedData;
  errors: AdvancedErrors;
  set: <K extends keyof AdvancedForm>(key: K, value: AdvancedForm[K]) => void;
  setF: (update: (f: AdvancedForm) => AdvancedForm) => void;
}): ReactElement {
  const was = data.form;
  const ptm = f.down.ptm && f.up.ptm;
  const stab = f.llam === 'tc_stab';
  return (
    <>
      <Group title="Fill in for">
        <div className="flex flex-wrap gap-1.5">
          {Object.values(linkPresets).map((p) => (
            <button
              key={p.label}
              type="button"
              className="rounded-md border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              onClick={() => {
                setF((x) => ({
                  ...x,
                  linklayer: p.linklayer,
                  overhead: presetOverhead(p, data.device),
                  mpu: 'mpu' in p ? p.mpu : '',
                  // the presets are CAKE's own compensation
                  llam: ['', 'default', 'cake'].includes(x.llam) ? x.llam : '',
                  down: { ...x.down, ptm: 'ptm' in p },
                  up: { ...x.up, ptm: 'ptm' in p },
                }));
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Choose a preset to account for the extra bytes sent with each packet. Review the values below before saving.
        </p>
      </Group>
      <Group title="Link layer">
        <Row id={`${id}-linklayer`} label="Link layer" opt="linklayer" changed={f.linklayer !== was.linklayer}>
          <Pick
            id={`${id}-linklayer`}
            value={f.linklayer}
            options={[
              { value: 'none', label: 'None: no compensation' },
              { value: 'ethernet', label: 'Ethernet, fibre, cable, VDSL2' },
              { value: 'atm', label: 'ATM (ADSL): 53-byte cells' },
            ]}
            onChange={(v) => {
              set('linklayer', v);
            }}
          />
        </Row>
        <div className="grid gap-4 sm:grid-cols-2">
          <Row
            id={`${id}-overhead`}
            label="Overhead"
            opt="overhead"
            changed={f.overhead !== was.overhead}
            error={errors['overhead']}
            hint="Extra bytes sent with each packet."
          >
            <Input
              id={`${id}-overhead`}
              inputMode="numeric"
              className="tabular"
              value={f.overhead}
              aria-invalid={errors['overhead'] !== undefined}
              onChange={(e) => {
                set('overhead', e.target.value.trim());
              }}
            />
          </Row>
          <Row
            id={`${id}-mpu`}
            label="Minimum packet size"
            opt="tcMPU"
            changed={f.mpu !== was.mpu}
            error={errors['mpu']}
            hint="Minimum number of bytes your connection transmits per packet."
          >
            <Input
              id={`${id}-mpu`}
              inputMode="numeric"
              className="tabular"
              placeholder="0"
              value={f.mpu}
              aria-invalid={errors['mpu'] !== undefined}
              onChange={(e) => {
                set('mpu', e.target.value.trim());
              }}
            />
          </Row>
        </div>
        <SwitchField
          id={`${id}-ptm`}
          label="PTM encoding"
          opt="ptm"
          checked={ptm}
          changed={f.down.ptm !== was.down.ptm || f.up.ptm !== was.up.ptm}
          hint="Account for VDSL2 encoding overhead of about 1.5% in both directions."
          onChange={(v) => {
            setF((x) => ({ ...x, down: { ...x.down, ptm: v }, up: { ...x.up, ptm: v } }));
          }}
        />
      </Group>
      <Group title="How it’s applied">
        <Row
          id={`${id}-llam`}
          label="Adaptation"
          opt="linklayer_adaptation_mechanism"
          changed={f.llam !== was.llam}
          hint="CAKE calculates overhead for each packet. The tc size table rounds packet sizes to fixed units."
        >
          <Pick
            id={`${id}-llam`}
            value={f.llam}
            options={[
              { value: '', label: 'CAKE (default)' },
              { value: 'default', label: 'CAKE (default)' },
              { value: 'cake', label: 'CAKE (cake)' },
              { value: 'tc_stab', label: 'Size table (tc_stab)' },
            ].filter((o) => o.value !== 'default' || f.llam === 'default')}
            onChange={(v) => {
              set('llam', v);
            }}
          />
        </Row>
        {stab && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Row id={`${id}-mtu`} label="Largest packet" opt="tcMTU" changed={f.mtu !== was.mtu} error={errors['mtu']}>
              <Input
                id={`${id}-mtu`}
                inputMode="numeric"
                className="tabular"
                placeholder="2047"
                value={f.mtu}
                aria-invalid={errors['mtu'] !== undefined}
                onChange={(e) => {
                  set('mtu', e.target.value.trim());
                }}
              />
            </Row>
            <Row id={`${id}-tsize`} label="Table size" opt="tcTSIZE" changed={f.tsize !== was.tsize} error={errors['tsize']}>
              <Input
                id={`${id}-tsize`}
                inputMode="numeric"
                className="tabular"
                placeholder="512"
                value={f.tsize}
                aria-invalid={errors['tsize'] !== undefined}
                onChange={(e) => {
                  set('tsize', e.target.value.trim());
                }}
              />
            </Row>
          </div>
        )}
      </Group>
    </>
  );
}

function QueueTab({
  id,
  f,
  data,
  set,
}: {
  id: string;
  f: AdvancedForm;
  data: AdvancedData;
  set: <K extends keyof AdvancedForm>(key: K, value: AdvancedForm[K]) => void;
}): ReactElement {
  const was = data.form;
  return (
    <>
      <Group title="sqm-scripts">
        <Row
          id={`${id}-script`}
          label="Script"
          opt="script"
          changed={f.script !== was.script}
          hint="Both modes use CAKE. Layer Cake splits uploads into three DSCP classes. Enable Sort downloads by DSCP to classify incoming traffic too."
        >
          <Pick
            id={`${id}-script`}
            value={f.script}
            options={[
              { value: 'piece_of_cake.qos', label: 'One fair queue (piece_of_cake.qos)' },
              { value: 'layer_cake.qos', label: 'Prioritise by traffic type (layer_cake.qos)' },
            ]}
            onChange={(v) => {
              set('script', v);
            }}
          />
        </Row>
        <Row
          id={`${id}-mq`}
          label="Upload multi-queue"
          opt="use_mq_egress"
          changed={f.mqEgress !== was.mqEgress}
          hint="Use separate queues for outgoing traffic if the interface supports them. Configure incoming queues on the Download tab."
        >
          <Pick
            id={`${id}-mq`}
            value={f.mqEgress}
            options={[
              { value: '', label: `Like downloads: ${downloadMq(f, data) ? 'on' : 'off'} (use_mq)` },
              { value: '1', label: 'On' },
              { value: '0', label: 'Off' },
            ]}
            onChange={(v) => {
              set('mqEgress', v);
            }}
          />
        </Row>
      </Group>
      <Group title="Logging">
        <SwitchField
          id={`${id}-debug`}
          label="Debug log"
          opt="debug_logging"
          checked={f.debug}
          changed={f.debug !== was.debug}
          hint="Record every command run by sqm-scripts in /var/run/sqm/ for troubleshooting."
          onChange={(v) => {
            set('debug', v);
          }}
        />
        <Row id={`${id}-verbosity`} label="Log detail" opt="verbosity" changed={f.verbosity !== was.verbosity}>
          <Pick
            id={`${id}-verbosity`}
            value={f.verbosity}
            options={[{ value: '', label: 'Information (sqm-scripts’ default)' }, ...verbosities]}
            onChange={(v) => {
              set('verbosity', v);
            }}
          />
        </Row>
      </Group>
    </>
  );
}

const tabOf = (key: string): TabId => (key.startsWith('down.') ? 'down' : key.startsWith('up.') ? 'up' : 'line');

export function AdvancedSheet({
  data,
  tab: firstTab = 'down',
  rssNote,
  onClose,
  onSave,
}: {
  data: AdvancedData;
  /** the tab it opens on */
  tab?: TabId;
  /** why the download's queues don't spread over the CPUs now, when they don't */
  rssNote?: string | undefined;
  onClose: () => void;
  onSave: (changes: Change[]) => void;
}): ReactElement {
  const id = useId();
  const [f, setF] = useState(data.form);
  const [tab, setTab] = useState<TabId>(firstTab);
  const set = <K extends keyof AdvancedForm>(key: K, value: AdvancedForm[K]): void => {
    setF((x) => ({ ...x, [key]: value }));
  };
  const setDir = <K extends keyof DirectionForm>(dir: Direction, key: K, value: DirectionForm[K]): void => {
    setF((x) => ({ ...x, [dir]: { ...x[dir], [key]: value } }));
  };
  const errors = validateAdvanced(f, data);
  const wrong = new Set(Object.keys(errors).map(tabOf));
  const changes = advancedChanges(f, data);
  const options = changes.reduce(
    (n, c) => n + (c.op === 'set' || c.op === 'add' ? Object.keys(c.values).length : c.op === 'unset' ? c.options.length : 1),
    0,
  );
  const invalid = Object.keys(errors).length > 0;
  // what a save writes in /etc/config/milkflint, which the preview (sqm's queue) doesn't show
  const milkflint = [
    ...(f.whole === data.form.whole ? [] : ['milkflint.gro.whole (the GRO choice)']),
    ...(f.multiQueue === data.form.multiQueue ? [] : ['milkflint.cake.multi_queue (Multi-queue)']),
  ];
  const prefix = `${id}-sqm`;

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent aria-describedby={`${id}-desc`} className="sm:max-w-2xl">
        <div className="px-6 pt-4">
          <SheetTitle className="pr-8">Advanced Smart Queue settings</SheetTitle>
          <SheetDescription id={`${id}-desc`} className="mt-0.5">
            Supported sqm-scripts and CAKE settings for {data.device}. Only what you change is saved.
          </SheetDescription>
        </div>
        <Tabs
          label="Settings"
          prefix={prefix}
          className="mt-3 px-6"
          value={tab}
          onChange={setTab}
          items={tabs.map((t) => ({
            id: t.id,
            label: (
              <span className="flex items-center gap-1.5">
                <t.icon className="size-3.5" aria-hidden />
                {t.label}
                {wrong.has(t.id) && (
                  <span className="size-1.5 rounded-full bg-destructive" role="img" aria-label="has a problem" />
                )}
              </span>
            ),
          }))}
        />
        <div className="flex-1 overflow-y-auto">
          {(['down', 'up'] as const).map((dir) => (
            <TabPanel key={dir} prefix={prefix} id={dir} value={tab} className="flex flex-col gap-5 px-6 py-5">
              <DirectionTab id={id} dir={dir} f={f} data={data} errors={errors} rssNote={rssNote} setDir={setDir} set={set} />
            </TabPanel>
          ))}
          <TabPanel prefix={prefix} id="line" value={tab} className="flex flex-col gap-5 px-6 py-5">
            <LineTab id={id} f={f} data={data} errors={errors} set={set} setF={setF} />
          </TabPanel>
          <TabPanel prefix={prefix} id="queue" value={tab} className="flex flex-col gap-5 px-6 py-5">
            <QueueTab id={id} f={f} data={data} set={set} />
          </TabPanel>
          <div className="flex flex-col gap-2 border-t px-6 py-5">
            <UciPreview config="sqm" type="queue" original={data.queue} changes={changes} />
            {milkflint.length > 0 && (
              <p className="text-xs text-muted-foreground">
                And in <span className="font-mono">/etc/config/milkflint</span>: {milkflint.join('; ')}.
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t px-6 py-3">
          <p className="text-xs text-muted-foreground">
            {invalid
              ? 'Fix what’s marked to save.'
              : options === 0
                ? 'No changes yet.'
                : `${String(options)} option${options === 1 ? '' : 's'} to change. Smart Queue restarts for a moment.`}
          </p>
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={invalid || changes.length === 0}
              onClick={() => {
                onSave(changes);
              }}
            >
              Save &amp; apply
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
