// A device's side sheet, opened from its row: how it's connected now, its
// name and reserved address (a DHCP host section), its Device control state
// (paused, off until…) with the way there, and its data usage.
import { tr, trNodes } from '@/lib/i18n';
import { type ReactElement, useCallback, useState } from 'react';
import { useLoad } from '@/hooks/use-load';
import { deviceStatus } from '../device-control/api';
import { InfoRow } from '@/components/card-heading';
import { SignalReading } from '@/components/charts/signal-bars';
import { EditorSheet } from '@/components/editor-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Change } from '@/lib/api/uci';
import { formatBitrate, formatDuration } from '@/lib/format';
import { href } from '@/lib/router';
import { DialogField, SwitchRow } from '../firewall/parts';
import { GoLink } from '@/components/page-kit';
import type { ClientsData, Device } from './api';
import { formatFirstSeen } from './first-seen';
import { connectionText, deviceLabel, editChanges, nameError, reservedIp, reserveError } from './model';
import { formatLiveSpeed } from './speed';

export function DeviceSheet({
  device,
  data,
  links,
  onClose,
  onSave,
}: {
  device: Device;
  data: ClientsData;
  /** the Firewall and Data usage pages are there (router mode) */
  links: boolean;
  onClose: () => void;
  onSave: (changes: Change[]) => void;
}): ReactElement {
  const associated = device.wifi?.associationFrequency;
  const otherLinks = device.wifi?.linkFrequencies?.filter((freq) => freq !== associated) ?? [];
  const [name, setName] = useState(device.name ?? '');
  const [reserve, setReserve] = useState(reservedIp(device.reservation) !== undefined);
  const [ip, setIp] = useState(reservedIp(device.reservation) ?? device.ip ?? '');
  const ipError = reserve ? reserveError(ip, device.mac, data) : undefined;
  const badName = nameError(name);
  // its Device control state, read once the sheet opens (router mode only)
  const control = useLoad(useCallback(async () => (links ? deviceStatus(device.mac) : undefined), [links, device.mac])).data;

  return (
    <EditorSheet
      title={deviceLabel(device.name)}
      description={<span className="font-mono break-all">{device.mac}</span>}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr('Cancel')}
          </Button>
          <Button
            disabled={ipError !== undefined || badName !== undefined}
            onClick={() => {
              onSave(editChanges(device.reservation?.['.name'], device.mac, name, reserve, ip));
            }}
          >
            {tr('Save & apply')}
          </Button>
        </>
      }
    >
      <section aria-labelledby="dev-now" className="px-6 pt-4 pb-2">
        <h3 id="dev-now" className="sr-only">
          {tr('Now')}
        </h3>
        <InfoRow label={tr('Connection')}>{connectionText(device)}</InfoRow>
        <InfoRow label={tr('Address')}>
          {device.ip === undefined ? tr('None yet') : <span className="font-mono">{device.ip}</span>}
        </InfoRow>
        <InfoRow label={tr('First seen')}>{formatFirstSeen(device.firstSeen) ?? tr('Not recorded yet')}</InfoRow>
        {(device.down !== undefined || device.up !== undefined) && (
          <InfoRow label={tr('Live speed')}>{formatLiveSpeed(device.down, device.up, formatBitrate) ?? '—'}</InfoRow>
        )}
        {device.wifi !== undefined && (
          <>
            {associated !== undefined && <InfoRow label={tr('Association frequency')}>{String(associated)} MHz</InfoRow>}
            {otherLinks.length > 0 && (
              <InfoRow label={associated === undefined ? tr('Link frequencies') : tr('Other links')}>
                {otherLinks.map((freq) => `${String(freq)} MHz`).join(', ')}
              </InfoRow>
            )}
            <InfoRow label="Signal">
              <SignalReading dbm={device.wifi.signal} snr={device.wifi.snr} empty="—" className="justify-end" />
            </InfoRow>
            <InfoRow label={tr('Link speed')}>{device.wifi.rate === undefined ? '—' : formatBitrate(device.wifi.rate)}</InfoRow>
            <InfoRow label={tr('Connected for')}>
              {device.wifi.connected === undefined ? '—' : formatDuration(device.wifi.connected)}
            </InfoRow>
          </>
        )}
        {device.leaseExpires !== undefined && device.leaseExpires > 0 && (
          <InfoRow label={tr('DHCP lease time')}>{trNodes('{0} left', formatDuration(device.leaseExpires))}</InfoRow>
        )}
      </section>
      <div className="flex flex-col gap-5 border-t px-6 py-5">
        <DialogField
          id="dev-name"
          label="Name"
          hint={tr('Use this name to identify the device on your local network.')}
          error={badName}
        >
          <Input
            id="dev-name"
            value={name}
            placeholder={tr('e.g. living-room-tv')}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={badName !== undefined}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
        </DialogField>
        <SwitchRow
          id="dev-reserve"
          checked={reserve}
          onChange={setReserve}
          title={tr('Reserve an IP address')}
          hint={tr('A fixed address is useful for printers and port forwarding.')}
          why={
            <>
              {trNodes(
                'The router saves the MAC address and reserved IP address in {0}. The reservation takes effect when the device renews its DHCP lease. Reconnect the device to request a new lease.',
                <code className="font-mono">/etc/config/dhcp</code>,
              )}
            </>
          }
        />
        {reserve && (
          <DialogField id="dev-ip" label={tr('IP address')} error={ipError}>
            <Input
              id="dev-ip"
              value={ip}
              className="font-mono"
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={ipError !== undefined}
              onChange={(e) => {
                setIp(e.target.value.trim());
              }}
            />
          </DialogField>
        )}
      </div>
      {links && (
        <section aria-labelledby="dev-more" className="flex flex-col gap-3 border-t px-6 py-5">
          <h3 id="dev-more" className="text-sm font-medium">
            {tr('More for this device')}
          </h3>
          <div className="flex flex-col gap-1">
            <GoLink href={`${href('data-statistics')}/${device.mac}`}>{tr('Its data usage')}</GoLink>
            <p className="text-xs text-muted-foreground">{tr('What it has downloaded and uploaded this period.')}</p>
          </div>
          <div className="flex flex-col gap-1">
            <GoLink href={`${href('device-control')}/${device.mac}`}>
              {control === undefined ? tr('When it may use the internet') : tr('Device control')}
            </GoLink>
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {control === undefined
                ? tr('Set a schedule, pause access or block this device in Device control.')
                : `${control.who === undefined ? '' : `${control.who} · `}${control.text}${control.next === undefined ? '' : `. ${control.next}`}.`}
            </p>
          </div>
        </section>
      )}
    </EditorSheet>
  );
}
