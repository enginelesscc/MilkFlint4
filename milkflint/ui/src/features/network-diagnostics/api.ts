import { z } from 'zod';
import { getHostHints, getLeases } from '@/lib/api/network';
import { call } from '@/lib/ubus';
import type { AddressFamily, DiagnosticTool } from './model';

const dnsRecordsSchema = z.object({
  A: z.array(z.string()).optional(),
  AAAA: z.array(z.string()).optional(),
  CNAME: z.array(z.string()).optional(),
  MX: z.array(z.union([z.string(), z.tuple([z.number(), z.string()]).transform(([p, h]) => `${String(p)} ${h}`)])).optional(),
  TXT: z.array(z.string()).optional(),
  NS: z.array(z.string()).optional(),
});

const runReplySchema = z.object({
  output: z.string().optional(),
  error: z.string().optional(),
  truncated: z.boolean().optional(),
  timed_out: z.boolean().optional(),
  exit_code: z.number().optional(),
  duration_ms: z.number().optional(),
  tool: z.string().optional(),
  target: z.string().optional(),
  family: z.string().optional(),
  records: dnsRecordsSchema.nullable().optional(),
  resolved: z.array(z.string()).optional(),
});

export type DiagnosticRunResult = z.output<typeof runReplySchema>;

const pingCheckSchema = z.object({
  target: z.string(),
  ok: z.boolean(),
  rtt_ms: z.number().nullable(),
});

const dnsCheckSchema = z.object({
  host: z.string(),
  ok: z.boolean(),
  rtt_ms: z.number().nullable(),
  addresses: z.array(z.string()),
});

const neighborSchema = z.object({
  ip: z.string(),
  mac: z.string().nullable(),
  dev: z.string(),
  family: z.enum(['ipv4', 'ipv6']),
  state: z.string(),
});

const overviewSchema = z.object({
  mode: z.string(),
  wan: z.object({
    iface: z.string(),
    up: z.boolean(),
    proto: z.string().nullable(),
    device: z.string().nullable(),
    ipv4: z.string().nullable(),
    ipv6: z.string().nullable(),
    gateway4: z.string().nullable(),
    gateway6: z.string().nullable(),
    uptime: z.number().nullable(),
  }),
  dns_servers: z.array(z.string()),
  checks: z.object({
    gateway: pingCheckSchema.nullable(),
    internet: pingCheckSchema.nullable(),
    dns: dnsCheckSchema,
  }),
  neighbors: z.array(neighborSchema),
  routes: z.object({
    ipv4: z.array(z.string()),
    ipv6: z.array(z.string()),
  }),
});

export interface NeighborRow extends z.output<typeof neighborSchema> {
  hostname: string | undefined;
}

export interface DiagnosticsOverview extends Omit<z.output<typeof overviewSchema>, 'neighbors'> {
  neighbors: NeighborRow[];
}

export async function runDiagnostic(tool: DiagnosticTool, target: string, family: AddressFamily): Promise<DiagnosticRunResult> {
  return call('milkflint.diagnostics', 'run', { tool, target: target.trim(), family }, runReplySchema);
}

export async function loadDiagnosticsOverview(): Promise<DiagnosticsOverview> {
  const [ov, leases, hints] = await Promise.all([
    call('milkflint.diagnostics', 'overview', {}, overviewSchema),
    getLeases().catch(() => []),
    getHostHints().catch(() => ({})),
  ]);

  const byIp = new Map<string, string>();
  const byMac = new Map<string, string>();
  for (const l of leases) {
    if (l.hostname !== undefined && l.hostname !== '') {
      if (l.ipaddr !== undefined && l.ipaddr !== '') byIp.set(l.ipaddr, l.hostname);
      byMac.set(l.macaddr.toLowerCase(), l.hostname);
    }
  }
  for (const [mac, hint] of Object.entries(hints)) {
    if (hint.name !== undefined && hint.name !== '') {
      byMac.set(mac.toLowerCase(), hint.name);
      for (const ip of [...(hint.ipaddrs ?? []), ...(hint.ip6addrs ?? [])]) byIp.set(ip, hint.name);
    }
  }

  return {
    ...ov,
    neighbors: ov.neighbors.map((n) => ({
      ...n,
      hostname: byIp.get(n.ip) ?? (n.mac !== null ? byMac.get(n.mac.toLowerCase()) : undefined),
    })),
  };
}
