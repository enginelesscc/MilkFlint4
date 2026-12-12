import { z } from 'zod';
import { getHostHints, getLeases } from '@/lib/api/network';
import {
  accessPointsOf,
  bandOf,
  generationOf,
  getIwinfo,
  getStations,
  getWirelessStatus,
  multiLinkBand,
  mloIfnames,
  ownApIfname,
} from '@/lib/api/wireless';
import { call } from '@/lib/ubus';
import { type ClientLinkAssessment, classifyClientLink, type ExplainedWifiEvent, explainWifiEvent } from './model';

export const ifaceSchema = z.object({
  name: z.string(),
  // radios: one, or several names for a Multi-Link (MLO) network (a list, from an older backend)
  device: z
    .union([z.string(), z.array(z.string())])
    .nullable()
    .transform((d) => (Array.isArray(d) ? d.join(' ') : d)),
  mlo: z.boolean().optional(),
  ssid: z.string(),
  disabled: z.boolean(),
  ieee80211r: z.boolean(),
  ieee80211k: z.boolean(),
  bss_transition: z.boolean(),
  mobility_domain: z.string().nullable(),
  ft_over_ds: z.boolean(),
});

const neighborSchema = z.object({
  bssid: z.string(),
  ssid: z.string().nullish(),
  freq: z.number().nullish(),
  signal: z.number().nullish(),
  load: z.number().nullish(),
  roam_events: z.number().nullish(),
});

const meshPeerSchema = z.object({
  id: z.string(),
  hostname: z.string().nullish(),
  mac: z.string().nullish(),
  signal: z.number().nullish(),
  metric: z.number().nullish(),
});

const statusSchema = z.object({
  wpad_full: z.boolean(),
  usteer_installed: z.boolean(),
  usteer_running: z.boolean(),
  ifaces: z.array(ifaceSchema),
  neighbors: z.array(neighborSchema),
  mesh: z.object({
    installed: z.boolean(),
    running: z.boolean(),
    auto_config: z.boolean(),
    portal_detect: z.string(),
    peers: z.array(meshPeerSchema),
  }),
  events: z.array(z.object({ raw: z.string(), source: z.string() })),
});

export interface HealthRadio {
  radio: string;
  band: string;
  up: boolean;
  disabled: boolean;
  retryFailed: boolean;
  channel: number | undefined;
  htmode: string | undefined;
  txpower: number | undefined;
  noise: number | undefined;
}

export interface HealthClient {
  mac: string;
  name: string | undefined;
  ip: string | undefined;
  ssid: string;
  band: string;
  ifname: string;
  signal: number | undefined;
  noise: number | undefined;
  txMbps: number | undefined;
  rxMbps: number | undefined;
  generation: number | undefined;
  connectedSeconds: number | undefined;
  inactiveMs: number | undefined;
  assessment: ClientLinkAssessment;
}

export interface WifiHealthData {
  backend: z.output<typeof statusSchema>;
  radios: HealthRadio[];
  clients: HealthClient[];
  events: ExplainedWifiEvent[];
}

export async function loadWifiHealth(): Promise<WifiHealthData> {
  const [backend, wireless, leases, hints] = await Promise.all([
    call('milkflint.wifi_health', 'status', {}, statusSchema),
    getWirelessStatus(),
    getLeases().catch(() => []),
    getHostHints().catch(() => ({})),
  ]);

  const byMac = new Map<string, { name: string | undefined; ip: string | undefined }>();
  for (const l of leases) {
    byMac.set(l.macaddr.toLowerCase(), { name: l.hostname !== '' ? l.hostname : undefined, ip: l.ipaddr });
  }
  for (const [mac, hint] of Object.entries(hints)) {
    const key = mac.toLowerCase();
    const prev = byMac.get(key);
    byMac.set(key, {
      name: prev?.name ?? (hint.name !== undefined && hint.name !== '' ? hint.name : undefined),
      ip: prev?.ip ?? hint.ipaddrs?.[0] ?? hint.ip6addrs?.[0],
    });
  }

  const bandLabel = (freq: number | undefined, cfgBand: string | undefined, fallback: string): string =>
    bandOf(freq) ?? (cfgBand === '2g' ? '2.4 GHz' : cfgBand === '5g' ? '5 GHz' : cfgBand === '6g' ? '6 GHz' : fallback);

  const radios: HealthRadio[] = [];
  const clients: HealthClient[] = [];

  // each access point once: a Multi-Link (MLO) one, listed under each radio it links, under the first of them
  const mlo = mloIfnames(wireless);
  const aps = accessPointsOf(wireless);

  await Promise.all(
    Object.entries(wireless).map(async ([radioName, radio]) => {
      const apIfaces = aps.filter((ap) => ap.radio === radioName);
      // the radio's channel from its own access point: an MLO one answers for one of its links only
      const ownIfname = ownApIfname(radio, mlo);
      const info = ownIfname !== undefined ? await getIwinfo(ownIfname).catch(() => undefined) : undefined;
      const band = bandLabel(info?.frequency, radio.config?.band, radioName);
      radios.push({
        radio: radioName,
        band,
        up: radio.up,
        disabled: radio.disabled === true,
        retryFailed: radio.retry_setup_failed === true,
        channel: info?.channel ?? (typeof radio.config?.channel === 'number' ? radio.config.channel : undefined),
        htmode: info?.htmode ?? radio.config?.htmode,
        txpower: info?.txpower,
        noise: info?.noise,
      });

      await Promise.all(
        apIfaces.map(async (iface) => {
          const ifname = iface.ifname;
          const stations = await getStations(ifname, iface.mlo).catch(() => []);
          for (const sta of stations) {
            const mac = sta.mac.toLowerCase();
            const known = byMac.get(mac);
            const signal = sta.signal ?? sta.signal_avg;
            const noise = sta.noise ?? info?.noise;
            const txRate = sta.tx?.rate;
            const rxRate = sta.rx?.rate;
            clients.push({
              mac,
              name: known?.name,
              ip: known?.ip,
              ssid: iface.ssid ?? info?.ssid ?? ifname,
              band: iface.mlo ? multiLinkBand(sta) : band,
              ifname,
              signal,
              noise,
              txMbps: txRate !== undefined ? Math.round(txRate / 1000) : undefined,
              rxMbps: rxRate !== undefined ? Math.round(rxRate / 1000) : undefined,
              generation: generationOf(sta.tx) ?? generationOf(sta.rx),
              connectedSeconds: sta.connected_time,
              inactiveMs: sta.inactive,
              assessment: classifyClientLink(signal, noise, txRate, rxRate),
            });
          }
        }),
      );
    }),
  );

  // Weakest clients first so problems surface immediately.
  const gradeOrder: Record<string, number> = { poor: 0, weak: 1, good: 2, strong: 3, unknown: 4 };
  clients.sort((a, b) => {
    const ga = gradeOrder[a.assessment.grade] ?? 9;
    const gb = gradeOrder[b.assessment.grade] ?? 9;
    if (ga !== gb) return ga - gb;
    return (a.signal ?? 0) - (b.signal ?? 0);
  });

  const events = backend.events.map((e) => explainWifiEvent(e.raw, e.source)).reverse();

  return { backend, radios, clients, events };
}
