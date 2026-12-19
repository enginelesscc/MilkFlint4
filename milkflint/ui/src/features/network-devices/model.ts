import { tr } from '@/lib/i18n';
import { ipToInt, isValidUnicastMac, normalizeMac, type NetworkDevice, type NetworkInterface } from '@/lib/api/network';
import { bool, type Change, list, type Section, str } from '@/lib/api/uci';

export type NetDevTab = 'devices' | 'interfaces';

export const NETDEV_TABS: readonly { id: NetDevTab; label: string }[] = [
  {
    id: 'devices',
    get label(): string {
      return tr('Devices');
    },
  },
  {
    id: 'interfaces',
    get label(): string {
      return tr('Interfaces');
    },
  },
];

export type DeviceKind = 'device' | 'bridge' | '8021q' | '8021ad' | 'macvlan';

export interface DeviceRow {
  name: string;
  uciSection: string | undefined;
  uciType: DeviceKind;
  ifname: string;
  vid: string;
  mode: string;
  ports: string[];
  stp: boolean;
  igmpSnooping: boolean;
  bridgeEmpty: boolean;
  configuredMac: string;
  liveMac: string | undefined;
  mtu: string;
  configuredMtu: string;
  mtu6: string;
  configuredMtu6: string;
  ipv6: boolean | undefined;
  configuredIpv6: 'default' | '1' | '0';
  promisc: boolean;
  txqueuelen: string;
  configuredTxqueuelen: string;
  up: boolean;
  carrier: boolean;
  speed: string | undefined;
  rxBytes: number;
  txBytes: number;
  livePresent: boolean;
}

export interface DeviceDraft {
  isNew: boolean;
  uciSection: string | undefined;
  name: string;
  uciType: DeviceKind;
  ifname: string;
  vid: string;
  mode: string;
  ports: string;
  stp: boolean;
  igmpSnooping: boolean;
  bridgeEmpty: boolean;
  macaddr: string;
  mtu: string;
  mtu6: string;
  ipv6: 'default' | '1' | '0';
  promisc: boolean;
  txqueuelen: string;
}

export interface InterfaceRow {
  name: string;
  proto: string;
  device: string;
  auto: boolean;
  defaultroute: boolean;
  peerdns: boolean;
  metric: string;
  mtu: string;
  macaddr: string;
  ipaddr: string;
  ip6addr: string;
  netmask: string;
  gateway: string;
  dns: string;
  peeraddr: string;
  tunlink: string;
  ikey: string;
  okey: string;
  ttl: string;
  df: boolean;
  up: boolean;
  pending: boolean;
  uptime: number | undefined;
  addresses: string[];
  protected: boolean;
}

export interface InterfaceDraft {
  isNew: boolean;
  name: string;
  proto: string;
  device: string;
  auto: boolean;
  defaultroute: boolean;
  peerdns: boolean;
  metric: string;
  mtu: string;
  macaddr: string;
  ipaddr: string;
  ip6addr: string;
  netmask: string;
  gateway: string;
  dns: string;
  peeraddr: string;
  tunlink: string;
  ikey: string;
  okey: string;
  ttl: string;
  df: boolean;
}

export function isGreProto(proto: string): boolean {
  return proto === 'gre' || proto === 'gretap' || proto === 'grev6' || proto === 'grev6tap';
}

export function isGre6Proto(proto: string): boolean {
  return proto === 'grev6' || proto === 'grev6tap';
}

const KNOWN_DEVICE_TYPES = new Set<string>(['bridge', '8021q', '8021ad', 'macvlan']);
const IFACE_NAME_RE = /^[a-zA-Z0-9_]{1,15}$/;
const DEV_NAME_RE = /^[a-zA-Z0-9_.@-]{1,32}$/;

function parseDeviceKind(raw: string | undefined): DeviceKind {
  return raw !== undefined && KNOWN_DEVICE_TYPES.has(raw) ? (raw as DeviceKind) : 'device';
}

export function deviceKindLabel(kind: DeviceKind, devType?: string): string {
  switch (kind) {
    case 'bridge':
      return 'Bridge';
    case '8021q':
      return 'VLAN (802.1q)';
    case '8021ad':
      return 'VLAN (802.1ad)';
    case 'macvlan':
      return 'MACVLAN';
    case 'device':
    default:
      return devType === 'dsa' ? tr('Switch port') : 'Ethernet';
  }
}

export function mergeDevices(sections: readonly Section[], live: Record<string, NetworkDevice>): DeviceRow[] {
  const byName = new Map<string, Section>();
  for (const s of sections) {
    if (s['.type'] !== 'device') continue;
    const name = str(s, 'name');
    if (name !== undefined && name !== '' && !byName.has(name)) byName.set(name, s);
  }
  const names = new Set<string>([...byName.keys(), ...Object.keys(live)]);
  names.delete('lo');

  const rows: DeviceRow[] = [];
  for (const name of names) {
    const sec = byName.get(name);
    const l = live[name];
    const kind = parseDeviceKind(str(sec, 'type') ?? l?.type);
    const ports = sec !== undefined ? list(sec, 'ports') : (l?.['bridge-members'] ?? []);
    const liveIpv6 = l?.ipv6;
    const uciIpv6 = str(sec, 'ipv6');
    const ipv6 = uciIpv6 === '1' ? true : uciIpv6 === '0' ? false : liveIpv6;
    rows.push({
      name,
      uciSection: sec?.['.name'],
      uciType: kind,
      ifname: str(sec, 'ifname') ?? '',
      vid: str(sec, 'vid') ?? '',
      mode: str(sec, 'mode') ?? 'vepa',
      ports,
      stp: bool(sec, 'stp'),
      igmpSnooping: bool(sec, 'igmp_snooping'),
      bridgeEmpty: bool(sec, 'bridge_empty'),
      configuredMac: str(sec, 'macaddr') ?? '',
      liveMac: l?.macaddr,
      mtu: str(sec, 'mtu') ?? (l?.mtu !== undefined ? String(l.mtu) : ''),
      configuredMtu: str(sec, 'mtu') ?? '',
      mtu6: str(sec, 'mtu6') ?? (l?.mtu6 !== undefined ? String(l.mtu6) : ''),
      configuredMtu6: str(sec, 'mtu6') ?? '',
      ipv6,
      configuredIpv6: uciIpv6 === '1' ? '1' : uciIpv6 === '0' ? '0' : 'default',
      promisc: bool(sec, 'promisc'),
      txqueuelen: str(sec, 'txqueuelen') ?? (l?.txqueuelen !== undefined ? String(l.txqueuelen) : ''),
      configuredTxqueuelen: str(sec, 'txqueuelen') ?? '',
      up: l?.up === true,
      carrier: l?.carrier === true,
      speed: l?.speed,
      rxBytes: l?.statistics?.rx_bytes ?? 0,
      txBytes: l?.statistics?.tx_bytes ?? 0,
      livePresent: l !== undefined,
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

export function deviceDraftFromRow(row: DeviceRow): DeviceDraft {
  return {
    isNew: false,
    uciSection: row.uciSection,
    name: row.name,
    uciType: row.uciType,
    ifname: row.ifname,
    vid: row.vid,
    mode: row.mode,
    ports: row.ports.join(' '),
    stp: row.stp,
    igmpSnooping: row.igmpSnooping,
    bridgeEmpty: row.bridgeEmpty,
    macaddr: row.configuredMac,
    mtu: row.configuredMtu,
    mtu6: row.configuredMtu6,
    ipv6: row.configuredIpv6,
    promisc: row.promisc,
    txqueuelen: row.configuredTxqueuelen,
  };
}

export function newDeviceDraft(): DeviceDraft {
  return {
    isNew: true,
    uciSection: undefined,
    name: '',
    uciType: '8021q',
    ifname: 'wan',
    vid: '100',
    mode: 'vepa',
    ports: '',
    stp: false,
    igmpSnooping: false,
    bridgeEmpty: false,
    macaddr: '',
    mtu: '',
    mtu6: '',
    ipv6: 'default',
    promisc: false,
    txqueuelen: '',
  };
}

export function validateDevice(d: DeviceDraft, existingNames: ReadonlySet<string>): Partial<Record<keyof DeviceDraft, string>> {
  const e: Partial<Record<keyof DeviceDraft, string>> = {};
  const name = d.name.trim();
  if (!DEV_NAME_RE.test(name)) e.name = tr('Use 1–32 letters, numbers, dots, underscores, or hyphens.');
  else if (d.isNew && existingNames.has(name)) e.name = tr('A device with that name already exists.');
  if (d.uciType === '8021q' || d.uciType === '8021ad') {
    if (d.ifname.trim() === '') e.ifname = tr('Select or enter a base physical device (e.g. wan or eth1).');
    if (!/^\d{1,4}$/.test(d.vid.trim()) || Number(d.vid.trim()) < 1 || Number(d.vid.trim()) > 4094) {
      e.vid = tr('Enter a VLAN ID from 1 to 4094.');
    }
  } else if (d.uciType === 'macvlan' && d.ifname.trim() === '') {
    e.ifname = tr('Enter a base device (e.g. wan).');
  }
  const mac = d.macaddr.trim();
  if (mac !== '' && !isValidUnicastMac(mac)) {
    e.macaddr = tr('Enter a valid unicast MAC like aa:bb:cc:dd:ee:ff, or leave blank for hardware default.');
  }
  const mtu = d.mtu.trim();
  if (mtu !== '' && (!/^\d+$/.test(mtu) || Number(mtu) < 576 || Number(mtu) > 9000)) {
    e.mtu = tr('Enter 576–9000, or leave blank for default.');
  }
  const mtu6 = d.mtu6.trim();
  if (mtu6 !== '' && (!/^\d+$/.test(mtu6) || Number(mtu6) < 1280 || Number(mtu6) > 9000)) {
    e.mtu6 = tr('Enter 1280–9000, or leave blank for default.');
  }
  const txq = d.txqueuelen.trim();
  if (txq !== '' && (!/^\d+$/.test(txq) || Number(txq) < 1 || Number(txq) > 100000)) {
    e.txqueuelen = tr('Enter 1–100000, or leave blank for default.');
  }
  return e;
}

export function deviceToChanges(d: DeviceDraft, existing: Section | undefined): Change[] {
  const name = d.name.trim();
  const values: Record<string, string | string[]> = { name };
  const unset: string[] = [];

  if (d.uciType !== 'device') values['type'] = d.uciType;
  else if (existing !== undefined && str(existing, 'type') !== undefined) unset.push('type');

  if (d.uciType === '8021q' || d.uciType === '8021ad') {
    values['ifname'] = d.ifname.trim();
    values['vid'] = d.vid.trim();
  } else if (d.uciType === 'macvlan') {
    const mode = d.mode.trim();
    values['ifname'] = d.ifname.trim();
    values['mode'] = mode === '' ? 'vepa' : mode;
  } else if (d.uciType === 'bridge') {
    const ports = d.ports.split(/[\s,]+/).filter((p) => p !== '');
    if (ports.length > 0) values['ports'] = ports;
    else if (existing !== undefined) unset.push('ports');
    if (d.stp) values['stp'] = '1';
    else if (existing !== undefined) unset.push('stp');
    if (d.igmpSnooping) values['igmp_snooping'] = '1';
    else if (existing !== undefined) unset.push('igmp_snooping');
    if (d.bridgeEmpty) values['bridge_empty'] = '1';
    else if (existing !== undefined) unset.push('bridge_empty');
  }

  const mac = d.macaddr.trim();
  if (mac !== '') values['macaddr'] = normalizeMac(mac) ?? mac;
  else if (existing !== undefined) unset.push('macaddr');

  const mtu = d.mtu.trim();
  if (mtu !== '') values['mtu'] = mtu;
  else if (existing !== undefined) unset.push('mtu');

  const mtu6 = d.mtu6.trim();
  if (mtu6 !== '') values['mtu6'] = mtu6;
  else if (existing !== undefined) unset.push('mtu6');

  if (d.ipv6 !== 'default') values['ipv6'] = d.ipv6;
  else if (existing !== undefined) unset.push('ipv6');

  if (d.promisc) values['promisc'] = '1';
  else if (existing !== undefined) unset.push('promisc');

  const txq = d.txqueuelen.trim();
  if (txq !== '') values['txqueuelen'] = txq;
  else if (existing !== undefined) unset.push('txqueuelen');

  if (existing === undefined) {
    return [{ op: 'add', config: 'network', type: 'device', values }];
  }
  const changes: Change[] = [{ op: 'set', config: 'network', section: existing['.name'], values }];
  if (unset.length > 0) changes.push({ op: 'unset', config: 'network', section: existing['.name'], options: unset });
  return changes;
}

export function deleteDeviceChanges(sectionName: string): Change[] {
  return [{ op: 'delete', config: 'network', section: sectionName }];
}

export function mergeInterfaces(sections: readonly Section[], live: readonly NetworkInterface[]): InterfaceRow[] {
  const liveByName = new Map(live.map((i) => [i.interface, i]));
  const rows: InterfaceRow[] = [];
  for (const s of sections) {
    if (s['.type'] !== 'interface') continue;
    const name = s['.name'];
    const l = liveByName.get(name);
    const v4 = (l?.['ipv4-address'] ?? []).map((a) => `${a.address}/${String(a.mask)}`);
    const v6 = (l?.['ipv6-address'] ?? []).map((a) => `${a.address}/${String(a.mask)}`);
    rows.push({
      name,
      proto: str(s, 'proto') ?? 'none',
      device: str(s, 'device') ?? str(s, 'ifname') ?? '',
      auto: bool(s, 'auto', true),
      defaultroute: bool(s, 'defaultroute', true),
      peerdns: bool(s, 'peerdns', true),
      metric: str(s, 'metric') ?? '',
      mtu: str(s, 'mtu') ?? '',
      macaddr: str(s, 'macaddr') ?? '',
      ipaddr: str(s, 'ipaddr') ?? '',
      ip6addr: str(s, 'ip6addr') ?? '',
      netmask: str(s, 'netmask') ?? '255.255.255.0',
      gateway: str(s, 'gateway') ?? '',
      dns: list(s, 'dns').join(', '),
      peeraddr: str(s, 'peeraddr') ?? '',
      tunlink: str(s, 'tunlink') ?? '',
      ikey: str(s, 'ikey') ?? '',
      okey: str(s, 'okey') ?? '',
      ttl: str(s, 'ttl') ?? '',
      df: bool(s, 'df', true),
      up: l?.up === true,
      pending: l?.pending === true,
      uptime: l?.uptime,
      addresses: [...v4, ...v6],
      protected: name === 'loopback' || name === 'lan',
    });
  }
  return rows;
}

export function interfaceDraftFromRow(row: InterfaceRow): InterfaceDraft {
  return {
    isNew: false,
    name: row.name,
    proto: row.proto,
    device: row.device,
    auto: row.auto,
    defaultroute: row.defaultroute,
    peerdns: row.peerdns,
    metric: row.metric,
    mtu: row.mtu,
    macaddr: row.macaddr,
    ipaddr: row.ipaddr,
    ip6addr: row.ip6addr,
    netmask: row.netmask,
    gateway: row.gateway,
    dns: row.dns,
    peeraddr: row.peeraddr,
    tunlink: row.tunlink,
    ikey: row.ikey,
    okey: row.okey,
    ttl: row.ttl,
    df: row.df,
  };
}

export function newInterfaceDraft(): InterfaceDraft {
  return {
    isNew: true,
    name: '',
    proto: 'dhcp',
    device: '',
    auto: true,
    defaultroute: true,
    peerdns: true,
    metric: '',
    mtu: '',
    macaddr: '',
    ipaddr: '',
    ip6addr: '',
    netmask: '255.255.255.0',
    gateway: '',
    dns: '',
    peeraddr: '',
    tunlink: '',
    ikey: '',
    okey: '',
    ttl: '',
    df: true,
  };
}

const isIp = (v: string): boolean => ipToInt(v.trim()) !== undefined;
const isIpv6 = (v: string): boolean => {
  const s = v.trim();
  return s !== '' && s.includes(':') && /^[0-9a-fA-F:]+$/.test(s) && !s.includes(':::');
};
const isGreKey = (v: string): boolean => {
  const s = v.trim();
  if (s === '') return true;
  if (/^0x[0-9a-fA-F]{1,8}$/.test(s)) return true;
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
  }
  return false;
};

export function validateInterface(
  d: InterfaceDraft,
  existingNames: ReadonlySet<string>,
): Partial<Record<keyof InterfaceDraft, string>> {
  const e: Partial<Record<keyof InterfaceDraft, string>> = {};
  const name = d.name.trim();
  if (!IFACE_NAME_RE.test(name)) e.name = tr('Use 1–15 letters, digits, or underscores (no spaces).');
  else if (d.isNew && existingNames.has(name)) e.name = tr('An interface with this name already exists.');
  if (d.proto === 'static') {
    if (!isIp(d.ipaddr)) e.ipaddr = tr('Enter a valid IPv4 address.');
    if (d.netmask.trim() !== '' && !isIp(d.netmask)) e.netmask = tr('Enter a valid netmask, e.g. 255.255.255.0.');
    if (d.gateway.trim() !== '' && !isIp(d.gateway)) e.gateway = tr('Enter a valid gateway IPv4 address.');
    const servers = d.dns.split(/[\s,]+/).filter((s) => s !== '');
    if (servers.length > 0 && !servers.every(isIp)) e.dns = tr('Separate valid IPv4 addresses with commas or spaces.');
  } else if (isGreProto(d.proto)) {
    if (isGre6Proto(d.proto)) {
      if (!isIpv6(d.peeraddr)) e.peeraddr = tr('Enter a valid remote IPv6 endpoint address.');
      if (d.ip6addr.trim() !== '' && !isIpv6(d.ip6addr)) e.ip6addr = tr('Enter a valid local IPv6 address, or leave blank.');
    } else {
      if (!isIp(d.peeraddr)) e.peeraddr = tr('Enter a valid remote IPv4 endpoint address.');
      if (d.ipaddr.trim() !== '' && !isIp(d.ipaddr)) e.ipaddr = tr('Enter a valid local IPv4 address, or leave blank.');
    }
    const ttl = d.ttl.trim();
    if (ttl !== '' && (!/^\d+$/.test(ttl) || Number(ttl) < 1 || Number(ttl) > 255)) {
      e.ttl = tr('Enter 1–255, or leave blank for default.');
    }
    if (!isGreKey(d.ikey)) e.ikey = tr('Enter a 32-bit integer or 0x hex key.');
    if (!isGreKey(d.okey)) e.okey = tr('Enter a 32-bit integer or 0x hex key.');
  }
  const mac = d.macaddr.trim();
  if (mac !== '' && !isValidUnicastMac(mac)) e.macaddr = tr('Enter a valid unicast MAC or leave blank.');
  const mtu = d.mtu.trim();
  if (mtu !== '' && (!/^\d+$/.test(mtu) || Number(mtu) < 576 || Number(mtu) > 9000)) e.mtu = tr('Enter 576–9000.');
  const metric = d.metric.trim();
  if (metric !== '' && (!/^\d+$/.test(metric) || Number(metric) > 65535)) e.metric = tr('Enter 0–65535.');
  return e;
}

export function interfaceToChanges(d: InterfaceDraft, existing: Section | undefined): Change[] {
  const name = d.name.trim();
  const values: Record<string, string | string[]> = {
    proto: d.proto,
    auto: d.auto ? '1' : '0',
    defaultroute: d.defaultroute ? '1' : '0',
    peerdns: d.peerdns ? '1' : '0',
  };
  const unset: string[] = [];
  const dev = isGreProto(d.proto) ? '' : d.device.trim();
  if (dev !== '') values['device'] = dev;
  else if (existing !== undefined) unset.push('device');

  if (d.proto === 'static') {
    values['ipaddr'] = d.ipaddr.trim();
    if (d.netmask.trim() !== '') values['netmask'] = d.netmask.trim();
    else if (existing !== undefined) unset.push('netmask');
    if (d.gateway.trim() !== '') values['gateway'] = d.gateway.trim();
    else if (existing !== undefined) unset.push('gateway');
    const servers = d.dns.split(/[\s,]+/).filter((s) => s !== '');
    if (servers.length > 0) values['dns'] = servers;
    else if (existing !== undefined) unset.push('dns');
    if (existing !== undefined) unset.push('peeraddr', 'ip6addr', 'tunlink', 'ikey', 'okey', 'ttl', 'df');
  } else if (isGreProto(d.proto)) {
    values['peeraddr'] = d.peeraddr.trim();
    if (isGre6Proto(d.proto)) {
      if (d.ip6addr.trim() !== '') values['ip6addr'] = d.ip6addr.trim();
      else if (existing !== undefined) unset.push('ip6addr');
      if (existing !== undefined) unset.push('ipaddr', 'df');
    } else {
      if (d.ipaddr.trim() !== '') values['ipaddr'] = d.ipaddr.trim();
      else if (existing !== undefined) unset.push('ipaddr');
      values['df'] = d.df ? '1' : '0';
      if (existing !== undefined) unset.push('ip6addr');
    }
    if (d.tunlink.trim() !== '') values['tunlink'] = d.tunlink.trim();
    else if (existing !== undefined) unset.push('tunlink');
    if (d.ikey.trim() !== '') values['ikey'] = d.ikey.trim();
    else if (existing !== undefined) unset.push('ikey');
    if (d.okey.trim() !== '') values['okey'] = d.okey.trim();
    else if (existing !== undefined) unset.push('okey');
    if (d.ttl.trim() !== '') values['ttl'] = d.ttl.trim();
    else if (existing !== undefined) unset.push('ttl');
    if (existing !== undefined) unset.push('netmask', 'gateway', 'dns');
  } else if (existing !== undefined) {
    unset.push('ipaddr', 'ip6addr', 'netmask', 'gateway', 'dns', 'peeraddr', 'tunlink', 'ikey', 'okey', 'ttl', 'df');
  }

  const mac = d.macaddr.trim();
  if (mac !== '') values['macaddr'] = normalizeMac(mac) ?? mac;
  else if (existing !== undefined) unset.push('macaddr');

  const mtu = d.mtu.trim();
  if (mtu !== '') values['mtu'] = mtu;
  else if (existing !== undefined) unset.push('mtu');

  const metric = d.metric.trim();
  if (metric !== '') values['metric'] = metric;
  else if (existing !== undefined) unset.push('metric');

  if (existing === undefined) {
    return [{ op: 'add', config: 'network', type: 'interface', name, values }];
  }
  const changes: Change[] = [{ op: 'set', config: 'network', section: existing['.name'], values }];
  if (unset.length > 0) changes.push({ op: 'unset', config: 'network', section: existing['.name'], options: unset });
  return changes;
}

export function deleteInterfaceChanges(name: string): Change[] {
  return [{ op: 'delete', config: 'network', section: name }];
}
