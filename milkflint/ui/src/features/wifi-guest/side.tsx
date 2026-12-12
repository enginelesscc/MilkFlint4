// Beside a guest network's settings: the devices on it now, and what they may
// reach (as the firewall has it, which the Firewall page can change).
import { tr, trNodes } from '@/lib/i18n';
import { CheckIcon, XIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { CardHeading } from '@/components/card-heading';
import { SignalReading } from '@/components/charts/signal-bars';
import { Card, CardContent } from '@/components/ui/card';
import { formatDuration } from '@/lib/format';
import { href } from '@/lib/router';
import type { Guest } from './api';
import { type Access, labelOf, type NetForm } from './model';

function Can({ yes, children }: { yes: boolean; children: ReactNode }): ReactElement {
  return (
    <li className="flex items-start gap-2.5 text-sm">
      {yes ? (
        <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
      ) : (
        <XIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      )}
      <span>
        <span className="sr-only">{yes ? tr('Can reach:') + ' ' : tr('Can’t reach:') + ' '}</span>
        {children}
      </span>
    </li>
  );
}

/** A guest's address (in mono, an identifier), then its band and time connected. */
function GuestLine({ ip, rest }: { ip: string | undefined; rest: readonly (string | undefined)[] }): ReactElement {
  const words = rest.filter((x) => x !== undefined).join(' · ');
  return (
    <div className="truncate text-xs text-muted-foreground tabular">
      {ip !== undefined && <span className="font-mono">{ip}</span>}
      {ip !== undefined && words !== '' && ' · '}
      {words}
    </div>
  );
}

export function ConnectedNow({ guests, on }: { guests: readonly Guest[] | undefined; on: boolean }): ReactElement {
  return (
    <Card className="gap-0">
      <CardHeading
        title={tr('Connected now')}
        status={
          guests === undefined
            ? tr('Looking…')
            : guests.length === 0
              ? on
                ? tr('No devices right now.')
                : tr('This network is off.')
              : tr(guests.length === 1 ? '{0} device, strongest first.' : '{0} devices, strongest first.', String(guests.length))
        }
      />
      {guests !== undefined && guests.length > 0 && (
        <ul className="mt-3 divide-y border-t">
          {guests.map((g) => (
            <li key={g.mac} className="flex flex-col gap-0.5 px-5 py-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-sm font-medium">{g.name ?? g.mac}</span>
                <SignalReading dbm={g.signal} snr={g.snr} className="shrink-0" />
              </div>
              <GuestLine ip={g.ip} rest={[g.band, g.connected === undefined ? undefined : formatDuration(g.connected)]} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function WhatItGets({
  form,
  access,
  others,
}: {
  form: NetForm;
  access: Access;
  others: readonly NetForm[];
}): ReactElement {
  const limit = [
    form.downMbit === '' ? undefined : tr('{0} Mbit/s down', form.downMbit),
    form.upMbit === '' ? undefined : tr('{0} Mbit/s up', form.upMbit),
  ].filter((x) => x !== undefined);
  const zones = `${href('firewall')}/zones`;
  return (
    <Card>
      <CardHeading title={tr('What its devices get')} />
      <CardContent className="flex flex-col gap-4">
        <ul className="flex flex-col gap-2">
          <Can yes={access.internet}>
            {tr('The internet')}
            {!access.internet
              ? tr(': turned off on the Firewall page')
              : limit.length > 0
                ? tr(', at up to {0} between them', limit.join(' ' + tr('and') + ' '))
                : ''}
          </Can>
          <Can yes={access.lan}>
            {tr('Your devices')}
            {access.lan ? tr(': let through on the Firewall page') : ''}
          </Can>
          <Can yes={access.router}>
            {tr('This router’s settings and SSH')}
            {access.router ? tr(': let through on the Firewall page') : ''}
          </Can>
          {others.map((o) => (
            <Can key={o.id} yes={access.guests.includes(o.id)}>
              {trNodes(
                'Devices on {0}{1}',
                labelOf(o),
                access.guests.includes(o.id) ? tr(': let through on the Firewall page') : '',
              )}
            </Can>
          ))}
          <Can yes={!form.isolate}>{tr('Each other')}</Can>
        </ul>
        {access.fromLan && (
          <p className="text-xs text-muted-foreground">
            {trNodes(
              'Your devices may reach these, as set on the {0}.',
              <a href={zones} className="font-medium link underline-offset-4">
                {tr('Firewall page')}
              </a>,
            )}
          </p>
        )}
        <p className="border-t pt-3 text-xs text-muted-foreground">
          {tr('This guest network uses coordinated network, wireless, firewall, and DHCP settings. Manage its access on the')}{' '}
          <a href={zones} className="font-medium link underline-offset-4">
            {tr('Firewall page')}
          </a>{' '}
          {tr('it’s zone')} <span className="font-mono">{form.id}</span>.
        </p>
      </CardContent>
    </Card>
  );
}
