// Summarize the saved DNS settings and any other resolver running on the router.
import { locale, tr } from '@/lib/i18n';
import { keepLabel } from './cache-stages';
import { splitAddresses } from './device-dns';
import { backupPick, DEFAULT_CACHE_SIZE, type DnsForm, type Mode, mainPick } from './model';
import { type OutsideDns, outsideName } from './programs';
import { describe, shortName } from './upstreams';

export interface DnsAnswer {
  devices: { who: 'router' | 'own' | 'adguard' | 'outside'; value: string; text: string };
  /** outside: a DNS program set up outside MilkFlint, so whether it encrypts isn't known here. */
  upstream: { value: string; encrypted: boolean; outside?: true; text: string };
  protection: { value: string; text: string };
}

const capital = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

/**
 * `adguard`: AdGuard Home on the router filters the devices' lookups first.
 * `outside`: a DNS program set up outside MilkFlint that their lookups reach
 * (the router's status), in place of dnsmasq or behind it.
 */
export function dnsAnswer(f: DnsForm, routerIp: string, adguard: boolean, outside?: OutsideDns): DnsAnswer {
  const own = [...splitAddresses(f.devices.ipv4), ...splitAddresses(f.devices.ipv6)];
  const devices: DnsAnswer['devices'] = f.devices.own
    ? { who: 'own', value: tr('Your own server'), text: tr('At {0}. Guest networks keep using the router.', own.join(', ')) }
    : outside?.how === 'front'
      ? {
          who: 'outside',
          value: outsideName(outside),
          text: tr('This service answers DNS requests on port 53. It was set up outside MilkFlint.'),
        }
      : adguard
        ? {
            who: 'adguard',
            value: 'AdGuard Home',
            text: tr('AdGuard Home filters requests on the router and forwards the ones it allows.'),
          }
        : {
            who: 'router',
            value: tr('This router'),
            text: tr('The router at {0} also resolves local names such as name.{1}.', routerIp, f.domain),
          };

  const main = mainPick(f);
  const backup = backupPick(f);
  const upstream: DnsAnswer['upstream'] =
    outside?.how === 'forward'
      ? {
          value: outsideName(outside),
          encrypted: false,
          outside: true,
          text:
            tr('On the router, at {0}#{1}', outside.addr, String(outside.port)) +
            (outside.file === undefined || outside.file === null || outside.file === ''
              ? '.'
              : ' ' + tr('(from {0}).', outside.file)) +
            (f.mode === 'auto' ? '' : ' ' + tr('dnsmasq also sends some to the servers chosen below.')),
        }
      : f.mode === 'auto'
        ? {
            value: tr('Your provider'),
            encrypted: false,
            text: tr('Your provider can see the names you look up.'),
          }
        : {
            value: capital(backup === undefined ? shortName(main) : tr('{0} and {1}', shortName(main), shortName(backup))),
            encrypted: f.mode === 'encrypted',
            text: describe(f.mode, main, backup, f.pair),
          };

  const size = f.cacheSize === '' ? DEFAULT_CACHE_SIZE : f.cacheSize;
  const cache = !f.cacheOn
    ? tr('The router forwards each request to the DNS server.')
    : tr(
        'Keeps up to {0} answers{1}.',
        Number(size).toLocaleString(locale),
        f.quick ? tr(', and reuses expired ones for up to {0}', keepLabel(f.keepHours)) : '',
      );
  const redirect = f.devices.own
    ? undefined
    : f.intercept
      ? tr('The router redirects DNS requests on port 53.')
      : tr('Devices can use another DNS server.');
  const rebind = f.rebind ? tr('Rebinding protection on.') : tr('Rebinding protection off.');
  return {
    devices,
    upstream,
    protection: {
      value: f.cacheOn ? tr('Cache on') : tr('Cache off'),
      text: [cache, redirect, rebind].filter((x) => x !== undefined).join(' '),
    },
  };
}

// A service configured outside MilkFlint can answer directly on port 53
// or receive requests from dnsmasq. Only the latter changes the upstream summary.
export function outsideNote(o: OutsideDns, mode: Mode): { title: string; text: string; status?: string } {
  const name = outsideName(o);
  if (o.how === 'front')
    return {
      title: tr('{0} answers your devices’ lookups', name),
      text: tr(
        '{0} answers DNS requests on port 53. Choose your DNS servers in {0}. The settings here apply only to requests that {0} forwards to dnsmasq.',
        name,
      ),
    };
  return {
    title: tr('{0} handles DNS on this router', name),
    status: tr('Lookups go to {0}, set up outside MilkFlint{1}', name, mode === 'auto' ? '.' : tr(', and to the servers below.')),
    text:
      tr('A service set up outside MilkFlint receives DNS requests from dnsmasq.') +
      ' ' +
      (mode === 'auto'
        ? tr('If you select DNS servers here, dnsmasq will use both those servers and the existing service.') + ' '
        : tr('The router uses both this service and the servers selected here.') + ' ') +
      tr('To use only the servers selected here, remove {0} from the dnsmasq configuration.', name),
  };
}

// Show non-default settings and warnings even when the section is collapsed.
export function moreSummary(f: DnsForm, flags: { uncovered: boolean; invalid: boolean }): string | undefined {
  const names = f.records.length;
  const odd = [
    flags.invalid ? tr('needs a fix') : undefined,
    flags.uncovered ? tr('some networks still use their own DNS') : undefined,
    f.intercept && !f.devices.own ? tr('DNS redirection on') : undefined,
    f.rebind ? undefined : tr('rebinding protection off'),
    f.domain === 'lan' ? undefined : tr('domain {0}', f.domain),
    names === 0 ? undefined : tr(names === 1 ? '{0} custom name' : '{0} custom names', names),
  ].filter((x) => x !== undefined);
  return odd.length === 0 ? undefined : odd.join(' · ');
}
