import { tr, trNodes } from '@/lib/i18n';
import type { ReactElement } from 'react';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { randomLocalMac } from '@/lib/api/network';
import { type InterfaceDraft, isGre6Proto, isGreProto, validateInterface } from './model';

const PROTOS = [
  {
    value: 'dhcp',
    get label(): string {
      return tr('DHCP client');
    },
  },
  {
    value: 'static',
    get label(): string {
      return tr('Static address');
    },
  },
  {
    value: 'dhcpv6',
    get label(): string {
      return tr('DHCPv6 client');
    },
  },
  { value: 'pppoe', label: 'PPPoE' },
  {
    value: 'gre',
    get label(): string {
      return tr('GRE tunnel (IPv4)');
    },
  },
  {
    value: 'gretap',
    get label(): string {
      return tr('GRETAP L2 tunnel (IPv4)');
    },
  },
  {
    value: 'grev6',
    get label(): string {
      return tr('GRE tunnel (IPv6)');
    },
  },
  {
    value: 'grev6tap',
    get label(): string {
      return tr('GRETAP L2 tunnel (IPv6)');
    },
  },
  {
    value: 'none',
    get label(): string {
      return tr('Unmanaged');
    },
  },
];

export function InterfaceDialog({
  draft,
  existingNames,
  deviceNames,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: InterfaceDraft | undefined;
  existingNames: ReadonlySet<string>;
  deviceNames: readonly string[];
  busy: boolean;
  onChange: (next: InterfaceDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  return (
    <Dialog
      open={draft !== undefined}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      {draft !== undefined && (
        <InterfaceDialogBody
          draft={draft}
          existingNames={existingNames}
          deviceNames={deviceNames}
          busy={busy}
          onChange={onChange}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </Dialog>
  );
}

function InterfaceDialogBody({
  draft: d,
  existingNames,
  deviceNames,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: InterfaceDraft;
  existingNames: ReadonlySet<string>;
  deviceNames: readonly string[];
  busy: boolean;
  onChange: (next: InterfaceDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  const set = <K extends keyof InterfaceDraft>(key: K, value: InterfaceDraft[K]): void => {
    onChange({ ...d, [key]: value });
  };
  const errors = validateInterface(d, existingNames);
  const invalid = Object.keys(errors).length > 0;

  return (
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{d.isNew ? tr('Add network interface') : tr('Edit {0}', d.name)}</DialogTitle>
        <DialogDescription>{tr('Configure protocol, attached device, routing, and boot behavior.')}</DialogDescription>
      </DialogHeader>
      <div className="divide-y">
        {d.isNew && (
          <Field id="iface-name" label={tr('Interface name')} error={errors.name}>
            <Input
              id="iface-name"
              className="font-mono"
              placeholder="iot"
              value={d.name}
              aria-invalid={errors.name !== undefined}
              onChange={(e) => {
                set('name', e.target.value);
              }}
            />
          </Field>
        )}
        <Field
          id="iface-proto"
          label={tr('Protocol')}
          {...explain(tr('Address assignment method for this interface.'), [`network.${d.name !== '' ? d.name : 'iface'}.proto`])}
        >
          <Select
            value={PROTOS.some((p) => p.value === d.proto) ? d.proto : 'custom'}
            onValueChange={(v) => {
              if (v !== 'custom') set('proto', v);
            }}
          >
            <SelectTrigger id="iface-proto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PROTOS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
              {!PROTOS.some((p) => p.value === d.proto) && (
                <SelectItem value="custom">{trNodes('{0} (managed by specialized page)', d.proto)}</SelectItem>
              )}
            </SelectContent>
          </Select>
        </Field>
        {!isGreProto(d.proto) && (
          <Field id="iface-dev" label={tr('Device')}>
            <Input
              id="iface-dev"
              list="netiface-dev-list"
              className="font-mono"
              placeholder="br-lan"
              value={d.device}
              onChange={(e) => {
                set('device', e.target.value);
              }}
            />
            <datalist id="netiface-dev-list">
              {deviceNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </Field>
        )}
        {isGreProto(d.proto) && (
          <>
            <Field
              id="iface-peer"
              label={tr('Remote endpoint')}
              {...explain(tr('Public or reachable IP address of the remote GRE tunnel peer.'), [
                `network.${d.name !== '' ? d.name : 'gre0'}.peeraddr`,
              ])}
              error={errors.peeraddr}
            >
              <Input
                id="iface-peer"
                className="font-mono"
                placeholder={isGre6Proto(d.proto) ? '2001:db8::2' : '203.0.113.2'}
                value={d.peeraddr}
                aria-invalid={errors.peeraddr !== undefined}
                onChange={(e) => {
                  set('peeraddr', e.target.value.trim());
                }}
              />
            </Field>
            <Field
              id="iface-local-gre"
              label={tr('Local endpoint')}
              {...explain(
                tr('Optional local source IP for the outer GRE packets. Leave blank to auto-detect from the bound interface.'),
                [`network.${d.name !== '' ? d.name : 'gre0'}.${isGre6Proto(d.proto) ? 'ip6addr' : 'ipaddr'}`],
              )}
              error={isGre6Proto(d.proto) ? errors.ip6addr : errors.ipaddr}
            >
              <Input
                id="iface-local-gre"
                className="font-mono"
                placeholder={tr('Auto')}
                value={isGre6Proto(d.proto) ? d.ip6addr : d.ipaddr}
                aria-invalid={(isGre6Proto(d.proto) ? errors.ip6addr : errors.ipaddr) !== undefined}
                onChange={(e) => {
                  set(isGre6Proto(d.proto) ? 'ip6addr' : 'ipaddr', e.target.value.trim());
                }}
              />
            </Field>
            <Field
              id="iface-tunlink"
              label={tr('Bound interface (tunlink)')}
              {...explain(
                tr('Optional OpenWrt logical interface (for example wan) whose routes and address carry the outer tunnel.'),
                [`network.${d.name !== '' ? d.name : 'gre0'}.tunlink`],
              )}
            >
              <Input
                id="iface-tunlink"
                className="font-mono"
                placeholder="wan"
                value={d.tunlink}
                onChange={(e) => {
                  set('tunlink', e.target.value.trim());
                }}
              />
            </Field>
            <Field
              id="iface-ikey"
              label={tr('Input key')}
              {...explain(tr('Optional 32-bit GRE key required on incoming packets.'), [
                `network.${d.name !== '' ? d.name : 'gre0'}.ikey`,
              ])}
              error={errors.ikey}
            >
              <Input
                id="iface-ikey"
                className="font-mono"
                placeholder={tr('Optional (e.g. 100 or 0x64)')}
                value={d.ikey}
                aria-invalid={errors.ikey !== undefined}
                onChange={(e) => {
                  set('ikey', e.target.value.trim());
                }}
              />
            </Field>
            <Field
              id="iface-okey"
              label={tr('Output key')}
              {...explain(tr('Optional 32-bit GRE key stamped on outgoing packets.'), [
                `network.${d.name !== '' ? d.name : 'gre0'}.okey`,
              ])}
              error={errors.okey}
            >
              <Input
                id="iface-okey"
                className="font-mono"
                placeholder={tr('Optional (e.g. 100 or 0x64)')}
                value={d.okey}
                aria-invalid={errors.okey !== undefined}
                onChange={(e) => {
                  set('okey', e.target.value.trim());
                }}
              />
            </Field>
            <Field
              id="iface-ttl"
              label="TTL"
              {...explain(tr('Outer packet Time-To-Live (1–255). Leave blank for kernel default.'), [
                `network.${d.name !== '' ? d.name : 'gre0'}.ttl`,
              ])}
              error={errors.ttl}
            >
              <Input
                id="iface-ttl"
                className="max-w-32 tabular"
                inputMode="numeric"
                placeholder={tr('Default')}
                value={d.ttl}
                aria-invalid={errors.ttl !== undefined}
                onChange={(e) => {
                  set('ttl', e.target.value.trim());
                }}
              />
            </Field>
            {!isGre6Proto(d.proto) && (
              <Field
                id="iface-df"
                label={tr("Don't Fragment (DF)")}
                {...explain(
                  tr('Sets the IPv4 Don’t Fragment bit on outer GRE packets. Disable if PMTU discovery is blocked upstream.'),
                  [`network.${d.name !== '' ? d.name : 'gre0'}.df`],
                )}
              >
                <Switch
                  id="iface-df"
                  checked={d.df}
                  onCheckedChange={(v) => {
                    set('df', v);
                  }}
                />
              </Field>
            )}
          </>
        )}
        {d.proto === 'static' && (
          <>
            <Field id="iface-ip" label={tr('IPv4 address')} error={errors.ipaddr}>
              <Input
                id="iface-ip"
                className="font-mono"
                value={d.ipaddr}
                aria-invalid={errors.ipaddr !== undefined}
                onChange={(e) => {
                  set('ipaddr', e.target.value.trim());
                }}
              />
            </Field>
            <Field id="iface-mask" label={tr('IPv4 netmask')} error={errors.netmask}>
              <Input
                id="iface-mask"
                className="font-mono"
                value={d.netmask}
                aria-invalid={errors.netmask !== undefined}
                onChange={(e) => {
                  set('netmask', e.target.value.trim());
                }}
              />
            </Field>
            <Field id="iface-gw" label={tr('IPv4 gateway')} error={errors.gateway}>
              <Input
                id="iface-gw"
                className="font-mono"
                placeholder="Optional"
                value={d.gateway}
                aria-invalid={errors.gateway !== undefined}
                onChange={(e) => {
                  set('gateway', e.target.value.trim());
                }}
              />
            </Field>
            <Field id="iface-dns" label={tr('Custom DNS servers')} error={errors.dns}>
              <Input
                id="iface-dns"
                className="font-mono"
                placeholder="1.1.1.1, 9.9.9.9"
                value={d.dns}
                aria-invalid={errors.dns !== undefined}
                onChange={(e) => {
                  set('dns', e.target.value);
                }}
              />
            </Field>
          </>
        )}
        <Field id="iface-auto" label={tr('Bring up on boot')}>
          <Switch
            id="iface-auto"
            checked={d.auto}
            onCheckedChange={(v) => {
              set('auto', v);
            }}
          />
        </Field>
        <Field id="iface-defroute" label={tr('Use default gateway')}>
          <Switch
            id="iface-defroute"
            checked={d.defaultroute}
            onCheckedChange={(v) => {
              set('defaultroute', v);
            }}
          />
        </Field>
        <Field id="iface-peerdns" label={tr('Use DNS servers advertised by peer')}>
          <Switch
            id="iface-peerdns"
            checked={d.peerdns}
            onCheckedChange={(v) => {
              set('peerdns', v);
            }}
          />
        </Field>
        <Field id="iface-metric" label={tr('Gateway metric')} error={errors.metric}>
          <Input
            id="iface-metric"
            className="max-w-32 tabular"
            inputMode="numeric"
            placeholder="0"
            value={d.metric}
            aria-invalid={errors.metric !== undefined}
            onChange={(e) => {
              set('metric', e.target.value.trim());
            }}
          />
        </Field>
        <Field id="iface-mtu" label={tr('Override MTU')} error={errors.mtu}>
          <Input
            id="iface-mtu"
            className="max-w-32 tabular"
            inputMode="numeric"
            placeholder={tr('Device default')}
            value={d.mtu}
            aria-invalid={errors.mtu !== undefined}
            onChange={(e) => {
              set('mtu', e.target.value.trim());
            }}
          />
        </Field>
        {d.macaddr !== '' && (
          <Field
            id="iface-mac"
            label={tr('Legacy MAC override')}
            {...explain(tr('Prefer setting MAC overrides on Devices rather than on the logical interface.'), [])}
            error={errors.macaddr}
          >
            <div className="flex flex-wrap gap-2">
              <Input
                id="iface-mac"
                className="min-w-0 flex-1 font-mono"
                value={d.macaddr}
                aria-invalid={errors.macaddr !== undefined}
                onChange={(e) => {
                  set('macaddr', e.target.value);
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  set('macaddr', randomLocalMac());
                }}
              >
                {tr('Random')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  set('macaddr', '');
                }}
              >
                {tr('Clear')}
              </Button>
            </div>
          </Field>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          {tr('Cancel')}
        </Button>
        <Button type="button" disabled={busy || invalid} onClick={onSave}>
          {busy ? tr('Saving…') : tr('Save & apply')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
