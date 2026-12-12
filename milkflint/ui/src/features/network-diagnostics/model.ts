import { tr } from '@/lib/i18n';
export type DiagnosticTool = 'ping' | 'trace' | 'dns' | 'route';
export type AddressFamily = 'auto' | 'ipv4' | 'ipv6';

export interface PingSummary {
  sent: number;
  received: number;
  lossPercent: number;
  minMs: number | undefined;
  avgMs: number | undefined;
  maxMs: number | undefined;
}

export interface TraceHop {
  hop: number;
  host: string | undefined;
  ip: string | undefined;
  rttMs: number | undefined;
  timedOut: boolean;
  raw: string;
}

export interface RouteEntry {
  destination: string;
  via: string | undefined;
  dev: string | undefined;
  src: string | undefined;
  raw: string;
}

export function isIpv4Address(value: string): boolean {
  const parts = value.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255);
}

export function isIpv6Address(value: string): boolean {
  if (!value.includes(':') || value.length > 45) return false;
  if (!/^[0-9A-Fa-f:]+$/.test(value) || value.includes(':::')) return false;
  return value.split('::').length <= 2;
}

export function isHostname(value: string): boolean {
  if (value.length < 1 || value.length > 253) return false;
  if (value.startsWith('-') || value.startsWith('.') || value.includes('..')) return false;
  const trimmed = value.endsWith('.') ? value.slice(0, -1) : value;
  if (trimmed.length === 0) return false;
  const labels = trimmed.split('.');
  const tld = labels.at(-1) ?? '';
  if (/^\d+$/.test(tld)) return false;
  return labels.every(
    (label) => label.length >= 1 && label.length <= 63 && /^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label),
  );
}

export function validateTarget(raw: string, family: AddressFamily = 'auto'): string | undefined {
  const target = raw.trim();
  if (target === '') return tr('Enter a host name or IP address.');
  if (target.length > 253) return tr('Target must be 253 characters or fewer.');
  if (target.startsWith('-')) return tr('Host names and addresses cannot start with a dash.');

  const v4 = isIpv4Address(target);
  const v6 = isIpv6Address(target);
  if (!v4 && !v6 && !isHostname(target)) {
    return tr('Enter a valid host name, IPv4 address, or IPv6 address.');
  }
  if (family === 'ipv4' && v6) return tr('This address is IPv6, while IPv4 only is selected.');
  if (family === 'ipv6' && v4) return tr('This address is IPv4, while IPv6 only is selected.');
  return undefined;
}

export function parsePingOutput(output: string): PingSummary | undefined {
  const stats =
    /(\d+)\s+packets transmitted,\s+(\d+)\s+(?:packets\s+)?received(?:,\s+\d+\s+duplicates)?,\s+(\d+(?:\.\d+)?)%\s+packet loss/i.exec(
      output,
    );
  if (stats === null) return undefined;
  const sent = Number(stats[1]);
  const received = Number(stats[2]);
  const lossPercent = Number(stats[3]);
  const rtt = /round-trip min\/avg\/max\s*=\s*([0-9.]+)\/([0-9.]+)\/([0-9.]+)\s*ms/i.exec(output);
  const iputils = /rtt min\/avg\/max(?:\/mdev)?\s*=\s*([0-9.]+)\/([0-9.]+)\/([0-9.]+)/i.exec(output);
  const times = rtt ?? iputils;
  return {
    sent,
    received,
    lossPercent,
    minMs: times === null ? undefined : Number(times[1]),
    avgMs: times === null ? undefined : Number(times[2]),
    maxMs: times === null ? undefined : Number(times[3]),
  };
}

export function parseTracerouteOutput(output: string): TraceHop[] {
  const hops: TraceHop[] = [];
  for (const rawLine of output.split('\n')) {
    const line = rawLine.trim();
    const hopMatch = /^(\d+)\s+(.+)$/.exec(line);
    if (hopMatch === null) continue;
    const hop = Number(hopMatch[1]);
    const rest = hopMatch[2] ?? '';
    if (/^\*(\s+\*)*$/.test(rest)) {
      hops.push({ hop, host: undefined, ip: undefined, rttMs: undefined, timedOut: true, raw: line });
      continue;
    }
    const rttMatch = /([0-9.]+)\s*ms/i.exec(rest);
    const parenMatch = /^(\S+)\s+\(([^)]+)\)/.exec(rest);
    const bareIpMatch = /^([0-9a-fA-F:.]+)\s/.exec(rest);
    const host = parenMatch?.[1];
    const ip = parenMatch?.[2] ?? bareIpMatch?.[1];
    hops.push({
      hop,
      host: host !== undefined && host !== ip ? host : undefined,
      ip,
      rttMs: rttMatch === null ? undefined : Number(rttMatch[1]),
      timedOut: false,
      raw: line,
    });
  }
  return hops;
}

export function parseRouteGetOutput(output: string): RouteEntry[] {
  const entries: RouteEntry[] = [];
  for (const rawLine of output.split('\n')) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('cache')) continue;
    const destination = line.split(/\s+/)[0] ?? line;
    const via = /\bvia\s+(\S+)/.exec(line)?.[1];
    const dev = /\bdev\s+(\S+)/.exec(line)?.[1];
    const src = /\bsrc\s+(\S+)/.exec(line)?.[1];
    entries.push({ destination, via, dev, src, raw: line });
  }
  return entries;
}

export function neighborStateTone(state: string): 'success' | 'warning' | 'destructive' | 'secondary' {
  const s = state.toLowerCase();
  if (s === 'reachable' || s === 'permanent') return 'success';
  if (s === 'delay' || s === 'probe' || s === 'stale') return 'warning';
  if (s === 'failed' || s === 'incomplete') return 'destructive';
  return 'secondary';
}
