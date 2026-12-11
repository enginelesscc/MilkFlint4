import type { ReactElement } from 'react';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  type Mwan3InterfaceDraft,
  type Mwan3MemberDraft,
  type Mwan3PolicyDraft,
  type Mwan3RuleDraft,
  validateMwan3Interface,
  validateMwan3Member,
  validateMwan3Policy,
  validateMwan3Rule,
} from './model';

export function Mwan3InterfaceDialog({
  draft,
  existingNames,
  networkInterfaces,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: Mwan3InterfaceDraft | undefined;
  existingNames: ReadonlySet<string>;
  networkInterfaces: readonly string[];
  busy: boolean;
  onChange: (next: Mwan3InterfaceDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  return (
    <Dialog
      open={draft !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {draft !== undefined && (
        <InterfaceDialogBody
          draft={draft}
          existingNames={existingNames}
          networkInterfaces={networkInterfaces}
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
  networkInterfaces,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: Mwan3InterfaceDraft;
  existingNames: ReadonlySet<string>;
  networkInterfaces: readonly string[];
  busy: boolean;
  onChange: (next: Mwan3InterfaceDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  const set = <K extends keyof Mwan3InterfaceDraft>(key: K, value: Mwan3InterfaceDraft[K]): void => {
    onChange({ ...d, [key]: value });
  };
  const errors = validateMwan3Interface(d, existingNames);
  const invalid = Object.keys(errors).length > 0;

  return (
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{d.isNew ? 'Add tracked WAN interface' : `Edit ${d.name}`}</DialogTitle>
        <DialogDescription>
          Health-check parameters used by mwan3track to decide whether this interface is online or down.
        </DialogDescription>
      </DialogHeader>
      <div className="divide-y">
        {d.isNew && (
          <Field
            id="mwan-if-name"
            label="Logical interface"
            {...explain('Must match an OpenWrt interface name in /etc/config/network (e.g. wan, wanb, wwan).', ['mwan3.<iface>'])}
            error={errors.name}
          >
            <Input
              id="mwan-if-name"
              list="mwan-net-ifaces"
              className="font-mono"
              placeholder="wanb"
              value={d.name}
              aria-invalid={errors.name !== undefined}
              onChange={(e) => {
                set('name', e.target.value);
              }}
            />
            <datalist id="mwan-net-ifaces">
              {networkInterfaces.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </Field>
        )}
        <Field id="mwan-if-enabled" label="Enabled">
          <Switch
            id="mwan-if-enabled"
            checked={d.enabled}
            onCheckedChange={(v) => {
              set('enabled', v);
            }}
          />
        </Field>
        <Field id="mwan-if-family" label="Address family">
          <Select
            value={d.family}
            onValueChange={(v) => {
              set('family', v === 'ipv6' ? 'ipv6' : 'ipv4');
            }}
          >
            <SelectTrigger id="mwan-if-family">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ipv4">IPv4</SelectItem>
              <SelectItem value="ipv6">IPv6</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field
          id="mwan-if-track"
          label="Tracking hosts"
          {...explain('Reliable external IP addresses pinged through this WAN interface to verify internet reachability.', [
            `mwan3.${d.name !== '' ? d.name : 'wan'}.track_ip`,
          ])}
          error={errors.trackIpsText}
        >
          <Input
            id="mwan-if-track"
            className="font-mono"
            placeholder="1.1.1.1, 1.0.0.1"
            value={d.trackIpsText}
            aria-invalid={errors.trackIpsText !== undefined}
            onChange={(e) => {
              set('trackIpsText', e.target.value);
            }}
          />
        </Field>
        <Field
          id="mwan-if-reliability"
          label="Tracking reliability"
          {...explain('Minimum number of tracking hosts that must reply for the link to count as up.', [
            `mwan3.${d.name !== '' ? d.name : 'wan'}.reliability`,
          ])}
          error={errors.reliability}
        >
          <Input
            id="mwan-if-reliability"
            className="max-w-32 tabular"
            inputMode="numeric"
            value={d.reliability}
            aria-invalid={errors.reliability !== undefined}
            onChange={(e) => {
              set('reliability', e.target.value.trim());
            }}
          />
        </Field>
        <Field id="mwan-if-interval" label="Ping interval (s)" error={errors.interval}>
          <Input
            id="mwan-if-interval"
            className="max-w-32 tabular"
            inputMode="numeric"
            value={d.interval}
            aria-invalid={errors.interval !== undefined}
            onChange={(e) => {
              set('interval', e.target.value.trim());
            }}
          />
        </Field>
        <Field id="mwan-if-timeout" label="Ping timeout (s)" error={errors.timeout}>
          <Input
            id="mwan-if-timeout"
            className="max-w-32 tabular"
            inputMode="numeric"
            value={d.timeout}
            aria-invalid={errors.timeout !== undefined}
            onChange={(e) => {
              set('timeout', e.target.value.trim());
            }}
          />
        </Field>
        <Field id="mwan-if-count" label="Pings per check" error={errors.count}>
          <Input
            id="mwan-if-count"
            className="max-w-32 tabular"
            inputMode="numeric"
            value={d.count}
            aria-invalid={errors.count !== undefined}
            onChange={(e) => {
              set('count', e.target.value.trim());
            }}
          />
        </Field>
        <Field
          id="mwan-if-down"
          label="Failover after (failures)"
          {...explain('Consecutive failed checks before marking this interface offline.', [
            `mwan3.${d.name !== '' ? d.name : 'wan'}.down`,
          ])}
          error={errors.down}
        >
          <Input
            id="mwan-if-down"
            className="max-w-32 tabular"
            inputMode="numeric"
            value={d.down}
            aria-invalid={errors.down !== undefined}
            onChange={(e) => {
              set('down', e.target.value.trim());
            }}
          />
        </Field>
        <Field
          id="mwan-if-up"
          label="Recover after (successes)"
          {...explain('Consecutive successful checks before marking a down interface online again.', [
            `mwan3.${d.name !== '' ? d.name : 'wan'}.up`,
          ])}
          error={errors.up}
        >
          <Input
            id="mwan-if-up"
            className="max-w-32 tabular"
            inputMode="numeric"
            value={d.up}
            aria-invalid={errors.up !== undefined}
            onChange={(e) => {
              set('up', e.target.value.trim());
            }}
          />
        </Field>
        <Field id="mwan-if-init" label="Initial state">
          <Select
            value={d.initialState}
            onValueChange={(v) => {
              set('initialState', v === 'offline' ? 'offline' : 'online');
            }}
          >
            <SelectTrigger id="mwan-if-init">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="online">Online</SelectItem>
              <SelectItem value="offline">Offline</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" disabled={busy || invalid} onClick={onSave}>
          {busy ? 'Saving…' : 'Save & apply'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

export function Mwan3MemberDialog({
  draft,
  existingNames,
  interfaceNames,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: Mwan3MemberDraft | undefined;
  existingNames: ReadonlySet<string>;
  interfaceNames: readonly string[];
  busy: boolean;
  onChange: (next: Mwan3MemberDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  return (
    <Dialog
      open={draft !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {draft !== undefined && (
        <MemberDialogBody
          draft={draft}
          existingNames={existingNames}
          interfaceNames={interfaceNames}
          busy={busy}
          onChange={onChange}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </Dialog>
  );
}

function MemberDialogBody({
  draft: d,
  existingNames,
  interfaceNames,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: Mwan3MemberDraft;
  existingNames: ReadonlySet<string>;
  interfaceNames: readonly string[];
  busy: boolean;
  onChange: (next: Mwan3MemberDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  const set = <K extends keyof Mwan3MemberDraft>(key: K, value: Mwan3MemberDraft[K]): void => {
    onChange({ ...d, [key]: value });
  };
  const errors = validateMwan3Member(d, existingNames);
  const invalid = Object.keys(errors).length > 0;

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{d.isNew ? 'Add policy member' : `Edit ${d.name}`}</DialogTitle>
        <DialogDescription>
          Pairs a WAN interface with a priority metric (lower wins) and load-balancing weight.
        </DialogDescription>
      </DialogHeader>
      <div className="divide-y">
        {d.isNew && (
          <Field id="mwan-mem-name" label="Member name" error={errors.name}>
            <Input
              id="mwan-mem-name"
              className="font-mono"
              placeholder="wan_m1_w3"
              value={d.name}
              aria-invalid={errors.name !== undefined}
              onChange={(e) => {
                set('name', e.target.value);
              }}
            />
          </Field>
        )}
        <Field id="mwan-mem-iface" label="WAN interface" error={errors.iface}>
          <Select
            value={d.iface}
            onValueChange={(v) => {
              set('iface', v);
            }}
          >
            <SelectTrigger id="mwan-mem-iface">
              <SelectValue placeholder="Choose interface" />
            </SelectTrigger>
            <SelectContent>
              {interfaceNames.map((n) => (
                <SelectItem key={n} value={n}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field
          id="mwan-mem-metric"
          label="Metric"
          {...explain('Lower metrics are preferred first. Equal metrics load-balance according to weight.', [
            `mwan3.${d.name !== '' ? d.name : 'member'}.metric`,
          ])}
          error={errors.metric}
        >
          <Input
            id="mwan-mem-metric"
            className="max-w-32 tabular"
            inputMode="numeric"
            value={d.metric}
            aria-invalid={errors.metric !== undefined}
            onChange={(e) => {
              set('metric', e.target.value.trim());
            }}
          />
        </Field>
        <Field
          id="mwan-mem-weight"
          label="Weight"
          {...explain('Relative traffic share when multiple members share the same lowest online metric.', [
            `mwan3.${d.name !== '' ? d.name : 'member'}.weight`,
          ])}
          error={errors.weight}
        >
          <Input
            id="mwan-mem-weight"
            className="max-w-32 tabular"
            inputMode="numeric"
            value={d.weight}
            aria-invalid={errors.weight !== undefined}
            onChange={(e) => {
              set('weight', e.target.value.trim());
            }}
          />
        </Field>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" disabled={busy || invalid} onClick={onSave}>
          {busy ? 'Saving…' : 'Save & apply'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

export function Mwan3PolicyDialog({
  draft,
  existingNames,
  memberNames,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: Mwan3PolicyDraft | undefined;
  existingNames: ReadonlySet<string>;
  memberNames: readonly string[];
  busy: boolean;
  onChange: (next: Mwan3PolicyDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  return (
    <Dialog
      open={draft !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {draft !== undefined && (
        <PolicyDialogBody
          draft={draft}
          existingNames={existingNames}
          memberNames={memberNames}
          busy={busy}
          onChange={onChange}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </Dialog>
  );
}

function PolicyDialogBody({
  draft: d,
  existingNames,
  memberNames,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: Mwan3PolicyDraft;
  existingNames: ReadonlySet<string>;
  memberNames: readonly string[];
  busy: boolean;
  onChange: (next: Mwan3PolicyDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  const set = <K extends keyof Mwan3PolicyDraft>(key: K, value: Mwan3PolicyDraft[K]): void => {
    onChange({ ...d, [key]: value });
  };
  const errors = validateMwan3Policy(d, existingNames);
  const invalid = Object.keys(errors).length > 0;

  const toggleMember = (m: string): void => {
    const has = d.useMembers.includes(m);
    set('useMembers', has ? d.useMembers.filter((x) => x !== m) : [...d.useMembers, m]);
  };

  return (
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{d.isNew ? 'Add routing policy' : `Edit ${d.name}`}</DialogTitle>
        <DialogDescription>Choose which members belong to this policy and what happens if all are down.</DialogDescription>
      </DialogHeader>
      <div className="divide-y">
        {d.isNew && (
          <Field id="mwan-pol-name" label="Policy name" error={errors.name}>
            <Input
              id="mwan-pol-name"
              className="font-mono"
              placeholder="wan_failover"
              value={d.name}
              aria-invalid={errors.name !== undefined}
              onChange={(e) => {
                set('name', e.target.value);
              }}
            />
          </Field>
        )}
        <Field id="mwan-pol-members" label="Members used" error={errors.useMembers}>
          <div className="flex flex-wrap gap-2 py-1">
            {memberNames.map((m) => {
              const selected = d.useMembers.includes(m);
              return (
                <Button
                  key={m}
                  type="button"
                  size="sm"
                  variant={selected ? 'default' : 'outline'}
                  className="font-mono text-xs"
                  onClick={() => {
                    toggleMember(m);
                  }}
                >
                  {m}
                </Button>
              );
            })}
          </div>
        </Field>
        <Field
          id="mwan-pol-resort"
          label="Last resort"
          {...explain('Action taken when every member in this policy is offline.', [
            `mwan3.${d.name !== '' ? d.name : 'policy'}.last_resort`,
          ])}
        >
          <Select
            value={d.lastResort}
            onValueChange={(v) => {
              set('lastResort', v === 'blackhole' || v === 'default' ? v : 'unreachable');
            }}
          >
            <SelectTrigger id="mwan-pol-resort">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unreachable">Unreachable (reject with ICMP)</SelectItem>
              <SelectItem value="blackhole">Blackhole (drop silently)</SelectItem>
              <SelectItem value="default">Default routing table</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" disabled={busy || invalid} onClick={onSave}>
          {busy ? 'Saving…' : 'Save & apply'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

export function Mwan3RuleDialog({
  draft,
  existingNames,
  policyNames,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: Mwan3RuleDraft | undefined;
  existingNames: ReadonlySet<string>;
  policyNames: readonly string[];
  busy: boolean;
  onChange: (next: Mwan3RuleDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  return (
    <Dialog
      open={draft !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {draft !== undefined && (
        <RuleDialogBody
          draft={draft}
          existingNames={existingNames}
          policyNames={policyNames}
          busy={busy}
          onChange={onChange}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </Dialog>
  );
}

function RuleDialogBody({
  draft: d,
  existingNames,
  policyNames,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: Mwan3RuleDraft;
  existingNames: ReadonlySet<string>;
  policyNames: readonly string[];
  busy: boolean;
  onChange: (next: Mwan3RuleDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  const set = <K extends keyof Mwan3RuleDraft>(key: K, value: Mwan3RuleDraft[K]): void => {
    onChange({ ...d, [key]: value });
  };
  const errors = validateMwan3Rule(d, existingNames);
  const invalid = Object.keys(errors).length > 0;

  return (
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{d.isNew ? 'Add traffic rule' : `Edit ${d.name}`}</DialogTitle>
        <DialogDescription>Match outgoing connections and assign them to a Multi-WAN policy.</DialogDescription>
      </DialogHeader>
      <div className="divide-y">
        {d.isNew && (
          <Field id="mwan-rule-name" label="Rule name" error={errors.name}>
            <Input
              id="mwan-rule-name"
              className="font-mono"
              placeholder="banking_sticky"
              value={d.name}
              aria-invalid={errors.name !== undefined}
              onChange={(e) => {
                set('name', e.target.value);
              }}
            />
          </Field>
        )}
        <Field id="mwan-rule-policy" label="Policy assigned" error={errors.usePolicy}>
          <Select
            value={d.usePolicy}
            onValueChange={(v) => {
              set('usePolicy', v);
            }}
          >
            <SelectTrigger id="mwan-rule-policy">
              <SelectValue placeholder="Choose policy" />
            </SelectTrigger>
            <SelectContent>
              {policyNames.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field id="mwan-rule-family" label="Address family">
          <Select
            value={d.family}
            onValueChange={(v) => {
              set('family', v === 'ipv4' || v === 'ipv6' ? v : 'any');
            }}
          >
            <SelectTrigger id="mwan-rule-family">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="any">IPv4 & IPv6</SelectItem>
              <SelectItem value="ipv4">IPv4 only</SelectItem>
              <SelectItem value="ipv6">IPv6 only</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field id="mwan-rule-proto" label="Protocol">
          <Select
            value={d.proto}
            onValueChange={(v) => {
              set('proto', v);
            }}
          >
            <SelectTrigger id="mwan-rule-proto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All protocols</SelectItem>
              <SelectItem value="tcp">TCP</SelectItem>
              <SelectItem value="udp">UDP</SelectItem>
              <SelectItem value="icmp">ICMP</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field id="mwan-rule-src-ip" label="Source address">
          <Input
            id="mwan-rule-src-ip"
            className="font-mono"
            placeholder="Any (e.g. 192.168.1.50)"
            value={d.srcIp}
            onChange={(e) => {
              set('srcIp', e.target.value.trim());
            }}
          />
        </Field>
        <Field id="mwan-rule-src-port" label="Source port" error={errors.srcPort}>
          <Input
            id="mwan-rule-src-port"
            className="font-mono"
            placeholder="Any"
            value={d.srcPort}
            aria-invalid={errors.srcPort !== undefined}
            onChange={(e) => {
              set('srcPort', e.target.value.trim());
            }}
          />
        </Field>
        <Field id="mwan-rule-dest-ip" label="Destination address">
          <Input
            id="mwan-rule-dest-ip"
            className="font-mono"
            placeholder="Any (e.g. 0.0.0.0/0)"
            value={d.destIp}
            onChange={(e) => {
              set('destIp', e.target.value.trim());
            }}
          />
        </Field>
        <Field id="mwan-rule-dest-port" label="Destination port" error={errors.destPort}>
          <Input
            id="mwan-rule-dest-port"
            className="font-mono"
            placeholder="Any (e.g. 443)"
            value={d.destPort}
            aria-invalid={errors.destPort !== undefined}
            onChange={(e) => {
              set('destPort', e.target.value.trim());
            }}
          />
        </Field>
        <Field
          id="mwan-rule-sticky"
          label="Sticky session"
          {...explain(
            'Keeps traffic from the same client to the same destination on one WAN (important for HTTPS banking and logins).',
            [`mwan3.${d.name !== '' ? d.name : 'rule'}.sticky`],
          )}
        >
          <Switch
            id="mwan-rule-sticky"
            checked={d.sticky}
            onCheckedChange={(v) => {
              set('sticky', v);
            }}
          />
        </Field>
        {d.sticky && (
          <Field id="mwan-rule-timeout" label="Sticky timeout (s)" error={errors.timeout}>
            <Input
              id="mwan-rule-timeout"
              className="max-w-32 tabular"
              inputMode="numeric"
              placeholder="600"
              value={d.timeout}
              aria-invalid={errors.timeout !== undefined}
              onChange={(e) => {
                set('timeout', e.target.value.trim());
              }}
            />
          </Field>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" disabled={busy || invalid} onClick={onSave}>
          {busy ? 'Saving…' : 'Save & apply'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
