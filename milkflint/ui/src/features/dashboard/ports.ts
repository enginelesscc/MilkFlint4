// Map netifd data to the physical sockets shown on the dashboard.
import type { BuiltinPort, NetworkDevice, NetworkInterface } from '@/lib/api/network';

export interface Port {
  device: string;
  /** "WAN", "LAN 1"… */
  label: string;
  wan: boolean;
  /** Missing carrier data means the link state is unknown. */
  link: boolean | undefined;
  /** The link's speed, Mbit/s; undefined without a link (or when the port can't say). */
  mbit: number | undefined;
  /** A half-duplex link: usually a cable or device fault. */
  half: boolean;
  /** The fastest the port can go, Mbit/s. */
  maxMbit: number | undefined;
  /** The networks it carries, as the pages name them ("Internet", "LAN", "guest"); none for a port that isn't used. */
  networks: string[];
  /** Its traffic now, bit/s, as the household sees it: towards the devices (from the internet, on the WAN port), and back. */
  down: number | undefined;
  up: number | undefined;
}

/** "1000F" (netifd's) as Mbit/s and duplex; undefined for anything else. */
export function linkSpeed(speed: string | undefined): { mbit: number; half: boolean } | undefined {
  const m = /^(\d+)([FH])$/.exec(speed ?? '');
  if (m === null || Number(m[1]) <= 0) return undefined;
  return { mbit: Number(m[1]), half: m[2] === 'H' };
}

/** The fastest of a port's speeds ("2500baseT-F", "1000baseT-F"…), Mbit/s. */
export function fastest(supported: readonly string[] | undefined): number | undefined {
  const all = (supported ?? []).flatMap((s) => {
    const m = /^(\d+)base/.exec(s);
    return m === null ? [] : [Number(m[1])];
  });
  return all.length === 0 ? undefined : Math.max(...all);
}

/** "1 Gbit/s", "2.5 Gbit/s", "100 Mbit/s" */
export function speedText(mbit: number): string {
  return mbit >= 1000 ? `${String(mbit / 1000)} Gbit/s` : `${String(mbit)} Mbit/s`;
}

interface Socket extends BuiltinPort {
  face?: string;
  rated?: number;
}

// GL-BE14000 sockets in case order. The first copper port is named wan,
// so there is no lan1. The maximum is independent of the negotiated speed.
const FLINT4_PORTS = [
  { device: 'sfp', face: 'SFP+', rated: 10000 },
  { device: 'wan', face: 'WAN/LAN 1', rated: 10000 },
  { device: 'lan2', face: 'WAN/LAN 2', rated: 2500 },
  { device: 'lan3', face: 'LAN 3', rated: 2500 },
  { device: 'lan4', face: 'LAN 4', rated: 2500 },
  { device: 'lan5', face: 'LAN 5', rated: 2500 },
  { device: 'lan6', face: 'LAN 6', rated: 1000 },
  { device: 'lan7', face: 'LAN 7', rated: 1000 },
  { device: 'lan8', face: 'LAN 8', rated: 1000 },
  { device: 'lan9', face: 'LAN 9', rated: 1000 },
] as const;

export function portLabel(p: Socket): string {
  if (p.face !== undefined) return p.face;
  if (p.role === 'wan') return 'WAN';
  const lan = /^lan(\d+)$/.exec(p.device);
  return lan === null ? p.device : `LAN ${lan[1] ?? ''}`;
}

const NETWORK_NAMES: Record<string, string> = { wan: 'Internet', wan6: 'Internet', wan_6: 'Internet', lan: 'LAN' };

// Explicit VLANs can have any name. Implicit ones use port.VID.
export function portDevice(
  dev: string | undefined,
  devices: Readonly<Record<string, NetworkDevice>> | undefined,
): string | undefined {
  if (dev === undefined) return undefined;
  return (devices?.[dev]?.parent ?? dev).replace(/(?:\.\d+)+$/, '');
}

/**
 * The networks a port carries: an interface on the port itself, on one of its
 * VLANs (eth1.911), or on a bridge it's in (br-lan). In the pages' words, each once.
 */
export function portNetworks(
  device: string,
  interfaces: readonly NetworkInterface[],
  devices: Readonly<Record<string, NetworkDevice>>,
): string[] {
  const onPort = (dev: string | undefined): boolean => dev === device || portDevice(dev, devices) === device;
  const names = interfaces
    .filter((i) => i.interface !== 'loopback')
    .filter((i) => onPort(i.device) || (devices[i.device ?? '']?.['bridge-members'] ?? []).some(onPort))
    .map((i) => NETWORK_NAMES[i.interface] ?? i.interface);
  return [...new Set(names)];
}

// LuCI may omit a switch or an unconnected SFP+ socket. Use the complete
// layout when the board is known and keep discovery for other devices.
export function portList(
  builtin: readonly BuiltinPort[] | undefined,
  devices: Readonly<Record<string, NetworkDevice>>,
  wan: NetworkInterface | undefined,
  boardName?: string,
): Socket[] {
  const wanPort = portDevice(wan?.device, devices);
  if (boardName === 'glinet,gl-be14000') {
    const physical = [wanPort, builtin?.find((p) => p.role === 'wan')?.device].find((name) =>
      FLINT4_PORTS.some((p) => p.device === name),
    );
    return FLINT4_PORTS.map((p) => ({ ...p, role: p.device === (physical ?? 'wan') ? 'wan' : 'lan' }));
  }
  let list: BuiltinPort[];
  if (builtin !== undefined && builtin.length > 0) list = [...builtin];
  else {
    const switchPorts = Object.entries(devices)
      .filter(([name, d]) => d.devtype === 'dsa' && name !== wanPort)
      .map(([name]) => name)
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    list = [
      ...(wanPort !== undefined && devices[wanPort] !== undefined ? [{ role: 'wan', device: wanPort }] : []),
      ...switchPorts.map((device) => ({ role: 'lan', device })),
    ];
  }
  if (list.some((p) => p.device === wanPort)) {
    list = list.map((p) => ({ ...p, role: p.device === wanPort ? 'wan' : p.role === 'wan' ? 'lan' : p.role }));
  }
  return [...list.filter((p) => p.role === 'wan'), ...list.filter((p) => p.role !== 'wan')];
}

/** Each port's state now. `rate` is the device's rx or tx since the last sample, bit/s. */
export function portsOf(
  list: readonly Socket[],
  devices: Readonly<Record<string, NetworkDevice>>,
  interfaces: readonly NetworkInterface[],
  rate: (device: string, dir: 'rx' | 'tx') => number | undefined,
): Port[] {
  return list.map((p): Port => {
    const d = devices[p.device];
    const link = d?.carrier;
    const speed = link === true ? linkSpeed(d.speed) : undefined;
    const networks = portNetworks(p.device, interfaces, devices);
    const wan = networks.includes('Internet') || (p.role === 'wan' && networks.length === 0);
    return {
      device: p.device,
      label: portLabel(p),
      wan,
      link,
      mbit: speed?.mbit,
      half: speed?.half ?? false,
      maxMbit: p.rated ?? fastest(d?.['link-supported']),
      networks,
      // the WAN port receives what the household downloads; a LAN port sends it to the devices
      down: rate(p.device, wan ? 'rx' : 'tx'),
      up: rate(p.device, wan ? 'tx' : 'rx'),
    };
  });
}
