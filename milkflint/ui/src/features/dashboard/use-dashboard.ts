// Everything the dashboard shows, fetched every POLL_MS in two batched
// requests, with a rolling history for the charts. Rates and CPU use come
// from the difference between two samples.
import { useRef } from 'react';
import { usePoll } from '@/hooks/use-poll';
import {
  type BuiltinPort,
  getBuiltinPorts,
  getDevices,
  getHostHints,
  getInterfaces,
  getLeases,
  getNeighbors,
  globalIpv6,
  isPrivateMac,
  localIpv4Subnets,
  type NetworkInterface,
  wan6Status,
} from '@/lib/api/network';
import { getSqmStatus, getStats, type Stats } from '@/lib/api/stats';
import { getBoard, getInfo, memoryInUse, type Board, type SystemInfo } from '@/lib/api/system';
import { getConfig, list, str } from '@/lib/api/uci';
import {
  apBand,
  apsOnRadio,
  bandOf,
  describeRate,
  generationOf,
  getAccessPoints,
  getWirelessStatus,
  stationSnr,
} from '@/lib/api/wireless';
import { snrOf } from '@/lib/snr';
import { sensorRadio, type SensorRadio } from '@/lib/temperature';
import { getMeshLinks } from '../clients/mesh';
import { deviceName } from '../clients/model';
import { directionsOf, type DirectionSummary, summarize } from '../sqm/cake';
import { wiredDevices } from './model';
import { type Port, portList, portsOf } from './ports';

export const POLL_MS = 2000;
export const HISTORY = 60; // samples: 2 minutes

/** How often Home asks for the wired devices (the neighbour table): they change slowly. */
const NEIGHBORS_MS = 30_000;
let neighborsCache: { at: number; value: Awaited<ReturnType<typeof getNeighbors>> | undefined } | undefined;

async function neighborsNow(): Promise<Awaited<ReturnType<typeof getNeighbors>> | undefined> {
  const now = Date.now();
  if (neighborsCache !== undefined && now - neighborsCache.at < NEIGHBORS_MS) return neighborsCache.value;
  try {
    const value = await getNeighbors();
    neighborsCache = { at: now, value };
    return value;
  } catch {
    return neighborsCache?.value;
  }
}

const BOARD_MS = 60_000;
let boardCache: { at: number; value: Promise<Board> } | undefined;
function boardNow(): Promise<Board> {
  const now = Date.now();
  if (boardCache !== undefined && now - boardCache.at < BOARD_MS) return boardCache.value;
  const value = getBoard().catch((err: unknown) => {
    boardCache = undefined;
    throw err;
  });
  boardCache = { at: now, value };
  return value;
}

const DHCP_MS = 30_000;
let dhcpCache: { at: number; value: Awaited<ReturnType<typeof getConfig>> } | undefined;
async function dhcpNow(): Promise<Awaited<ReturnType<typeof getConfig>>> {
  const now = Date.now();
  if (dhcpCache !== undefined && now - dhcpCache.at < DHCP_MS) return dhcpCache.value;
  try {
    const value = await getConfig('dhcp');
    dhcpCache = { at: now, value };
    return value;
  } catch {
    return dhcpCache?.value ?? [];
  }
}

/** The board's Ethernet ports: they don't change, so they're asked for once (undefined: the router can't say). */
let builtinPorts: Promise<BuiltinPort[] | undefined> | undefined;
function builtinPortsOnce(): Promise<BuiltinPort[] | undefined> {
  builtinPorts ??= getBuiltinPorts().catch(() => {
    builtinPorts = undefined;
    return undefined;
  });
  return builtinPorts;
}

export interface Sample {
  /** When it was taken, epoch seconds (this browser's clock). */
  t: number;
  cpu: number | undefined;
  memory: number;
  wanDown: number | undefined;
  wanUp: number | undefined;
  wifiDown: number | undefined;
  wifiUp: number | undefined;
  /** Devices online: on Wi-Fi, and wired when that's known. */
  devices: number;
}

export interface Radio {
  name: string;
  band: string | undefined;
  up: boolean;
  /** No network switched on: off by choice (Networks & radios), not down. */
  off: boolean;
  channel: number | undefined;
  htmode: string | undefined;
  txpower: number | undefined;
  noise: number | undefined;
  ssids: string[];
  clients: number;
  /** Traffic through its networks since the last sample, bit/s: to devices, and from them. */
  rateDown: number | undefined;
  rateUp: number | undefined;
}

export interface Client {
  mac: string;
  /** The name you gave it (All devices), else the one it sent, else one the router learned another way. */
  name: string | undefined;
  nameFrom: 'you' | 'device' | 'router' | undefined;
  /** It uses a private (made-up) MAC address. */
  privateMac: boolean;
  /** The newest Wi-Fi generation it's been seen using (7, 6, 5, 4; 0 for older). */
  generation: number | undefined;
  ip: string | undefined;
  /** The address reserved for it (it always gets this one). */
  reservedIp: string | undefined;
  ipv6: string[];
  band: string | undefined;
  ssid: string | undefined;
  signal: number | undefined;
  /** Signal-to-noise ratio, dB. */
  snr: number | undefined;
  /** Link rates in bit/s, as negotiated (not traffic). */
  rxRate: number | undefined;
  txRate: number | undefined;
  rxDescription: string | undefined;
  txDescription: string | undefined;
  /** Bytes since it joined: to it and from it. */
  txBytes: number | undefined;
  rxBytes: number | undefined;
  connectedSeconds: number | undefined;
  /** Its traffic since the last sample, bit/s: what it downloads (the router sends), and uploads. */
  down: number | undefined;
  up: number | undefined;
}

/** One direction of Smart Queue's shaping, with its rate since the last sample. */
export interface CakeDirection extends DirectionSummary {
  dev: string;
  download: boolean;
  /** bit/s */
  rate: number | undefined;
}

export interface Dashboard {
  board: Board;
  info: SystemInfo;
  stats: Stats;
  cpu: number | undefined;
  cores: number[];
  wan: NetworkInterface | undefined;
  wan6: NetworkInterface | undefined;
  lan: NetworkInterface | undefined;
  radios: Radio[];
  /** Hardware sensors remain present even for disabled radios. */
  sensorRadios: SensorRadio[];
  clients: Client[];
  /** Devices online on the LAN's cables (answering, and not on the Wi-Fi); undefined when the router can't say. */
  wired: number | undefined;
  /** The router's Ethernet ports: the WAN port first. */
  ports: Port[];
  /** Empty while Smart Queue isn't shaping. */
  cake: CakeDirection[];
  history: Sample[];
}

interface Counters {
  at: number;
  cpu: Stats['cpu'];
  bytes: Map<string, { rx: number; tx: number }>;
  /** bytes through each CAKE direction, by device */
  cake: Map<string, number>;
  /** bytes each Wi-Fi device has sent and received, by MAC */
  stations: Map<string, { tx: number | undefined; rx: number | undefined }>;
}

function cpuUse(prev: Stats['cpu'][number] | undefined, cur: Stats['cpu'][number]): number | undefined {
  if (prev === undefined) return undefined;
  const total = cur.total - prev.total;
  const idle = cur.idle - prev.idle;
  return total > 0 ? Math.max(0, Math.min(1, 1 - idle / total)) : undefined;
}

/** Two answers that arrive almost together (after a stalled poll) give no rate: over a near-zero interval it would be absurd. */
const MIN_RATE_SECONDS = 0.5;

function rate(prev: number | undefined, cur: number | undefined, seconds: number): number | undefined {
  if (prev === undefined || cur === undefined || seconds < MIN_RATE_SECONDS || cur < prev) return undefined;
  return ((cur - prev) * 8) / seconds;
}

function sum(values: readonly (number | undefined)[]): number | undefined {
  let total = 0;
  for (const v of values) {
    if (v === undefined) return undefined;
    total += v;
  }
  return total;
}

export function useDashboard(): ReturnType<typeof usePoll<Dashboard>> {
  const counters = useRef<Counters | undefined>(undefined);
  const history = useRef<Sample[]>([]);
  // The newest generation each client has used: a quiet one's rates fall back to older ones.
  const generations = useRef(new Map<string, number>());

  return usePoll(async (): Promise<Dashboard> => {
    const [board, info, stats, devices, interfaces, wireless, leases, hints, dhcp, sqm, neighbors, builtin] = await Promise.all([
      boardNow(),
      getInfo(),
      getStats(),
      getDevices(),
      getInterfaces(),
      getWirelessStatus(),
      getLeases().catch(() => []),
      getHostHints().catch(() => ({})),
      dhcpNow(),
      getSqmStatus().catch(() => undefined),
      // the wired devices online, as All devices counts them: a count that needn't
      // follow every 2 s sample, so it's asked for at most every NEIGHBORS_MS
      neighborsNow(),
      builtinPortsOnce(),
    ]);
    const now = performance.now();

    // Access points with their live details (a second batched request).
    const [live, mesh] = await Promise.all([getAccessPoints(wireless), getMeshLinks()]);

    // Rates since the previous sample.
    const prev = counters.current;
    const seconds = prev === undefined ? 0 : (now - prev.at) / 1000;
    const bytes = new Map(
      Object.entries(devices).flatMap(([dev, d]) =>
        d.statistics === undefined ? [] : [[dev, { rx: d.statistics.rx_bytes, tx: d.statistics.tx_bytes }] as const],
      ),
    );
    const rateOf = (dev: string | undefined, dir: 'rx' | 'tx'): number | undefined =>
      dev === undefined ? undefined : rate(prev?.bytes.get(dev)?.[dir], bytes.get(dev)?.[dir], seconds);

    const sensorRadios: SensorRadio[] = [];
    const radios: Radio[] = [];
    for (const [name, r] of Object.entries(wireless)) {
      const radio = sensorRadio(r);
      sensorRadios.push(radio);
      if (r.disabled === true) continue;
      // its own networks; a Multi-Link one's devices and traffic span bands, so they count under Clients, not here
      const { own: mine, mlo } = apsOnRadio(live, name);
      const iw = mine[0]?.info;
      const liveBand = bandOf(iw?.frequency);
      radio.band ??= liveBand;
      radios.push({
        name,
        // on when a network broadcasts: a radio with none on (a fresh install) is up all the same,
        // and a network hostapd couldn't start has no link
        up: r.up && [...mine, ...mlo].some((l) => devices[l.ifname]?.carrier === true),
        off: (r.interfaces ?? []).length === 0,
        band: liveBand ?? radio.band,
        channel: iw?.channel,
        htmode: iw?.htmode ?? r.config?.htmode,
        txpower: iw?.txpower,
        noise: iw?.noise,
        ssids: [...mine, ...mlo].flatMap((l) => (l.ssid !== undefined ? [l.ssid] : [])),
        clients: mine.reduce((n, l) => n + l.stations.length, 0),
        // an access point's tx is what its devices download
        rateDown: mine.length === 0 ? undefined : sum(mine.map((l) => rateOf(l.ifname, 'tx'))),
        rateUp: mine.length === 0 ? undefined : sum(mine.map((l) => rateOf(l.ifname, 'rx'))),
      });
    }

    // Names as All devices finds them.
    const leaseByMac = new Map(leases.map((l) => [l.macaddr.toLowerCase(), l]));
    const hintByMac = new Map(Object.entries(hints).map(([mac, h]) => [mac.toLowerCase(), h]));
    const hostByMac = new Map(
      dhcp.filter((s) => s['.type'] === 'host').flatMap((h) => list(h, 'mac').map((mac) => [mac.toLowerCase(), h] as const)),
    );
    const identity = (mac: string) => {
      const lease = leaseByMac.get(mac);
      const hint = hintByMac.get(mac);
      const host = hostByMac.get(mac);
      const name = deviceName(str(host, 'name'), lease?.hostname, hint?.name);
      return {
        mac,
        name,
        nameFrom:
          name === undefined
            ? undefined
            : str(host, 'name') !== undefined
              ? ('you' as const)
              : lease?.hostname !== undefined
                ? ('device' as const)
                : ('router' as const),
        privateMac: isPrivateMac(mac),
        ip: lease?.ipaddr ?? hint?.ipaddrs?.[0] ?? str(host, 'ip'),
        reservedIp: str(host, 'ip'),
        ipv6: globalIpv6(hint?.ip6addrs),
      };
    };
    const seen = new Map<string, number>();
    // One row per MAC. A client can appear on several radios (MLO / multi-AP);
    // keep the strongest link for display, but sum byte counters so Home rates
    // stay sane across polls when the winning radio changes.
    const byMac = new Map<string, Client>();
    for (const l of live) {
      for (const s of l.stations) {
        const mac = s.mac.toLowerCase();
        const generation = [generationOf(s.rx), generationOf(s.tx), generations.current.get(mac)].reduce<number | undefined>(
          (a, b) => (b === undefined ? a : Math.max(a ?? 0, b)),
          undefined,
        );
        if (generation !== undefined) seen.set(mac, generation);
        const link: Client = {
          ...identity(mac),
          generation,
          band: apBand(l, s),
          ssid: l.ssid,
          signal: s.signal_avg ?? s.signal,
          snr: stationSnr(s, l.info?.noise),
          rxRate: s.rx?.rate === undefined ? undefined : s.rx.rate * 1000,
          txRate: s.tx?.rate === undefined ? undefined : s.tx.rate * 1000,
          rxDescription: describeRate(s.rx),
          txDescription: describeRate(s.tx),
          txBytes: s.tx?.bytes,
          rxBytes: s.rx?.bytes,
          connectedSeconds: s.connected_time,
          down: undefined,
          up: undefined,
        };
        const held = byMac.get(mac);
        if (held === undefined) {
          byMac.set(mac, link);
          continue;
        }
        const stronger = (link.signal ?? -200) > (held.signal ?? -200);
        const sumBytes = (a: number | undefined, b: number | undefined): number | undefined =>
          a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0);
        byMac.set(mac, {
          ...(stronger ? link : held),
          txBytes: sumBytes(held.txBytes, link.txBytes),
          rxBytes: sumBytes(held.rxBytes, link.rxBytes),
          generation: [held.generation, link.generation].reduce<number | undefined>(
            (a, b) => (b === undefined ? a : Math.max(a ?? 0, b)),
            undefined,
          ),
        });
      }
    }
    for (const s of mesh) {
      const mac = s.mac.toLowerCase();
      if (byMac.has(mac)) continue;
      byMac.set(mac, {
        ...identity(mac),
        generation: undefined,
        band: s.band,
        ssid: s.ssid,
        signal: s.signal,
        snr: snrOf(s.signal, s.noise),
        rxRate: undefined,
        txRate: undefined,
        rxDescription: undefined,
        txDescription: undefined,
        txBytes: undefined,
        rxBytes: undefined,
        connectedSeconds: undefined,
        down: undefined,
        up: undefined,
      });
    }
    generations.current = seen;
    const uniqueClients = [...byMac.values()].map((c) => ({
      ...c,
      down: rate(prev?.stations.get(c.mac)?.tx, c.txBytes, seconds),
      up: rate(prev?.stations.get(c.mac)?.rx, c.rxBytes, seconds),
    }));
    uniqueClients.sort((a, b) => (b.signal ?? -200) - (a.signal ?? -200));

    const wan = interfaces.find((i) => i.interface === 'wan');
    const wan6 = wan6Status(interfaces);
    const lan = interfaces.find((i) => i.interface === 'lan');
    // in access point mode the main router answers on the LAN too: it isn't one of the devices
    const gateway = lan?.route?.find((r) => r.target === '0.0.0.0' && r.mask === 0)?.nexthop;
    const wired = wiredDevices(
      neighbors,
      localIpv4Subnets(interfaces),
      new Set(uniqueClients.map((c) => c.mac)),
      new Set(gateway === undefined ? [] : [gateway]),
    );

    const ports = portsOf(portList(builtin, devices, wan, board.board_name), devices, interfaces, rateOf);

    const cpuPrev = new Map(prev?.cpu.map((c) => [c.name, c]));
    const overall = stats.cpu.find((c) => c.name === 'cpu');
    const cpu = overall === undefined ? undefined : cpuUse(cpuPrev.get('cpu'), overall);
    const cores = stats.cpu.filter((c) => c.name !== 'cpu').map((c) => cpuUse(cpuPrev.get(c.name), c) ?? 0);
    const cake = directionsOf(sqm?.qdiscs ?? []).map((d): CakeDirection => {
      const summary = summarize(d);
      return { ...summary, dev: d.dev, download: d.download, rate: rate(prev?.cake.get(d.dev), summary.bytes, seconds) };
    });
    counters.current = {
      at: now,
      cpu: stats.cpu,
      bytes,
      cake: new Map(cake.map((c) => [c.dev, c.bytes])),
      stations: new Map(uniqueClients.map((c) => [c.mac, { tx: c.txBytes, rx: c.rxBytes }])),
    };

    const wanDev = wan?.l3_device ?? wan?.device;
    const memory = memoryInUse(info.memory) / info.memory.total;
    const sample: Sample = {
      t: Date.now() / 1000,
      cpu,
      memory,
      // The router's WAN rx is the household's download.
      wanDown: rateOf(wanDev, 'rx'),
      wanUp: rateOf(wanDev, 'tx'),
      // An access point's tx is what clients download.
      wifiDown: sum(live.map((ap) => rateOf(ap.ifname, 'tx'))),
      wifiUp: sum(live.map((ap) => rateOf(ap.ifname, 'rx'))),
      devices: uniqueClients.length + (wired ?? 0),
    };
    history.current = [...history.current, sample].slice(-HISTORY);

    // `pnpm dev` on the VM, which has no sensors: sample ones, so the Temperatures card shows (never in the built UI)
    if (import.meta.env.DEV && stats.temperatures.length === 0) {
      const { sampleTemperatures } = await import('@/dev/sample-sensors');
      const phys = sensorRadios.flatMap(({ phy, index }) =>
        phy === undefined ? [] : [index === undefined ? phy : phy + '.' + index],
      );
      stats.temperatures = sampleTemperatures(phys, wan?.device);
    }

    return {
      board,
      info,
      stats,
      cpu,
      cores,
      wan,
      wan6,
      lan,
      radios,
      sensorRadios,
      clients: uniqueClients,
      wired,
      ports,
      cake,
      history: history.current,
    };
  }, POLL_MS);
}
