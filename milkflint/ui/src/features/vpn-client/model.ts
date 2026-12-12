// The VPN client as the page edits it, and the sections that make it. The
// tunnel is OpenWrt's own WireGuard interface (wg_out) with one peer, the
// provider's server, whose routes go in a table of their own (2100), so
// nothing uses it by itself. fw4 MARK rules mark the chosen devices'
// traffic as it arrives, and netifd's routing rules send marked traffic:
// first to the main table's own routes but not its default (the home and
// guest networks, remote access, stay reachable), then into the tunnel's
// table, and with the kill switch to nowhere, when the tunnel has no route.
// The router's own traffic isn't marked, so it goes out as before. The
// zone masquerades, as the internet's does. Everything is read back from
// those sections, so a change made in LuCI shows here.
import { tr } from '@/lib/i18n';
import { type HostHint, hintName, intToIp, ipToInt, type Lease } from '@/lib/api/network';
import { type Owned, reconcile, type Wanted } from '@/lib/api/owned';
import { list, type Section } from '@/lib/api/uci';
import { isKey, joinEndpoint, type WgConf } from '@/lib/api/wireguard';
import { isMac } from '../firewall/model';
import type { GuestId } from '../wifi-guest/guest';
import { overlaps } from '../wifi-guest/model';
import { BYPASS_DOMAIN_LIMIT, isBypassDomain, normalizeBypassDomain, parseBypassDomains } from './bypass';
import { HOSTNAME } from './hostnames';
import {
  CLIENT,
  CLIENT_BYPASS4,
  CLIENT_BYPASS6,
  CLIENT_BYPASS_DHCP,
  CLIENT_BYPASS_RULE4,
  CLIENT_BYPASS_RULE6,
  CLIENT_FIREWALL,
  CLIENT_MARK,
  CLIENT_META,
  CLIENT_PEER_TYPE,
  CLIENT_QUEUE,
  CLIENT_RULES,
  CLIENT_RULES6,
  CLIENT_SKIP,
  CLIENT_TABLE,
  forwardSection,
  leakSection,
  markSection,
  type SourceZone,
} from './sections';

export const DEFAULT_PORT = '51820';
export const DEFAULT_KEEPALIVE = '25';
/** The tunnel's rates start this far under the internet port's: its own headers (60–80 bytes a packet) have to fit. */
export const TUNNEL_SHARE = 0.92;

/** Which home-network devices use it; guest networks are all or nothing. */
export type Who = 'all' | 'only' | 'except' | 'none';

export interface ClientForm {
  enabled: boolean;
  privateKey: string;
  /** its addresses in the provider's network, e.g. 10.64.12.7/32 and an IPv6 one */
  addresses: string[];
  mtu: string;
  /** the provider's server */
  publicKey: string;
  presharedKey: string;
  endpointHost: string;
  endpointPort: string;
  keepalive: string;
  who: Who;
  /** the devices "only" or "except" means, by MAC (lower case) */
  macs: string[];
  guests: GuestId[];
  killSwitch: boolean;
  /** whether the tunnel's devices use the VPN provider's DNS instead of the router's */
  useVpnDns: boolean;
  /** the provider's DNS servers, from [Interface] DNS (e.g. 10.64.0.1) */
  dns: string[];
  /** a Smart Queue inside the tunnel */
  shaper: boolean;
  downMbit: string;
  upMbit: string;
  /**
   * Domains whose resolved addresses skip the tunnel for VPN-routed devices
   * (dnsmasq nft sets + MARK clear). Empty: no bypass.
   */
  bypassDomains: string[];
}

export interface Device {
  mac: string;
  name: string | undefined;
  ip: string | undefined;
}

/**
 * The home network's devices to pick from, by DHCP lease and the router's
 * host hints: those with an address on the home network that isn't the
 * router's own (the hints also hold the router's bridges and internet port,
 * the internet provider's gateway and Smart Queue's ifb interfaces).
 * `own` is every IPv4 address the router has.
 */
export function homeDevices(
  leases: readonly Lease[],
  hints: Readonly<Record<string, HostHint>>,
  lan: { ip: number; prefix: number } | undefined,
  own: readonly number[],
): Device[] {
  const atHome = (ip: string | undefined): boolean => {
    const n = ipToInt(ip ?? '');
    return n !== undefined && !own.includes(n) && (lan === undefined || overlaps(n, 32, lan.ip, lan.prefix));
  };
  const hintOf = new Map(Object.entries(hints).map(([mac, h]) => [mac.toLowerCase(), h]));
  const byMac = new Map<string, Device>();
  for (const l of leases) {
    const mac = l.macaddr.toLowerCase();
    if (atHome(l.ipaddr)) byMac.set(mac, { mac, name: l.hostname ?? hintName(hintOf.get(mac)), ip: l.ipaddr });
  }
  for (const [mac, h] of hintOf) {
    const ip = h.ipaddrs?.find(atHome);
    if (!byMac.has(mac) && ip !== undefined) byMac.set(mac, { mac, name: hintName(h), ip });
  }
  return [...byMac.values()].sort((a, b) => (a.name ?? a.ip ?? a.mac).localeCompare(b.name ?? b.ip ?? b.mac));
}

/** A device in the picker: its name, with its address when another has the same name. */
export function pickerLabel(d: Device, all: readonly Device[]): string {
  if (d.name === undefined) return d.ip ?? d.mac;
  return all.some((x) => x !== d && x.name === d.name) ? `${d.name} (${d.ip ?? d.mac})` : d.name;
}

export interface ClientData {
  installed: boolean;
  /** network.wg_out exists */
  exists: boolean;
  form: ClientForm;
  /** the peer's section: wg_out_server, or one LuCI made */
  peerSection: string;
  present: {
    network: Section[];
    firewall: Section[];
    sqm: Section[] | undefined;
    milkflint: Section[];
    /** banIP's interface selections, so deleting this tunnel doesn't leave a dead WAN reference. */
    banip?: Section[];
  };
  wanZone: string;
  lanZone: string;
  guestZones: { id: GuestId; label: string }[];
  devices: Device[];
  /** SQM is installed */
  sqm: boolean;
  /** the internet port's queue, Mbit/s: what the tunnel's rates start from */
  wanRates: { down: number; up: number } | undefined;
  lan: { ip: number; prefix: number } | undefined;
  taken: { ip: number; prefix: number; name: string }[];
  /**
   * AdGuard Home on the router (its page): 'tunnel' sends these devices'
   * lookups through the tunnel, to the DNS page's servers; 'automatic' can't
   * (the DNS page uses the internet provider's servers, which don't answer
   * through a VPN); undefined: it's off, or not in this firmware.
   */
  adguard?: 'tunnel' | 'automatic' | undefined;
  /** dhcp config sections (for the bypass ipset this page owns). */
  presentDhcp: Section[];
}

export type Errors = Partial<Record<string, string>>;

/** A blank tunnel: everything on, as it's meant to be used. */
export function blankForm(d: Pick<ClientData, 'wanRates' | 'sqm'>): ClientForm {
  return {
    enabled: false,
    privateKey: '',
    addresses: [],
    mtu: '',
    publicKey: '',
    presharedKey: '',
    endpointHost: '',
    endpointPort: DEFAULT_PORT,
    keepalive: DEFAULT_KEEPALIVE,
    who: 'all',
    macs: [],
    guests: [],
    killSwitch: true,
    useVpnDns: true,
    dns: [],
    shaper: d.sqm && d.wanRates !== undefined,
    downMbit: d.wanRates === undefined ? '' : String(Math.floor(d.wanRates.down * TUNNEL_SHARE)),
    upMbit: d.wanRates === undefined ? '' : String(Math.floor(d.wanRates.up * TUNNEL_SHARE)),
    bypassDomains: [],
  };
}

const isIpv6Address = (s: string): boolean => /^[0-9a-f:]+$/i.test(s) && s.includes(':') && s.split('::').length <= 2;

export function isDnsAddress(s: string): boolean {
  return ipToInt(s) !== undefined || isIpv6Address(s);
}

/** The VPN's DNS servers as typed (keeps a trailing comma while typing), without blanks. */
export function dnsOf(f: ClientForm): string[] {
  return f.dns.map((a) => a.trim()).filter((a) => a !== '');
}

/** The VPN DNS servers that can actually be reached through the tunnel (IPv6 only when the tunnel has IPv6). */
export function activeDnsOf(f: ClientForm): string[] {
  return dnsOf(f).filter((a) => !a.includes(':') || hasIpv6(f));
}

/** A provider's .conf into the form: its keys, addresses, DNS and server. */
export function fromConf(f: ClientForm, c: WgConf): ClientForm {
  const dns = c.dns.filter(isDnsAddress);
  return {
    ...f,
    privateKey: c.privateKey,
    addresses: c.addresses,
    mtu: c.mtu,
    publicKey: c.peer.publicKey,
    presharedKey: c.peer.presharedKey,
    endpointHost: c.peer.endpointHost,
    endpointPort: c.peer.endpointPort === '' ? DEFAULT_PORT : c.peer.endpointPort,
    keepalive: c.peer.keepalive === '' ? DEFAULT_KEEPALIVE : c.peer.keepalive,
    dns,
    useVpnDns: f.useVpnDns || (dnsOf(f).length === 0 && dns.length > 0),
  };
}

/** Its addresses as typed (the field keeps a trailing comma while typing), without the blanks. */
export function addressesOf(f: ClientForm): string[] {
  return f.addresses.map((a) => a.trim()).filter((a) => a !== '');
}

/** The tunnel has an IPv6 address: IPv6 goes through it too. */
export function hasIpv6(f: ClientForm): boolean {
  return addressesOf(f).some((a) => a.includes(':'));
}

function v4Of(address: string): { ip: number; prefix: number } | undefined {
  const [ip = '', bits = '32'] = address.split('/');
  const n = ipToInt(ip);
  return n === undefined || !/^\d+$/.test(bits) ? undefined : { ip: n, prefix: Number(bits) };
}

function portOk(v: string, lo: number): boolean {
  return /^\d+$/.test(v) && Number(v) >= lo && Number(v) <= 65535;
}

export function validate(f: ClientForm, d: ClientData): Errors {
  const e: Errors = {};
  // a tunnel that was never filled in can stay empty while it's off
  const blank = f.privateKey === '' && f.publicKey === '' && f.endpointHost === '' && addressesOf(f).length === 0;
  if (f.enabled || !blank) {
    if (!isKey(f.privateKey)) e['private'] = tr('The private key from the provider’s config ([Interface] PrivateKey).');
    if (!isKey(f.publicKey)) e['public'] = tr('The server’s public key ([Peer] PublicKey).');
    if (f.presharedKey !== '' && !isKey(f.presharedKey)) e['psk'] = tr('A WireGuard key, or empty.');
    const host = f.endpointHost.trim();
    if (host === '') e['host'] = tr('The server’s address ([Peer] Endpoint).');
    else if (ipToInt(host) === undefined && !host.includes(':') && !HOSTNAME.test(host))
      e['host'] = tr('A hostname or an address.');
    if (!portOk(f.endpointPort, 1)) e['port'] = tr('A port from 1 to 65535.');
    const v4 = addressesOf(f)
      .map(v4Of)
      .filter((a) => a !== undefined);
    if (v4.length === 0) e['addresses'] = tr('At least one IPv4 address ([Interface] Address), like 10.64.12.7/32.');
    else {
      const clash = v4.find(
        (a) =>
          (d.lan !== undefined && overlaps(a.ip, a.prefix, d.lan.ip, d.lan.prefix)) ||
          d.taken.some((t) => overlaps(a.ip, a.prefix, t.ip, t.prefix)),
      );
      if (clash !== undefined) e['addresses'] = tr('{0} is inside one of this router’s own networks.', intToIp(clash.ip));
    }
    if (f.mtu !== '' && (!/^\d+$/.test(f.mtu) || Number(f.mtu) < 1280 || Number(f.mtu) > 1500))
      e['mtu'] = tr('From 1280 to 1500, or empty for 1420.');
    if (f.keepalive !== '' && !portOk(f.keepalive, 0)) e['keepalive'] = tr('Seconds, or empty.');
  }
  const dns = dnsOf(f);
  if (dns.some((a) => !isDnsAddress(a))) {
    e['dns'] = tr('One or more IP addresses, separated by commas (like 10.64.0.1).');
  } else if (f.useVpnDns && (f.enabled || !blank)) {
    if (dns.length === 0) e['dns'] = tr('Enter the VPN’s DNS server ([Interface] DNS), or turn off “Use VPN’s DNS”.');
    else if (!hasIpv6(f) && !dns.some((a) => ipToInt(a) !== undefined))
      e['dns'] = tr('Add an IPv4 DNS server: this tunnel has no IPv6 address.');
  }
  if ((f.who === 'only' || f.who === 'except') && f.macs.length === 0) e['macs'] = tr('Add at least one device.');
  if (f.macs.some((m) => !isMac(m))) e['macs'] = tr('One of these isn’t a MAC address.');
  if (f.who === 'none' && f.guests.length === 0)
    e['who'] = tr('Pick who uses it: home-network devices, a guest network, or both.');
  if (f.shaper) {
    const rate = (v: string): boolean => /^\d+(\.\d+)?$/.test(v) && Number(v) > 0;
    if (!rate(f.downMbit) || !rate(f.upMbit)) e['shaper'] = tr('Both rates, in Mbit/s.');
  }
  const bypass = parseBypassDomains(f.bypassDomains);
  if (bypass.invalid.length > 0) e['bypass'] = tr('Not a domain: {0}.', bypass.invalid[0] ?? '');
  else if (bypass.domains.length > BYPASS_DOMAIN_LIMIT) e['bypass'] = tr('At most {0} domains.', String(BYPASS_DOMAIN_LIMIT));
  return e;
}

/** Domains that skip the tunnel, normalized and unique. */
export function bypassOf(f: ClientForm): string[] {
  return parseBypassDomains(f.bypassDomains).domains;
}

// ---- the sections ----

function owned(d: ClientData): Owned[] {
  return [
    { config: 'network', name: CLIENT },
    ...d.present.network.filter((s) => s['.type'] === CLIENT_PEER_TYPE).map((s) => ({ config: 'network', name: s['.name'] })),
    ...[...CLIENT_RULES, ...CLIENT_RULES6].map((name) => ({ config: 'network', name })),
    ...CLIENT_FIREWALL.map((name) => ({ config: 'firewall', name })),
    { config: 'dhcp', name: CLIENT_BYPASS_DHCP },
    ...(d.present.sqm === undefined ? [] : [{ config: 'sqm', name: CLIENT_QUEUE }]),
    { config: 'milkflint', name: CLIENT_META },
  ];
}

/** The zones whose devices use it, home network first. */
export function sources(f: ClientForm): SourceZone[] {
  return [...(f.who === 'none' ? [] : (['lan'] as const)), ...f.guests];
}

/** Every section the settings need, as they need it. */
export function wanted(f: ClientForm, d: ClientData): Wanted[] {
  const on = f.enabled;
  // fw4's default is on: unset rather than '1', as LuCI does
  const enabled = on ? undefined : '0';
  const disabled = on ? undefined : '1';
  const v6 = hasIpv6(f);
  const zoneOf = (z: SourceZone): string => (z === 'lan' ? d.lanZone : z);
  const label = (z: SourceZone): string =>
    z === 'lan' ? tr('Home') : (d.guestZones.find((g) => g.id === z)?.label ?? z).replace(/[^A-Za-z0-9]+/g, '-');
  const rule = (name: string, type: 'rule' | 'rule6', values: Record<string, string>): Wanted => ({
    config: 'network',
    type,
    name,
    values: { mark: CLIENT_MARK, ...values, disabled },
  });
  const w: Wanted[] = [
    {
      config: 'network',
      type: 'interface',
      name: CLIENT,
      values: {
        proto: 'wireguard',
        private_key: f.privateKey,
        addresses: addressesOf(f),
        mtu: f.mtu === '' ? undefined : f.mtu,
        ip4table: CLIENT_TABLE,
        ip6table: CLIENT_TABLE,
        disabled,
      },
    },
    {
      config: 'network',
      type: CLIENT_PEER_TYPE,
      name: d.peerSection,
      values: {
        description: f.endpointHost.trim(),
        public_key: f.publicKey,
        preshared_key: f.presharedKey === '' ? undefined : f.presharedKey,
        endpoint_host: f.endpointHost.trim(),
        endpoint_port: f.endpointPort,
        allowed_ips: ['0.0.0.0/0', '::/0'],
        route_allowed_ips: '1',
        persistent_keepalive: f.keepalive === '' ? undefined : f.keepalive,
      },
    },
    // past the main table's own routes, but not its default route
    rule(`${CLIENT}_main`, 'rule', { lookup: 'main', suppress_prefixlength: '0', priority: '1000' }),
    rule(`${CLIENT}_via`, 'rule', { lookup: CLIENT_TABLE, priority: '1001' }),
  ];
  if (f.killSwitch) w.push(rule(`${CLIENT}_kill`, 'rule', { action: 'unreachable', priority: '1002' }));
  if (v6) {
    w.push(rule(`${CLIENT}_main6`, 'rule6', { lookup: 'main', suppress_prefixlength: '0', priority: '1000' }));
    w.push(rule(`${CLIENT}_via6`, 'rule6', { lookup: CLIENT_TABLE, priority: '1001' }));
    if (f.killSwitch) w.push(rule(`${CLIENT}_kill6`, 'rule6', { action: 'unreachable', priority: '1002' }));
  } else {
    // a VPN without IPv6: those devices' IPv6 has nowhere to go, rather than going out unprotected
    w.push(rule(`${CLIENT}_main6`, 'rule6', { lookup: 'main', suppress_prefixlength: '0', priority: '1000' }));
    w.push(rule(`${CLIENT}_kill6`, 'rule6', { action: 'unreachable', priority: '1002' }));
  }

  w.push({
    config: 'firewall',
    type: 'zone',
    name: CLIENT,
    values: {
      name: CLIENT,
      network: [CLIENT],
      input: 'REJECT',
      output: 'ACCEPT',
      forward: 'REJECT',
      masq: '1',
      masq6: v6 ? '1' : undefined,
      mtu_fix: '1',
      enabled,
    },
  });
  for (const z of sources(f)) {
    const src = zoneOf(z);
    w.push({ config: 'firewall', type: 'forwarding', name: forwardSection(z), values: { src, dest: CLIENT, enabled } });
    w.push({
      config: 'firewall',
      type: 'rule',
      name: markSection(z),
      values: {
        name: `Mark-VPN-${label(z)}`,
        src,
        dest: '*',
        proto: 'all',
        family: 'any',
        src_mac: z === 'lan' && f.who === 'only' ? f.macs : undefined,
        target: 'MARK',
        set_xmark: CLIENT_MARK,
        enabled,
      },
    });
    if (z === 'lan' && f.who === 'except') {
      // after the mark: the listed devices get theirs taken off again
      w.push({
        config: 'firewall',
        type: 'rule',
        name: CLIENT_SKIP,
        values: {
          name: 'Skip-VPN-Home',
          src,
          dest: '*',
          proto: 'all',
          family: 'any',
          src_mac: f.macs,
          target: 'MARK',
          set_xmark: `0x0/${CLIENT_MARK.split('/')[1] ?? ''}`,
          enabled,
        },
      });
    }
    if (f.killSwitch) {
      w.push({
        config: 'firewall',
        type: 'rule',
        name: leakSection(z),
        values: {
          name: `Block-VPN-Leak-${label(z)}`,
          src,
          dest: d.wanZone,
          proto: 'all',
          family: 'any',
          mark: CLIENT_MARK,
          target: 'DROP',
          enabled,
        },
      });
    }
  }

  if (f.shaper && d.present.sqm !== undefined) {
    const kbit = (v: string): string => String(Math.round(Number(v) * 1000));
    w.push({
      config: 'sqm',
      type: 'queue',
      name: CLIENT_QUEUE,
      values: {
        enabled: on ? '1' : '0',
        interface: CLIENT,
        // on the tunnel, what arrives is the download
        download: kbit(f.downMbit),
        upload: kbit(f.upMbit),
        qdisc: 'cake',
        script: 'piece_of_cake.qos',
        linklayer: 'none',
        qdisc_advanced: '1',
        qdisc_really_really_advanced: '1',
        // fair per device: by the address behind the masquerade (nat), each way
        iqdisc_opts: 'dual-dsthost nat',
        eqdisc_opts: 'dual-srchost nat',
      },
    });
  }
  const dns = dnsOf(f);
  const bypass = bypassOf(f);
  if (f.useVpnDns || dns.length > 0 || bypass.length > 0) {
    w.push({
      config: 'milkflint',
      type: 'vpn_client',
      name: CLIENT_META,
      values: {
        use_vpn_dns: f.useVpnDns ? '1' : '0',
        dns,
        bypass_domain: bypass.length > 0 ? bypass : undefined,
      },
    });
  }

  // sites that go direct: fw4 sets + dnsmasq fill + clear the tunnel mark
  if (bypass.length > 0) {
    const mask = CLIENT_MARK.split('/')[1] ?? '0xf0000000';
    w.push({
      config: 'firewall',
      type: 'ipset',
      name: CLIENT_BYPASS4,
      values: {
        name: CLIENT_BYPASS4,
        family: 'ipv4',
        match: 'dest_ip',
        timeout: '3600',
        enabled,
      },
    });
    w.push({
      config: 'firewall',
      type: 'ipset',
      name: CLIENT_BYPASS6,
      values: {
        name: CLIENT_BYPASS6,
        family: 'ipv6',
        match: 'dest_ip',
        timeout: '3600',
        enabled,
      },
    });
    w.push({
      config: 'firewall',
      type: 'rule',
      name: CLIENT_BYPASS_RULE4,
      values: {
        name: 'Skip-VPN-Sites-v4',
        src: '*',
        dest: '*',
        proto: 'all',
        family: 'ipv4',
        ipset: tr('{0} dest', CLIENT_BYPASS4),
        mark: CLIENT_MARK,
        target: 'MARK',
        set_xmark: `0x0/${mask}`,
        enabled,
      },
    });
    w.push({
      config: 'firewall',
      type: 'rule',
      name: CLIENT_BYPASS_RULE6,
      values: {
        name: 'Skip-VPN-Sites-v6',
        src: '*',
        dest: '*',
        proto: 'all',
        family: 'ipv6',
        ipset: tr('{0} dest', CLIENT_BYPASS6),
        mark: CLIENT_MARK,
        target: 'MARK',
        set_xmark: `0x0/${mask}`,
        enabled,
      },
    });
    w.push({
      config: 'dhcp',
      type: 'ipset',
      name: CLIENT_BYPASS_DHCP,
      values: {
        name: [CLIENT_BYPASS4, CLIENT_BYPASS6],
        domain: bypass,
      },
    });
  }
  return w;
}

export function toChanges(f: ClientForm, d: ClientData): ReturnType<typeof reconcile> {
  return reconcile(wanted(f, d), owned(d), { ...d.present, dhcp: d.presentDhcp });
}

/** Everything the VPN client is made of, for Remove. */
export function removal(d: ClientData): ReturnType<typeof reconcile> {
  const changes = reconcile([], owned(d), { ...d.present, dhcp: d.presentDhcp });
  const global = d.present.banip?.find((s) => s['.name'] === 'global');
  if (global === undefined) return changes;

  // banIP treats these as required live interfaces. Its next start fails if
  // wg_out was selected while the tunnel existed and the VPN is then removed.
  for (const option of ['ban_ifv4', 'ban_ifv6']) {
    const before = list(global, option);
    const after = before.filter((name) => name !== CLIENT);
    if (after.length === before.length) continue;
    changes.push(
      after.length > 0
        ? { op: 'set', config: 'banip', section: 'global', values: { [option]: after } }
        : { op: 'unset', config: 'banip', section: 'global', options: [option] },
    );
  }
  return changes;
}

/** What saving now would change although the settings didn't: someone edited its sections elsewhere. */
export function drift(d: ClientData): ReturnType<typeof reconcile> {
  return d.exists ? toChanges(d.form, d) : [];
}

export { isBypassDomain, normalizeBypassDomain, parseBypassDomains };

// ---- in words ----

export interface Line {
  ok: boolean;
  text: string;
}

function whoText(f: ClientForm, d: ClientData): string {
  const n = f.macs.length;
  const devices = tr(n === 1 ? '{0} device' : '{0} devices', String(n));
  const home = {
    all: tr('every device on your home network'),
    only: tr('{0} on your home network', devices),
    except: tr('every home-network device but {0}', devices),
    none: '',
  }[f.who];
  const guests = f.guests.map((g) => tr('everything on {0}', d.guestZones.find((z) => z.id === g)?.label ?? g));
  const parts = [home, ...guests].filter((x) => x !== '');
  return parts.length <= 1 ? (parts[0] ?? tr('nothing')) : tr('{0} and {1}', parts.slice(0, -1).join(', '), parts.at(-1) ?? '');
}

/** Who uses it, in a few words for the page's answer: "Every home device", "Only 2 devices and Guest Wi-Fi". */
export function whoSummary(f: ClientForm, d: Pick<ClientData, 'guestZones'>): string {
  const n = f.macs.length;
  const devices = tr(n === 1 ? '{0} device' : '{0} devices', String(n));
  const home = {
    all: tr('Every home device'),
    only: tr('Only {0}', devices),
    except: tr('Every home device but {0}', devices),
    none: '',
  }[f.who];
  const guests = f.guests.map((g) => d.guestZones.find((z) => z.id === g)?.label ?? g);
  const parts = [home, ...guests].filter((x) => x !== '');
  if (parts.length === 0) return tr('No one');
  const text = parts.length === 1 ? (parts[0] ?? '') : tr('{0} and {1}', parts.slice(0, -1).join(', '), parts.at(-1) ?? '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function serverText(f: ClientForm): string {
  return f.endpointHost.trim() === '' ? tr('the VPN server') : joinEndpoint(f.endpointHost.trim(), f.endpointPort);
}

function dnsLine(f: ClientForm, d: ClientData): Line {
  if (f.useVpnDns) {
    const servers = activeDnsOf(f);
    if (servers.length === 0)
      return { ok: false, text: tr('Their DNS lookups: “Use VPN’s DNS” is on, but no usable VPN DNS server is entered yet.') };
    const list = servers.join(', ');
    if (d.adguard !== undefined) {
      return {
        ok: true,
        text: tr(
          'Their DNS lookups go through AdGuard Home, then through the tunnel to the VPN’s DNS ({0}){1}. Other devices keep this router’s DNS.',
          list,
          f.killSwitch ? tr(', and nowhere else') : ' ' + tr('(directly while the tunnel is down, as the rest of their traffic)'),
        ),
      };
    }
    return {
      ok: true,
      text: tr(
        'Their DNS lookups go through the tunnel to the VPN’s DNS ({0}){1}. Names on your network still work, and other devices keep this router’s DNS.',
        list,
        f.killSwitch ? tr(', and nowhere else') : '',
      ),
    };
  }
  if (d.adguard === 'tunnel') {
    return {
      ok: true,
      text: tr(
        'Their DNS lookups go through AdGuard Home, then through the tunnel to the DNS page’s servers{0}.',
        f.killSwitch ? tr(', and nowhere else') : ' ' + tr('(directly while the tunnel is down, as the rest of their traffic)'),
      ),
    };
  }
  if (d.adguard === 'automatic') {
    return {
      ok: false,
      text: tr(
        'Their DNS lookups don’t go through the VPN: the DNS page uses your internet provider’s servers, which don’t answer through a VPN. Turn on “Use VPN’s DNS”, or choose servers on the DNS page.',
      ),
    };
  }
  return {
    ok: false,
    text: tr(
      'Their DNS lookups don’t go through the VPN: the router answers them with the DNS page’s servers, which see your home address (your provider doesn’t, with encrypted DNS).',
    ),
  };
}

/** What the settings set up, one line per part, for "What this sets up". */
export function describe(f: ClientForm, d: ClientData): Line[] {
  if (!f.enabled) return [{ ok: false, text: tr('Off: every device goes out to the internet directly.') }];
  const lines: Line[] = [
    { ok: true, text: tr('Connects to {0} and sends {1} through it.', serverText(f), whoText(f, d)) },
    {
      ok: true,
      text: tr('Other devices, and the router’s own traffic (updates, the time, remote access), go out directly as before.'),
    },
    f.killSwitch
      ? {
          ok: true,
          text: tr(
            'Kill switch: if the tunnel drops, those devices get no internet rather than going out unprotected. Nothing of theirs leaves by the internet port, so they don’t reach its own network directly either (an upstream router’s page, say).',
          ),
        }
      : { ok: false, text: tr('No kill switch: if the tunnel drops, those devices go out directly until it’s back.') },
    hasIpv6(f)
      ? { ok: true, text: tr('Their IPv6 goes through the tunnel too.') }
      : {
          ok: true,
          text: tr('The VPN has no IPv6, so their IPv6 is blocked rather than going out directly: their apps use IPv4.'),
        },
    dnsLine(f, d),
  ];
  if (d.sqm) {
    lines.push(
      f.shaper
        ? {
            ok: true,
            text: tr(
              'A Smart Queue inside the tunnel ({0} down, {1} up, Mbit/s) keeps latency low when one of them downloads.',
              f.downMbit,
              f.upMbit,
            ),
          }
        : {
            ok: false,
            text: tr(
              'No Smart Queue inside the tunnel: the internet port’s queue sees it as one connection, so one big download slows everything in it.',
            ),
          },
    );
  }
  const bypass = bypassOf(f);
  if (bypass.length > 0) {
    lines.push({
      ok: true,
      text: tr(
        'Sites that go direct ({0}): their addresses skip the tunnel for its devices. CDN and DoH limits apply — see the tip on that list.',
        bypass.join(', '),
      ),
    });
  }
  return lines;
}

/** What a save did, compared with before, in the past tense. */
export function summary(before: ClientForm | undefined, after: ClientForm, d: ClientData): string[] {
  const out: string[] = [];
  if (after.enabled && before?.enabled !== true)
    out.push(tr('Turned the VPN on: {0} now carries {1}.', serverText(after), whoText(after, d)));
  else if (!after.enabled && before?.enabled === true) out.push(tr('Turned the VPN off: every device goes out directly again.'));
  else if (after.enabled && before !== undefined) {
    if (whoText(before, d) !== whoText(after, d) || JSON.stringify(before.macs) !== JSON.stringify(after.macs))
      out.push(tr('It now carries {0}.', whoText(after, d)));
    if (
      serverText(before) !== serverText(after) ||
      before.publicKey !== after.publicKey ||
      before.privateKey !== after.privateKey
    )
      out.push(tr('Connected to {0} with the new settings.', serverText(after)));
  }
  if (before !== undefined && before.killSwitch !== after.killSwitch)
    out.push(after.killSwitch ? tr('Turned the kill switch on.') : tr('Turned the kill switch off.'));
  if (
    before !== undefined &&
    (before.useVpnDns !== after.useVpnDns || (after.useVpnDns && JSON.stringify(dnsOf(before)) !== JSON.stringify(dnsOf(after))))
  ) {
    out.push(
      after.useVpnDns
        ? tr('Its devices now use the VPN’s DNS{0}.', dnsOf(after).length > 0 ? ` (${dnsOf(after).join(', ')})` : '')
        : tr('Its devices now use this router’s DNS.'),
    );
  }
  if (
    before !== undefined &&
    (before.shaper !== after.shaper || before.downMbit !== after.downMbit || before.upMbit !== after.upMbit)
  ) {
    out.push(
      after.shaper
        ? tr('Set the Smart Queue inside the tunnel to {0} down, {1} up (Mbit/s).', after.downMbit, after.upMbit)
        : tr('Took the Smart Queue out of the tunnel.'),
    );
  }
  if (before !== undefined && JSON.stringify(bypassOf(before)) !== JSON.stringify(bypassOf(after))) {
    const next = bypassOf(after);
    out.push(next.length === 0 ? tr('Cleared the sites that go direct.') : tr('Sites that go direct: {0}.', next.join(', ')));
  }
  if (out.length === 0) out.push(tr('Saved.'));
  return out;
}
