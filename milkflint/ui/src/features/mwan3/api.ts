import { tr } from '@/lib/i18n';
import { z } from 'zod';
import { getConfig, type Section } from '@/lib/api/uci';
import { call, UbusError, UbusStatus } from '@/lib/ubus';

const trackIpSchema = z.object({
  ip: z.string(),
  status: z.string(),
  latency: z.number().optional(),
  packetloss: z.number().optional(),
});

const interfaceStatusSchema = z.object({
  age: z.number().optional(),
  online: z.number().optional(),
  offline: z.number().optional(),
  uptime: z.number().optional(),
  score: z.number().optional(),
  lost: z.number().optional(),
  turn: z.number().optional(),
  status: z.string(),
  enabled: z.boolean(),
  running: z.boolean(),
  tracking: z.string(),
  up: z.boolean(),
  track_ip: z.array(trackIpSchema).default([]),
});

const policyEntrySchema = z.object({
  interface: z.string(),
  percent: z.number(),
});

const statusReplySchema = z.object({
  interfaces: z.record(z.string(), interfaceStatusSchema).default({}),
  connected: z
    .object({
      ipv4: z.array(z.string()).default([]),
      ipv6: z.array(z.string()).default([]),
    })
    .default({ ipv4: [], ipv6: [] }),
  policies: z
    .object({
      ipv4: z.record(z.string(), z.array(policyEntrySchema)).default({}),
      ipv6: z.record(z.string(), z.array(policyEntrySchema)).default({}),
    })
    .default({ ipv4: {}, ipv6: {} }),
});

const serviceStateSchema = z.object({
  installed: z.boolean(),
  enabled: z.boolean(),
  running: z.boolean(),
});

const controlReplySchema = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
});

export type Mwan3ServiceState = z.infer<typeof serviceStateSchema>;
export type Mwan3StatusReply = z.infer<typeof statusReplySchema>;
export type Mwan3InterfaceLive = z.infer<typeof interfaceStatusSchema>;
export type Mwan3ControlAction = 'enable' | 'disable' | 'start' | 'stop' | 'restart';

export interface Mwan3Data {
  sections: readonly Section[];
  networkInterfaces: readonly string[];
  service: Mwan3ServiceState;
  status: Mwan3StatusReply | undefined;
}

const EMPTY_SERVICE: Mwan3ServiceState = {
  installed: false,
  enabled: false,
  running: false,
};

async function readMwan3Config(): Promise<readonly Section[]> {
  try {
    return await getConfig('mwan3');
  } catch (err) {
    if (err instanceof UbusError && err.code === UbusStatus.notFound) return [];
    throw err;
  }
}

async function readMwan3Service(): Promise<Mwan3ServiceState> {
  try {
    return await call('milkflint.mwan3', 'service', {}, serviceStateSchema);
  } catch (err) {
    if (err instanceof UbusError && (err.code === UbusStatus.notFound || err.code === UbusStatus.methodNotFound)) {
      return EMPTY_SERVICE;
    }
    throw err;
  }
}

async function readMwan3Status(): Promise<Mwan3StatusReply | undefined> {
  try {
    return await call('mwan3', 'status', {}, statusReplySchema);
  } catch (err) {
    if (
      err instanceof UbusError &&
      (err.code === UbusStatus.notFound || err.code === UbusStatus.invalidArgument || err.code === UbusStatus.methodNotFound)
    ) {
      return undefined;
    }
    // Keep the configuration editable when a different mwan3 version
    // returns status fields this page does not recognise.
    if (err instanceof z.ZodError) return undefined;
    throw err;
  }
}

export async function loadMwan3Data(): Promise<Mwan3Data> {
  const [sections, netSections, service, status] = await Promise.all([
    readMwan3Config(),
    getConfig('network'),
    readMwan3Service(),
    readMwan3Status(),
  ]);
  const networkInterfaces = netSections
    .filter((s) => s['.type'] === 'interface' && s['.name'] !== 'loopback')
    .map((s) => s['.name'])
    .sort((a, b) => a.localeCompare(b));
  return { sections, networkInterfaces, service, status };
}

export async function controlMwan3(action: Mwan3ControlAction): Promise<void> {
  const r = await call('milkflint.mwan3', 'control', { action }, controlReplySchema);
  if (!r.ok) {
    throw new Error(r.error ?? tr('Failed to {0} Multi-WAN.', action));
  }
}
