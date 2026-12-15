// Local station data comes from iwinfo. For other access points, join
// usteer's client list to its radio details using the full node ID.
import { z } from 'zod';
import { bandOf } from '@/lib/api/wireless';
import { call } from '@/lib/ubus';

const nodeClient = z
  .object({
    connected: z.union([z.boolean(), z.number()]).optional(),
    signal: z.number().optional(),
  })
  .loose();

const remoteNode = z
  .object({
    ssid: z.string().optional(),
    freq: z.number().optional(),
    noise: z.number().optional(),
  })
  .loose();

export interface MeshLink {
  mac: string;
  ssid: string | undefined;
  band: string | undefined;
  signal: number | undefined;
  /** The remote AP's noise, dBm, when it measured one. */
  noise: number | undefined;
  /** The other mesh node, as usteer names it: the address before "#iface". */
  node: string;
}

/** "10.232.85.2#hostapd.phy1-ap0" → "10.232.85.2". The whole id if it has no host. */
export function nodeLabel(id: string): string {
  const host = id.split('#')[0]?.trim() ?? '';
  return host === '' ? id : host;
}

/** ubus sends a negative dBm as a uint32. 0 means the AP did not measure it. */
export function signedDbm(n: number | undefined): number | undefined {
  if (n === undefined || !Number.isFinite(n)) return undefined;
  const v = n > 0x7fffffff ? n - 2 ** 32 : n;
  return v < 0 ? v : undefined;
}

function connected(v: boolean | number | undefined): boolean {
  return v === true || v === 1;
}

/**
 * Stations connected to a remote usteer AP, one per MAC (the strongest link).
 * `remote` is remote_info; a node missing from it is local and is left out.
 */
export function meshLinks(
  clients: Readonly<
    Record<string, Readonly<Record<string, { connected?: boolean | number | undefined; signal?: number | undefined }>>>
  >,
  remote: Readonly<Record<string, { ssid?: string | undefined; freq?: number | undefined; noise?: number | undefined }>>,
): MeshLink[] {
  const out: MeshLink[] = [];
  for (const [mac, nodes] of Object.entries(clients)) {
    const key = mac.trim().toLowerCase();
    if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(key)) continue;
    let best: MeshLink | undefined;
    for (const [node, info] of Object.entries(nodes)) {
      const ap = remote[node];
      if (ap === undefined || !connected(info.connected)) continue;
      const noise = signedDbm(ap.noise);
      const link: MeshLink = {
        mac: key,
        ssid: ap.ssid === '' ? undefined : ap.ssid,
        band: bandOf(ap.freq),
        signal: signedDbm(info.signal),
        noise,
        node: nodeLabel(node),
      };
      if (best === undefined || (link.signal ?? -200) > (best.signal ?? -200)) best = link;
    }
    if (best !== undefined) out.push(best);
  }
  return out;
}

/** Remote mesh stations, or none when usteer is not running. */
export function getMeshLinks(): Promise<MeshLink[]> {
  return Promise.all([
    call('usteer', 'get_clients', {}, z.record(z.string(), z.record(z.string(), nodeClient))).catch(() => ({})),
    call('usteer', 'remote_info', {}, z.record(z.string(), remoteNode)).catch(() => ({})),
  ]).then(([clients, remote]) => meshLinks(clients, remote));
}
