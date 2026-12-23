// fw4 requires one redirect per source zone. The DNS page controls the
// LAN rule. Guest Wi-Fi and WireGuard add matching rules for their zones.
import { tr } from '@/lib/i18n';
import { bool, type Change, list, type Section, str } from '@/lib/api/uci';
import { SERVER } from '../remote-access/sections';
import { GUEST_IDS, type GuestId } from '../wifi-guest/guest';

// Keep the original LAN section name across upgrades.
export const INTERCEPT = 'milkflint_dns_intercept';

export type InterceptZone = 'lan' | GuestId | typeof SERVER;

export function interceptSection(zone: InterceptZone): string {
  return zone === 'lan' ? INTERCEPT : `${INTERCEPT}_${zone}`;
}

const zones: readonly InterceptZone[] = ['lan', ...GUEST_IDS, SERVER];
export const INTERCEPT_SECTIONS: readonly string[] = zones.map(interceptSection);

export function activeDnsZones(firewall: readonly Section[]): InterceptZone[] {
  return zones.filter((zone) =>
    firewall.some((s) => s['.type'] === 'zone' && str(s, 'name') === zone && bool(s, 'enabled', true)),
  );
}

export function isDnsRedirect(s: Section, zone: InterceptZone): boolean {
  const protocols = list(s, 'proto');
  return (
    s['.type'] === 'redirect' &&
    str(s, 'src') === zone &&
    str(s, 'src_dport') === '53' &&
    str(s, 'target') === 'DNAT' &&
    protocols.includes('tcp') &&
    protocols.includes('udp') &&
    ['dest_ip', 'src_ip', 'src_mac', 'src_port', 'src_dip'].every((key) => s[key] === undefined) &&
    (s['dest_port'] ?? '53') === '53'
  );
}

export interface InterceptRule {
  section: string;
  enabled: boolean;
  conflict?: string;
}

// A rule edited outside MilkFlint can still have the original name.
export function interceptRule(firewall: readonly Section[], zone: InterceptZone): InterceptRule | undefined {
  const section = interceptSection(zone);
  const rule = firewall.find((s) => s['.name'] === section);
  if (rule === undefined) return undefined;
  if (!isDnsRedirect(rule, zone)) {
    return {
      section,
      enabled: false,
      conflict: tr(
        'Check firewall rule {0}. It does not redirect all DNS requests on port 53 from {1} to the router.',
        section,
        zone,
      ),
    };
  }
  return { section, enabled: bool(rule, 'enabled', true) };
}

export function readIntercepts(firewall: readonly Section[]): InterceptRule[] {
  return zones.flatMap((zone) => interceptRule(firewall, zone) ?? []);
}

export function canManageIntercepts(active: readonly InterceptZone[], rules: readonly InterceptRule[]): boolean {
  return active.includes('lan') && !rules.some((s) => s.section === INTERCEPT && s.conflict !== undefined);
}

export function interceptOn(firewall: readonly Section[]): boolean {
  return interceptRule(firewall, 'lan')?.enabled === true;
}

export function addIntercept(zone: InterceptZone): Change {
  // Intercept DNS (MilkFlint), Intercept DNS Guest2 (MilkFlint), Intercept DNS Remote access (MilkFlint)…
  const which =
    zone === 'lan' ? '' : zone === SERVER ? ' ' + tr('WireGuard server') : ` ${zone.charAt(0).toUpperCase()}${zone.slice(1)}`;
  return {
    op: 'add',
    config: 'firewall',
    type: 'redirect',
    name: interceptSection(zone),
    values: {
      name: `Intercept DNS${which} (MilkFlint)`,
      src: zone,
      src_dport: '53',
      proto: 'tcp udp',
      target: 'DNAT',
      family: 'any',
    },
  };
}
