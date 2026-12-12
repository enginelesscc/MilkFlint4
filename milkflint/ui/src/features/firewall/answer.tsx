// The Firewall page's opening answer, in plain words from the live config:
// whether the internet can start connections to the router and to your
// devices, and whose rules there are.
import { locale, tr, trNodes } from '@/lib/i18n';
import { ChevronRightIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { href } from '@/lib/router';
import type { FirewallData } from './api';
import { zoneTitle } from './model';
import { firewallSummary, namesText, plural, type Reach } from './summary';

function Cell({
  title,
  status,
  children,
  link,
}: {
  title: string;
  status: ReactNode;
  children: ReactNode;
  link?: { href: string; label: string };
}): ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-2 p-5">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      <div className="flex min-h-6 items-center">{status}</div>
      <p className="text-sm text-foreground">{children}</p>
      {link !== undefined && (
        <a
          href={link.href}
          className="mt-auto inline-flex w-fit items-center gap-0.5 text-sm font-medium link underline-offset-4"
        >
          {link.label}
          <ChevronRightIcon className="size-4" />
        </a>
      )}
    </div>
  );
}

const reachBadge: Record<Reach, ReactElement> = {
  get closed() {
    return <Badge variant="success">{tr('Closed')}</Badge>;
  },
  get some() {
    return <Badge variant="info">{tr('Partly open')}</Badge>;
  },
  get open() {
    return <Badge variant="destructive">{tr('Open')}</Badge>;
  },
};

const openwrtTail = (n: number): string =>
  n === 0 ? '.' : tr(', apart from {0} from OpenWrt.', plural(n, tr('standard rule'), tr('standard rules')));

export function FirewallAnswer({ data, upnp }: { data: FirewallData; upnp: number }): ReactElement {
  const s = firewallSummary(data.cfg, data.upnp === true ? upnp : 0);
  const zones = `${href('firewall')}/zones`;
  const { router, devices, rules } = s;

  const routerText =
    router.reach === 'open'
      ? tr('The internet zone accepts every connection to the router (its input policy), its login included.')
      : router.reach === 'some'
        ? tr(
            'Open through {0}{1}',
            new Intl.ListFormat(locale).format(
              [
                router.opened.length > 0 ? namesText(router.opened) : undefined,
                router.forwards > 0 ? plural(router.forwards, tr('port forward'), tr('port forwards')) : undefined,
              ].filter((x) => x !== undefined),
            ),
            openwrtTail(router.openwrt),
          )
        : tr('Nothing on the internet can start a connection to it{0}', openwrtTail(router.openwrt));

  const opened = [
    devices.forwards > 0 ? plural(devices.forwards, tr('port forward'), tr('port forwards')) : undefined,
    devices.upnp > 0 ? tr('{0} opened by devices (UPnP)', plural(devices.upnp, tr('port'), tr('ports'))) : undefined,
    devices.opened.length > 0
      ? `${plural(devices.opened.length, tr('rule'), tr('rules'))} (${namesText(devices.opened)})`
      : undefined,
  ].filter((x) => x !== undefined);
  const devicesText =
    devices.reach === 'open'
      ? tr(
          'Any connection from the internet may go on to {0}.',
          new Intl.ListFormat(locale).format(devices.zones.map((z) => zoneTitle(z, data.cfg))),
        )
      : devices.reach === 'some'
        ? tr(
            'Open through {0}{1}.',
            new Intl.ListFormat(locale).format(opened),
            devices.dmz ? tr(', one of them every port (DMZ)') : '',
          )
        : tr('Only replies to what they started get in{0}', openwrtTail(devices.openwrt));

  const extra = [
    rules.page > 0 ? tr('{0} made by other MilkFlint pages', String(rules.page)) : undefined,
    rules.off > 0 ? tr('{0} turned off', String(rules.off)) : undefined,
    rules.blocks > 0 ? tr('{0} blocked from the internet', plural(rules.blocks, tr('device'), tr('devices'))) : undefined,
  ].filter((x) => x !== undefined);

  return (
    <Card className="gap-0 py-0">
      <div className="grid divide-y md:grid-cols-3 md:divide-x md:divide-y-0">
        <Cell
          title={tr('The router, from the internet')}
          status={reachBadge[router.reach]}
          {...(router.reach === 'open' ? { link: { href: zones, label: tr('Zones') } } : {})}
        >
          {routerText}
        </Cell>
        <Cell
          title={tr('Your devices, from the internet')}
          status={
            devices.dmz && devices.reach !== 'open' ? (
              <Badge variant="warning">{tr('Every port to one device')}</Badge>
            ) : (
              reachBadge[devices.reach]
            )
          }
          {...(devices.reach === 'open' ? { link: { href: zones, label: tr('Zones') } } : {})}
        >
          {devicesText}
        </Cell>
        <Cell
          title={tr('Rules')}
          status={
            <span className="text-sm font-medium tabular">
              {trNodes(
                '{0} · {1} from OpenWrt',
                rules.own === 0 ? tr('None of yours') : tr('{0} of yours', String(rules.own)),
                String(rules.openwrt),
              )}
            </span>
          }
        >
          {extra.length > 0
            ? `${extra.join(' · ')}.`
            : rules.own === 0
              ? tr('Add one below, or block a device from the internet.')
              : tr('Each chain checks its rules in order; the first that matches decides.')}
        </Cell>
      </div>
    </Card>
  );
}
