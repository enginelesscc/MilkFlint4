import { tr } from '@/lib/i18n';
import { ipToInt, isValidUnicastMac, normalizeMac } from '@/lib/api/network';
import { bool, type Change, list, type Section, str } from '@/lib/api/uci';
import { wanIpv6Enabled } from '../ipv6/model';
import { internetQueue, pppoeDevice, queueMove } from '../sqm/model';
import { type ClientIdMode, fromStored, toStored } from './client-id';

export interface InternetForm {
  proto: string;
  username: string;
  password: string;
  ipaddr: string;
  netmask: string;
  gateway: string;
  /** Static IP only: the provider's DNS servers. Everything else: the DNS page. */
  staticDns: string;
  ipv6: boolean;
  wan6Exists: boolean;
  wan6Enabled?: boolean;
  /** The active network device can be a named VLAN. */
  wanDevice?: string;
  /** wan6's device: '@wan' follows wan's connection (PPPoE's link), anything else is a port. */
  wan6Device: string;
  /** The WAN port, under any VLAN. */
  port: string;
  /** The provider's VLAN ID, '' for none. */
  vlan: string;
  /** The 802.1q device section the VLAN is, when it has one. */
  vlanSection: string | undefined;
  clientIdMode: ClientIdMode;
  clientId: string;
  /** Optional cloned/custom MAC address on the WAN device (`network.@device[].macaddr`). */
  macaddr?: string | undefined;
  /** PPPoE has its own MTU in addition to the Ethernet device MTU. */
  mtu?: string | undefined;
  pppoeMtu?: string;
  /** Optional DHCP hostname sent to ISP (`network.wan.hostname`). */
  dhcpHostname?: string | undefined;
  /** Existing `config device` section matching `port` (when not using an 802.1q section). */
  devSection?: string | undefined;
  /** Whether a legacy `network.wan.macaddr` option was present and needs cleanup when changed. */
  legacyWanMac?: boolean | undefined;
  legacyWanMtu?: boolean;
  /** WAN queue, if one is configured. */
  sqmQueue: Section | undefined;
}

/**
 * wan's device as a port and a VLAN ID: an 802.1q device section by that
 * name (LuCI's way, and this page's), or a name like eth1.911, which netifd
 * makes into a VLAN device by itself.
 */
export function wanPort(sections: Section[], device: string): Pick<InternetForm, 'port' | 'vlan' | 'vlanSection'> {
  const vlanDev = sections.find((s) => s['.type'] === 'device' && str(s, 'type') === '8021q' && str(s, 'name') === device);
  if (vlanDev !== undefined)
    return { port: str(vlanDev, 'ifname') ?? device, vlan: str(vlanDev, 'vid') ?? '', vlanSection: vlanDev['.name'] };
  const m = /^(.+)\.(\d+)$/.exec(device);
  return m?.[1] !== undefined && m[2] !== undefined
    ? {
        port: m[1],
        vlan: m[2],
        vlanSection: sections.find((s) => s['.type'] === 'device' && str(s, 'name') === device && str(s, 'type') === undefined)?.[
          '.name'
        ],
      }
    : { port: device, vlan: '', vlanSection: undefined };
}

export function clientIdForm(raw: string): Pick<InternetForm, 'clientIdMode' | 'clientId'> {
  const { mode, value } = fromStored(raw);
  return { clientIdMode: mode, clientId: value };
}

export function internetForm(sections: Section[], sqm: Section[] | undefined): InternetForm {
  const wan = sections.find((s) => s['.name'] === 'wan');
  const wan6 = sections.find((s) => s['.name'] === 'wan6');
  const dns = list(wan, 'dns');
  const device = str(wan, 'device') ?? 'wan';
  const portInfo = wanPort(sections, device);
  const baseDev = sections.find((s) => s['.type'] === 'device' && str(s, 'name') === portInfo.port);
  const activeDev =
    portInfo.vlanSection !== undefined
      ? sections.find((s) => s['.name'] === portInfo.vlanSection)
      : sections.find((s) => s['.type'] === 'device' && str(s, 'name') === device);
  const wanMac = str(wan, 'macaddr');
  const wanMtu = str(wan, 'mtu');
  const pppoe = str(wan, 'proto') === 'pppoe';
  const devMac = str(activeDev, 'macaddr');
  return {
    proto: str(wan, 'proto') ?? 'dhcp',
    username: str(wan, 'username') ?? '',
    password: str(wan, 'password') ?? '',
    ipaddr: str(wan, 'ipaddr') ?? '',
    netmask: str(wan, 'netmask') ?? '255.255.255.0',
    gateway: str(wan, 'gateway') ?? '',
    staticDns: dns.join(', '),
    ipv6: wanIpv6Enabled(wan, wan6),
    wan6Enabled: wan6 !== undefined && !bool(wan6, 'disabled'),
    wanDevice: device,
    wan6Exists: wan6 !== undefined,
    wan6Device: str(wan6, 'device') ?? device,
    ...portInfo,
    ...clientIdForm(str(wan, 'clientid') ?? ''),
    macaddr: devMac ?? wanMac ?? '',
    mtu: str(activeDev, 'mtu') ?? (pppoe ? '' : (wanMtu ?? '')),
    pppoeMtu: pppoe ? (wanMtu ?? '') : '',
    dhcpHostname: str(wan, 'hostname') ?? '',
    devSection: baseDev?.['.name'],
    legacyWanMac: wanMac !== undefined,
    legacyWanMtu: !pppoe && wanMtu !== undefined,
    sqmQueue: internetQueue(sqm),
  };
}

const isIp = (v: string): boolean => ipToInt(v) !== undefined;

const HOSTNAME = /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;

export function validate(f: InternetForm): Partial<Record<keyof InternetForm, string>> {
  const e: Partial<Record<keyof InternetForm, string>> = {};
  if (f.proto === 'pppoe' && f.username === '') e.username = tr('Your provider gives you this.');
  if (f.proto === 'static') {
    if (!isIp(f.ipaddr)) e.ipaddr = tr('Enter an IPv4 address, e.g. 203.0.113.10.');
    if (!isIp(f.netmask)) e.netmask = tr('Enter a netmask, e.g. 255.255.255.0.');
    if (!isIp(f.gateway)) e.gateway = tr('Enter the gateway your provider gave you.');
  }
  if (f.proto === 'static') {
    const servers = f.staticDns.split(/[\s,]+/).filter((s) => s !== '');
    if (servers.length === 0 || !servers.every(isIp)) e.staticDns = tr('Enter one or more IPv4 addresses, separated by commas.');
  }
  if (f.vlan !== '' && !(/^\d{1,4}$/.test(f.vlan) && Number(f.vlan) >= 1 && Number(f.vlan) <= 4094)) {
    e.vlan = tr('A number from 1 to 4094.');
  }
  if (f.proto === 'dhcp' && toStored(f.clientIdMode, f.clientId) === undefined) {
    e.clientId =
      f.clientIdMode === 'hex' ? tr('Pairs of hex digits, e.g. 61:62:63 or 616263.') : tr('Too long: 255 bytes at most.');
  }
  const mac = (f.macaddr ?? '').trim();
  if (mac !== '' && !isValidUnicastMac(mac)) {
    e.macaddr = tr('Enter a unicast MAC address like aa:bb:cc:dd:ee:ff, or leave blank for hardware default.');
  }
  const mtu = ((f.proto === 'pppoe' ? f.pppoeMtu : f.mtu) ?? '').trim();
  if (mtu !== '' && !(/^\d{3,4}$/.test(mtu) && Number(mtu) >= 576 && Number(mtu) <= 9000)) {
    e.mtu = tr('Enter a whole number from 576 to 9000, or leave blank for default.');
  }
  const host = (f.dhcpHostname ?? '').trim();
  if (f.proto === 'dhcp' && host !== '' && !HOSTNAME.test(host)) {
    e.dhcpHostname = tr('Use letters, digits, hyphens, and dots only.');
  }
  return e;
}

function wanDevice(f: InternetForm, before: InternetForm): string {
  if (f.vlan === '') return f.port;
  // Keep custom device names so other settings still refer to the same interface.
  if (before.vlan !== '' && before.wanDevice !== undefined && before.wanDevice !== `${before.port}.${before.vlan}`)
    return before.wanDevice;
  return `${f.port}.${f.vlan}`;
}

export function toChanges(f: InternetForm, before: InternetForm): Change[] {
  const values: Record<string, string | string[]> = { proto: f.proto };
  const unset: string[] = [];
  if (f.proto === 'pppoe') {
    values['username'] = f.username;
    values['password'] = f.password;
  } else unset.push('username', 'password');
  if (f.proto === 'static') {
    values['ipaddr'] = f.ipaddr;
    values['netmask'] = f.netmask;
    values['gateway'] = f.gateway;
  } else unset.push('ipaddr', 'netmask', 'gateway');

  // Keep the DNS page's settings when editing a DHCP or PPPoE connection.
  if (f.proto === 'static') {
    values['dns'] = f.staticDns.split(/[\s,]+/).filter((s) => s !== '');
    values['peerdns'] = '0';
  } else if (before.proto === 'static') unset.push('dns', 'peerdns');

  // only when it was edited: a value OpenWrt can't use stays as it was until then
  if (f.clientId !== before.clientId || f.clientIdMode !== before.clientIdMode) {
    const clientid = toStored(f.clientIdMode, f.clientId);
    if (clientid === '') unset.push('clientid');
    else if (clientid !== undefined) {
      values['clientid'] = clientid;
      // 25.12's sendclientid can swap it for a generated ID; unset means "auto", which sends this one
      unset.push('sendclientid');
    }
  }

  const host = (f.dhcpHostname ?? '').trim();
  const beforeHost = (before.dhcpHostname ?? '').trim();
  if (f.proto === 'dhcp' && host !== beforeHost) {
    if (host === '') unset.push('hostname');
    else values['hostname'] = host;
  }

  const macRaw = (f.macaddr ?? '').trim();
  const mac = macRaw === '' ? '' : (normalizeMac(macRaw) ?? macRaw);
  const beforeMacRaw = (before.macaddr ?? '').trim();
  const beforeMac = beforeMacRaw === '' ? '' : (normalizeMac(beforeMacRaw) ?? beforeMacRaw);
  const mtu = (f.mtu ?? '').trim();
  const beforeMtu = (before.mtu ?? '').trim();
  const macChanged = mac !== beforeMac;
  const mtuChanged = mtu !== beforeMtu;
  if (before.legacyWanMac === true) unset.push('macaddr');

  const sessionMtu = (f.pppoeMtu ?? '').trim();
  if (f.proto === 'pppoe' && sessionMtu !== '') {
    if (sessionMtu !== before.pppoeMtu || before.proto !== 'pppoe') values['mtu'] = sessionMtu;
  } else if (before.legacyWanMtu === true || (before.pppoeMtu ?? '') !== '') {
    unset.push('mtu');
  }

  const changes: Change[] = [];
  const device = wanDevice(f, before);
  if (f.vlan !== before.vlan) {
    if (f.vlan !== '') {
      const vlanDev: Record<string, string> = {
        type: '8021q',
        ifname: f.port,
        vid: f.vlan,
        name: device,
        ...(mac !== '' ? { macaddr: mac } : {}),
        ...(mtu !== '' ? { mtu } : {}),
      };
      changes.push(
        before.vlanSection !== undefined
          ? { op: 'set', config: 'network', section: before.vlanSection, values: vlanDev }
          : { op: 'add', config: 'network', type: 'device', name: 'wan_vlan', values: vlanDev },
      );
      // A cloned address belongs to the active device, not both sides of the VLAN.
      if (before.vlan === '' && before.devSection !== undefined && beforeMac !== '') {
        changes.push({ op: 'unset', config: 'network', section: before.devSection, options: ['macaddr'] });
      }
      if (before.vlanSection !== undefined) {
        const unsetDev = [
          ...(mac === '' && beforeMac !== '' ? ['macaddr'] : []),
          ...(mtu === '' && beforeMtu !== '' ? ['mtu'] : []),
        ];
        if (unsetDev.length > 0) changes.push({ op: 'unset', config: 'network', section: before.vlanSection, options: unsetDev });
      }
    } else if (before.vlanSection !== undefined) {
      changes.push({ op: 'delete', config: 'network', section: before.vlanSection });
    }
    values['device'] = device;
  }

  // Use one DHCPv6 client on the PPP link. OpenWrt's auto mode would also start wan_6.
  let wan6Device = f.wan6Device;
  if (f.proto === 'pppoe') {
    values['ipv6'] = f.ipv6 ? '1' : '0';
    wan6Device = '@wan';
  } else {
    unset.push('ipv6');
    if (before.proto === 'pppoe' || wan6Device !== '@wan') wan6Device = device;
  }

  changes.push(
    { op: 'set', config: 'network', section: 'wan', values },
    { op: 'unset', config: 'network', section: 'wan', options: unset },
  );
  if (f.wan6Exists) {
    const wan6: Record<string, string> = {};
    if (wan6Device !== before.wan6Device) wan6['device'] = wan6Device;
    if (f.ipv6 !== (before.wan6Enabled ?? before.ipv6)) wan6['disabled'] = f.ipv6 ? '0' : '1';
    if (Object.keys(wan6).length > 0) changes.push({ op: 'set', config: 'network', section: 'wan6', values: wan6 });
  } else if (f.ipv6) {
    changes.push({ op: 'add', config: 'network', type: 'interface', name: 'wan6', values: { device: '@wan', proto: 'dhcpv6' } });
  }

  // Adding or renaming a VLAN already wrote its overrides. On removal, copy them
  // to the physical device before dropping the old interface options.
  if (f.vlan === before.vlan || f.vlan === '') {
    const returning = before.vlan !== '' && f.vlan === '';
    const target = f.vlan !== '' ? before.vlanSection : before.devSection;
    const setDev: Record<string, string> = {};
    const unsetDev: string[] = [];
    if (macChanged || returning || before.legacyWanMac === true) {
      if (mac !== '') setDev['macaddr'] = mac;
      else if (beforeMac !== '') unsetDev.push('macaddr');
    }
    if (mtuChanged || returning || before.legacyWanMtu === true) {
      if (mtu !== '') setDev['mtu'] = mtu;
      else if (beforeMtu !== '') unsetDev.push('mtu');
    }
    if (target !== undefined) {
      if (Object.keys(setDev).length > 0) changes.push({ op: 'set', config: 'network', section: target, values: setDev });
      if (unsetDev.length > 0) changes.push({ op: 'unset', config: 'network', section: target, options: unsetDev });
    } else if (Object.keys(setDev).length > 0) {
      const devValues = {
        ...(f.vlan !== '' ? { type: '8021q', ifname: f.port, vid: f.vlan } : {}),
        name: device,
        ...setDev,
      };
      const secName = f.vlan !== '' ? 'wan_vlan' : `${f.port.replace(/[^a-zA-Z0-9_]/g, '_')}_dev`;
      changes.push({ op: 'add', config: 'network', type: 'device', name: secName, values: devValues });
    }
  }

  const queue = before.sqmQueue;
  const to = sqmQueueTo(f, before);
  if (queue !== undefined && to !== undefined)
    changes.push({ op: 'set', config: 'sqm', section: queue['.name'], values: queueMove(queue, to) });
  return changes;
}

// Follow the old WAN device only. Leave queues for other connections alone.
export function sqmQueueTo(f: InternetForm, before: InternetForm): string | undefined {
  if (before.sqmQueue === undefined) return undefined;
  const on = str(before.sqmQueue, 'interface');
  const previous = wanDevice(before, before);
  const next = wanDevice(f, before);
  const session = pppoeDevice('wan');
  if (before.proto !== 'pppoe' && f.proto === 'pppoe' && (on === before.port || on === previous)) return session;
  if (before.proto === 'pppoe' && f.proto !== 'pppoe' && on === session) return f.port;
  if (before.vlan !== '' && previous !== next && on === previous) return next;
  return undefined;
}
