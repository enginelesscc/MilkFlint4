import { tr } from '@/lib/i18n';
import { z } from 'zod';
import { call } from '@/lib/ubus';

const instanceSchema = z
  .object({
    instance: z.string(),
    provider: z.string().nullable().optional(),
    account: z.string().nullable().optional(),
    account_label: z.string().nullable().optional(),
    state: z.string(),
    enabled: z.boolean().optional(),
    configured: z.boolean().optional(),
    runnable: z.boolean().optional(),
    gateway: z.string().nullable().optional(),
    endpoint: z.string().nullable().optional(),
    latest_handshake_seconds: z.number().nullable().optional(),
    action_required: z.string().nullable().optional(),
    account_pending: z.string().nullable().optional(),
    routing: z
      .object({
        mode: z.string().optional(),
        source_networks: z.array(z.string()).optional(),
        killswitch: z.boolean().optional(),
        ipv6_block: z.boolean().optional(),
      })
      .loose()
      .optional(),
  })
  .loose();

export type BurrowInstance = z.output<typeof instanceSchema>;

const settingsSchema = z.object({
  instance: z.string(),
  account: z.string().nullable(),
  source_networks: z.array(z.string()),
  locations: z.array(z.string()),
  entry_locations: z.array(z.string()),
  routing_table: z.string().nullable(),
  mtu: z.number().nullable(),
  hop_mode: z.string().nullable(),
  country_code: z.string().nullable(),
  city_code: z.string().nullable(),
  exit_mode: z.string(),
  fixed_server: z.string(),
  entry_mode: z.string(),
  entry_fixed_server: z.string(),
  rotation_enabled: z.boolean(),
  rotation_mode: z.string(),
  rotation_interval: z.number(),
  rotation_time: z.string(),
  watchdog: z.boolean(),
  verify_timeout: z.number(),
  max_retries: z.number(),
  auto_routing: z.boolean(),
  killswitch: z.boolean(),
  ipv6_mode: z.string(),
  require_ipv6: z.boolean(),
  vpn_dns: z.string(),
});

export type BurrowSettings = z.output<typeof settingsSchema>;

const providerSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    unavailable: z.boolean().optional(),
    problems: z.array(z.string()).optional(),
    capabilities: z
      .object({
        login: z.string(),
        options: z.array(z.record(z.string(), z.unknown())).optional(),
        hop_modes: z.array(z.record(z.string(), z.unknown())).optional(),
      })
      .loose()
      .optional(),
  })
  .loose();

export type BurrowProvider = z.output<typeof providerSchema>;

const accountSchema = z
  .object({
    id: z.string(),
    label: z.string().nullable().optional(),
    provider: z.string(),
    provider_name: z.string().nullable().optional(),
    available: z.boolean(),
    held: z.boolean().optional(),
    instances: z.array(z.string()).optional(),
    login: z.string().nullable().optional(),
    reason: z.string().optional(),
  })
  .loose();

export type BurrowAccount = z.output<typeof accountSchema>;

const loginResponseSchema = z
  .object({
    ok: z.boolean().optional(),
    error: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
    next: z
      .object({
        step: z.string(),
        data: z.record(z.string(), z.unknown()).optional(),
      })
      .optional(),
    data: z.record(z.string(), z.unknown()).optional(),
  })
  .loose();

export type BurrowLoginResponse = z.output<typeof loginResponseSchema>;

export async function getBurrowProviders(): Promise<BurrowProvider[]> {
  return (await call('burrow', 'providers', {}, z.object({ providers: z.array(providerSchema) }))).providers;
}

export async function getBurrowAccounts(): Promise<BurrowAccount[]> {
  return (await call('burrow', 'accounts', {}, z.object({ accounts: z.array(accountSchema) }))).accounts;
}

export async function getBurrowSession(account: string): Promise<Record<string, unknown>> {
  return await call('burrow', 'session_state', { account }, z.record(z.string(), z.unknown()));
}

const replySchema = z
  .object({
    ok: z.boolean().optional(),
    error: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
  })
  .loose();

export function burrowError(res: { ok?: boolean | undefined; error?: unknown }): string | undefined {
  if (res.error === undefined && res.ok !== false) return undefined;
  if (typeof res.error === 'string' && res.error !== '') return res.error;
  if (typeof res.error === 'object' && res.error !== null && 'message' in res.error && typeof res.error.message === 'string') {
    return res.error.message;
  }
  return tr('Burrow rejected the request.');
}

async function execBurrow(method: string, params: Record<string, unknown> = {}): Promise<void> {
  const res = await call('burrow', method, params, replySchema);
  const err = burrowError(res);
  if (err !== undefined) throw new Error(err);
}

export function createBurrowAccount(provider: string, label: string): Promise<void> {
  return execBurrow('create_account', { provider, label });
}

export function deleteBurrowAccount(account: string): Promise<void> {
  return execBurrow('delete_account', { account });
}

export function renameBurrowAccount(account: string, label: string): Promise<void> {
  return execBurrow('rename_account', { account, label });
}

export function loginBurrowAccount(account: string, payload: Record<string, string>): Promise<BurrowLoginResponse> {
  return call('burrow', 'login', { account, payload }, loginResponseSchema);
}

export function logoutBurrowAccount(account: string): Promise<void> {
  return execBurrow('logout', { account });
}

export function createBurrowInstance(instance: string, account: string): Promise<void> {
  return execBurrow('create_instance', { instance, account });
}

export function deleteBurrowInstance(instance: string): Promise<void> {
  return execBurrow('delete_instance', { instance });
}

export async function getBurrowInstances(): Promise<BurrowInstance[]> {
  return (await call('burrow', 'instances', {}, z.object({ instances: z.array(instanceSchema) }))).instances;
}

export async function getBurrowInstanceSettings(instance: string): Promise<BurrowSettings> {
  return (await call('burrow', 'instance_settings', { instance }, z.object({ settings: settingsSchema }))).settings;
}

export function setBurrowInstanceSettings(
  instance: string,
  values: Partial<Omit<BurrowSettings, 'instance' | 'account'>>,
): Promise<void> {
  const allowed = new Set([
    'source_networks',
    'locations',
    'entry_locations',
    'routing_table',
    'mtu',
    'hop_mode',
    'country_code',
    'city_code',
    'exit_mode',
    'fixed_server',
    'entry_mode',
    'entry_fixed_server',
    'rotation_enabled',
    'rotation_mode',
    'rotation_interval',
    'rotation_time',
    'watchdog',
    'verify_timeout',
    'max_retries',
    'auto_routing',
    'killswitch',
    'ipv6_mode',
    'require_ipv6',
    'vpn_dns',
  ]);
  const normalized = Object.fromEntries(Object.entries(values).filter(([key]) => allowed.has(key))) as Partial<
    Omit<BurrowSettings, 'instance' | 'account'>
  >;
  for (const key of ['routing_table', 'country_code', 'city_code'] as const) {
    if (normalized[key] === null) normalized[key] = '';
  }
  return execBurrow('set_instance_settings', { instance, values: normalized });
}

export function connectBurrowInstance(instance: string): Promise<void> {
  return execBurrow('apply_start', { instance });
}

export function disconnectBurrowInstance(instance: string): Promise<void> {
  return execBurrow('disconnect', { instance });
}

export function rotateBurrowInstance(instance: string): Promise<void> {
  return execBurrow('rotate_now', { instance });
}

export function renewBurrowKey(instance: string): Promise<void> {
  return execBurrow('key_renew', { instance });
}
