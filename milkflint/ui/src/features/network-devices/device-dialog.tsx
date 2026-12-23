import { tr } from '@/lib/i18n';
import type { ReactElement } from 'react';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { randomLocalMac } from '@/lib/api/network';
import { type DeviceDraft, type DeviceKind, validateDevice } from './model';

export function DeviceDialog({
  draft,
  existingNames,
  deviceNames,
  liveMac,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: DeviceDraft | undefined;
  existingNames: ReadonlySet<string>;
  deviceNames: readonly string[];
  liveMac: string | undefined;
  busy: boolean;
  onChange: (next: DeviceDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  const d = draft;
  return (
    <Dialog
      open={d !== undefined}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      {d !== undefined && (
        <DeviceDialogInner
          draft={d}
          existingNames={existingNames}
          deviceNames={deviceNames}
          liveMac={liveMac}
          busy={busy}
          onChange={onChange}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </Dialog>
  );
}

function DeviceDialogInner({
  draft: d,
  existingNames,
  deviceNames,
  liveMac,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  draft: DeviceDraft;
  existingNames: ReadonlySet<string>;
  deviceNames: readonly string[];
  liveMac: string | undefined;
  busy: boolean;
  onChange: (next: DeviceDraft) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  const set = <K extends keyof DeviceDraft>(key: K, value: DeviceDraft[K]): void => {
    onChange({ ...d, [key]: value });
  };

  // Lazy-import validation helper via props/model
  return (
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{d.isNew ? tr('Add network device') : tr('Configure {0}', d.name)}</DialogTitle>
        <DialogDescription>
          {tr('Override MAC address, MTU, IPv6, or bridge/VLAN properties in network configuration.')}
        </DialogDescription>
      </DialogHeader>
      <DeviceDialogBody
        draft={d}
        existingNames={existingNames}
        deviceNames={deviceNames}
        liveMac={liveMac}
        busy={busy}
        set={set}
        onClose={onClose}
        onSave={onSave}
      />
    </DialogContent>
  );
}

function DeviceDialogBody({
  draft: d,
  existingNames,
  deviceNames,
  liveMac,
  busy,
  set,
  onClose,
  onSave,
}: {
  draft: DeviceDraft;
  existingNames: ReadonlySet<string>;
  deviceNames: readonly string[];
  liveMac: string | undefined;
  busy: boolean;
  set: <K extends keyof DeviceDraft>(key: K, value: DeviceDraft[K]) => void;
  onClose: () => void;
  onSave: () => void;
}): ReactElement {
  const errors = validateDevice(d, existingNames);
  const invalid = Object.keys(errors).length > 0;
  const sec = d.uciSection ?? d.name;

  return (
    <>
      <div className="divide-y">
        {d.isNew && (
          <>
            <Field id="dev-type" label={tr('Device type')} {...explain(tr('Virtual device kind to create in UCI network.'), [])}>
              <Select
                value={d.uciType}
                onValueChange={(v) => {
                  set('uciType', v as DeviceKind);
                }}
              >
                <SelectTrigger id="dev-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="8021q">VLAN (802.1q)</SelectItem>
                  <SelectItem value="8021ad">VLAN (802.1ad QinQ)</SelectItem>
                  <SelectItem value="bridge">{tr('Bridge device')}</SelectItem>
                  <SelectItem value="macvlan">{tr('MACVLAN virtual interface')}</SelectItem>
                  <SelectItem value="device">{tr('Ethernet / port override')}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field
              id="dev-name"
              label={tr('Device name')}
              {...explain(tr('Kernel interface name (for example wan.100 or br-iot).'), [])}
              error={errors.name}
            >
              <Input
                id="dev-name"
                className="font-mono"
                placeholder={d.uciType === 'bridge' ? 'br-custom' : 'wan.100'}
                value={d.name}
                aria-invalid={errors.name !== undefined}
                onChange={(e) => {
                  set('name', e.target.value);
                }}
              />
            </Field>
          </>
        )}

        {(d.uciType === '8021q' || d.uciType === '8021ad' || d.uciType === 'macvlan') && (
          <Field
            id="dev-base"
            label={tr('Base device')}
            {...explain(tr('Underlying physical or bridge device.'), [`network.${sec}.ifname`])}
            error={errors.ifname}
          >
            <Input
              id="dev-base"
              list="netdev-base-list"
              className="font-mono"
              placeholder="wan"
              value={d.ifname}
              aria-invalid={errors.ifname !== undefined}
              onChange={(e) => {
                set('ifname', e.target.value);
              }}
            />
            <datalist id="netdev-base-list">
              {deviceNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </Field>
        )}

        {(d.uciType === '8021q' || d.uciType === '8021ad') && (
          <Field
            id="dev-vid"
            label={tr('VLAN ID')}
            {...explain(tr('IEEE 802.1Q VLAN tag from 1 to 4094.'), [`network.${sec}.vid`])}
            error={errors.vid}
          >
            <Input
              id="dev-vid"
              className="max-w-32 tabular"
              inputMode="numeric"
              value={d.vid}
              aria-invalid={errors.vid !== undefined}
              onChange={(e) => {
                set('vid', e.target.value.trim());
              }}
            />
          </Field>
        )}

        {d.uciType === 'macvlan' && (
          <Field
            id="dev-mv-mode"
            label={tr('MACVLAN mode')}
            {...explain(tr('Virtual forwarding mode.'), [`network.${sec}.mode`])}
          >
            <Select
              value={d.mode !== '' ? d.mode : 'vepa'}
              onValueChange={(v) => {
                set('mode', v);
              }}
            >
              <SelectTrigger id="dev-mv-mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="vepa">{tr('VEPA (default)')}</SelectItem>
                <SelectItem value="bridge">Bridge</SelectItem>
                <SelectItem value="private">{tr('Private')}</SelectItem>
                <SelectItem value="passthru">Passthru</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        )}

        {d.uciType === 'bridge' && (
          <>
            <Field
              id="dev-ports"
              label={tr('Bridge ports')}
              {...explain(tr('Space-separated member interfaces included in this bridge.'), [`network.${sec}.ports`])}
            >
              <Input
                id="dev-ports"
                className="font-mono"
                placeholder="lan2 lan3 lan4"
                value={d.ports}
                onChange={(e) => {
                  set('ports', e.target.value);
                }}
              />
            </Field>
            <Field
              id="dev-stp"
              label="Spanning Tree Protocol (STP)"
              {...explain(tr('Prevent Layer 2 switching loops.'), [`network.${sec}.stp`])}
            >
              <Switch
                id="dev-stp"
                checked={d.stp}
                onCheckedChange={(v) => {
                  set('stp', v);
                }}
              />
            </Field>
            <Field
              id="dev-igmp"
              label={tr('IGMP snooping')}
              {...explain(tr('Limit multicast flooding across bridge ports.'), [`network.${sec}.igmp_snooping`])}
            >
              <Switch
                id="dev-igmp"
                checked={d.igmpSnooping}
                onCheckedChange={(v) => {
                  set('igmpSnooping', v);
                }}
              />
            </Field>
            <Field
              id="dev-empty"
              label={tr('Bring up empty bridge')}
              {...explain(tr('Keep bridge interface up without member ports.'), [`network.${sec}.bridge_empty`])}
            >
              <Switch
                id="dev-empty"
                checked={d.bridgeEmpty}
                onCheckedChange={(v) => {
                  set('bridgeEmpty', v);
                }}
              />
            </Field>
          </>
        )}

        <Field
          id="dev-mac"
          label={tr('MAC address override')}
          {...explain(
            liveMac !== undefined
              ? tr('Current hardware/active MAC: {0}. Leave blank to restore default.', liveMac)
              : tr('Leave blank to use the hardware MAC address.'),
            [`network.${sec}.macaddr`],
          )}
          error={errors.macaddr}
        >
          <div className="flex flex-wrap gap-2">
            <Input
              id="dev-mac"
              className="min-w-0 flex-1 font-mono"
              autoComplete="off"
              spellCheck={false}
              placeholder={liveMac ?? tr('Hardware default')}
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
            {d.macaddr !== '' && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  set('macaddr', '');
                }}
              >
                {tr('Reset')}
              </Button>
            )}
          </div>
        </Field>

        <Field
          id="dev-mtu"
          label="MTU"
          {...explain(tr('Optional IPv4 MTU (576–9000). Leave blank for default.'), [`network.${sec}.mtu`])}
          error={errors.mtu}
        >
          <Input
            id="dev-mtu"
            className="max-w-32 tabular"
            inputMode="numeric"
            placeholder={tr('Default')}
            value={d.mtu}
            aria-invalid={errors.mtu !== undefined}
            onChange={(e) => {
              set('mtu', e.target.value.trim());
            }}
          />
        </Field>

        <Field id="dev-ipv6" label={tr('IPv6 on device')}>
          <Select
            value={d.ipv6}
            onValueChange={(v) => {
              set('ipv6', v as DeviceDraft['ipv6']);
            }}
          >
            <SelectTrigger id="dev-ipv6" className="max-w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">{tr('System default')}</SelectItem>
              <SelectItem value="1">{tr('Enabled')}</SelectItem>
              <SelectItem value="0">{tr('Disabled')}</SelectItem>
            </SelectContent>
          </Select>
        </Field>

        {d.ipv6 !== '0' && (
          <Field id="dev-mtu6" label={tr('IPv6 MTU')} error={errors.mtu6}>
            <Input
              id="dev-mtu6"
              className="max-w-32 tabular"
              inputMode="numeric"
              placeholder={tr('Default')}
              value={d.mtu6}
              aria-invalid={errors.mtu6 !== undefined}
              onChange={(e) => {
                set('mtu6', e.target.value.trim());
              }}
            />
          </Field>
        )}

        <Field id="dev-promisc" label={tr('Promiscuous mode')}>
          <Switch
            id="dev-promisc"
            checked={d.promisc}
            onCheckedChange={(v) => {
              set('promisc', v);
            }}
          />
        </Field>

        <Field id="dev-txq" label={tr('TX queue length')} error={errors.txqueuelen}>
          <Input
            id="dev-txq"
            className="max-w-32 tabular"
            inputMode="numeric"
            placeholder={tr('Default')}
            value={d.txqueuelen}
            aria-invalid={errors.txqueuelen !== undefined}
            onChange={(e) => {
              set('txqueuelen', e.target.value.trim());
            }}
          />
        </Field>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          {tr('Cancel')}
        </Button>
        <Button type="button" disabled={busy || invalid} onClick={onSave}>
          {busy ? tr('Saving…') : tr('Save & apply')}
        </Button>
      </DialogFooter>
    </>
  );
}
