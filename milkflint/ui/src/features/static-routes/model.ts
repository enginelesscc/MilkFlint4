import { tr } from '@/lib/i18n';
import { ipToInt } from '@/lib/api/network';
import { bool, type Change, type Section, str } from '@/lib/api/uci';

export type RouteFamily = 'ipv4' | 'ipv6';

export const ROUTE_TYPES = [
  'unicast',
  'local',
  'broadcast',
  'multicast',
  'unreachable',
  'prohibit',
  'blackhole',
  'anycast',
] as const;

export interface StaticRoute {
  family: RouteFamily;
  section: string;
  interface: string;
  target: string;
  netmask: string;
  gateway: string;
  metric: string;
  mtu: string;
  table: string;
  type: string;
  source: string;
  onlink: boolean;
  disabled: boolean;
}

export type RouteDraft = Omit<StaticRoute, 'section'> & { section: string | undefined };

export function parseRoutes(sections: readonly Section[]): { routes: StaticRoute[]; interfaces: string[] } {
  const routes: StaticRoute[] = [];
  const interfaces: string[] = [];
  for (const s of sections) {
    if (s['.type'] === 'interface') {
      interfaces.push(s['.name']);
      continue;
    }
    if (s['.type'] !== 'route' && s['.type'] !== 'route6') continue;
    routes.push({
      family: s['.type'] === 'route6' ? 'ipv6' : 'ipv4',
      section: s['.name'],
      interface: str(s, 'interface') ?? 'lan',
      target: str(s, 'target') ?? '',
      netmask: str(s, 'netmask') ?? '',
      gateway: str(s, 'gateway') ?? '',
      metric: str(s, 'metric') ?? '',
      mtu: str(s, 'mtu') ?? '',
      table: str(s, 'table') ?? '',
      type: str(s, 'type') ?? 'unicast',
      source: str(s, 'source') ?? '',
      onlink: bool(s, 'onlink'),
      disabled: bool(s, 'disabled'),
    });
  }
  return { routes, interfaces };
}

export function newRouteDraft(family: RouteFamily, defaultInterface = 'lan'): RouteDraft {
  return {
    family,
    section: undefined,
    interface: defaultInterface,
    target: '',
    netmask: '',
    gateway: '',
    metric: '',
    mtu: '',
    table: '',
    type: 'unicast',
    source: '',
    onlink: false,
    disabled: false,
  };
}

function validIpv4CidrOrIp(v: string): boolean {
  const [ip, prefix, extra] = v.split('/');
  if (extra !== undefined) return false;
  if (ip === undefined || ipToInt(ip) === undefined) return false;
  if (prefix === undefined) return true;
  return /^\d{1,2}$/.test(prefix) && Number(prefix) >= 0 && Number(prefix) <= 32;
}

function validIpv6CidrOrIp(v: string): boolean {
  const [ip, prefix, extra] = v.split('/');
  if (extra !== undefined) return false;
  if (ip === undefined || ip === '' || !ip.includes(':') || !/^[0-9a-f:.]+$/i.test(ip)) return false;
  if (prefix === undefined) return true;
  return /^\d{1,3}$/.test(prefix) && Number(prefix) >= 0 && Number(prefix) <= 128;
}

export function validateRoute(d: RouteDraft): Partial<Record<keyof RouteDraft, string>> {
  const e: Partial<Record<keyof RouteDraft, string>> = {};
  if (d.interface.trim() === '') e.interface = tr('Choose an interface.');
  const target = d.target.trim();
  if (d.family === 'ipv4') {
    if (!validIpv4CidrOrIp(target)) e.target = tr('Enter an IPv4 network or host, e.g. 10.20.0.0/16 or 192.168.50.0.');
    if (d.netmask.trim() !== '' && target.includes('/')) {
      e.netmask = tr('Leave the netmask blank when the target already includes a prefix length.');
    } else if (d.netmask.trim() !== '' && ipToInt(d.netmask.trim()) === undefined) {
      e.netmask = tr('Enter a netmask like 255.255.255.0 or use CIDR in Target.');
    }
    if (d.gateway.trim() !== '' && ipToInt(d.gateway.trim()) === undefined) e.gateway = tr('Enter a valid IPv4 gateway.');
    if (d.source.trim() !== '' && !validIpv4CidrOrIp(d.source.trim())) e.source = tr('Enter a valid source IPv4 address.');
  } else {
    if (!validIpv6CidrOrIp(target)) e.target = tr('Enter an IPv6 prefix or address, e.g. fd00:10::/64.');
    if (d.gateway.trim() !== '' && !validIpv6CidrOrIp(d.gateway.trim())) e.gateway = tr('Enter a valid IPv6 gateway.');
    if (d.source.trim() !== '' && !validIpv6CidrOrIp(d.source.trim())) e.source = tr('Enter a valid source IPv6 address.');
  }
  if (d.metric.trim() !== '' && (!/^\d+$/.test(d.metric.trim()) || Number(d.metric.trim()) > 65535)) {
    e.metric = tr('Enter 0–65535.');
  }
  if (d.mtu.trim() !== '' && (!/^\d+$/.test(d.mtu.trim()) || Number(d.mtu.trim()) < 576 || Number(d.mtu.trim()) > 9000)) {
    e.mtu = tr('Enter 576–9000.');
  }
  if (d.table.trim() !== '' && !/^[A-Za-z0-9_]+$/.test(d.table.trim())) {
    e.table = tr('Use letters, digits, or underscores (or a numeric table ID).');
  }
  return e;
}

export function routeToChanges(d: RouteDraft): Change[] {
  const uciType = d.family === 'ipv6' ? 'route6' : 'route';
  const values: Record<string, string> = {
    interface: d.interface.trim(),
    target: d.target.trim(),
    disabled: d.disabled ? '1' : '0',
  };
  const unset: string[] = [];

  const optional: readonly (readonly [string, string])[] = [
    ['netmask', d.family === 'ipv4' ? d.netmask.trim() : ''],
    ['gateway', d.gateway.trim()],
    ['metric', d.metric.trim()],
    ['mtu', d.mtu.trim()],
    ['table', d.table.trim()],
    ['source', d.source.trim()],
  ];
  for (const [key, val] of optional) {
    if (val !== '') values[key] = val;
    else if (d.section !== undefined) unset.push(key);
  }

  if (d.type !== '' && d.type !== 'unicast') values['type'] = d.type;
  else if (d.section !== undefined) unset.push('type');

  if (d.onlink) values['onlink'] = '1';
  else if (d.section !== undefined) unset.push('onlink');

  if (d.section === undefined) {
    return [{ op: 'add', config: 'network', type: uciType, values }];
  }
  const changes: Change[] = [{ op: 'set', config: 'network', section: d.section, values }];
  if (unset.length > 0) changes.push({ op: 'unset', config: 'network', section: d.section, options: unset });
  return changes;
}

export function toggleRouteChanges(route: StaticRoute, enabled: boolean): Change[] {
  return [{ op: 'set', config: 'network', section: route.section, values: { disabled: enabled ? '0' : '1' } }];
}

export function deleteRouteChanges(sectionName: string): Change[] {
  return [{ op: 'delete', config: 'network', section: sectionName }];
}
