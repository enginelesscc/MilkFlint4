import { tr } from '@/lib/i18n';
import { z } from 'zod';
import { applyUnchecked, bool, type Change, getConfig, type Section, stage, str } from '@/lib/api/uci';
import { call, exec } from '@/lib/ubus';
import { type Person, parsePeople } from '../device-control/model';
import { addIntercept, INTERCEPT_SECTIONS, type InterceptZone, interceptSection } from '../dns/intercept';
import { type GlobalFilterConfig, parseGlobalConfig, parseProfiles, type ProfileFilterConfig } from './model';

const readySchema = z.object({
  installed: z.boolean().optional(),
  enabled: z.boolean().optional(),
  state: z.string().nullable().optional(),
  answered: z.boolean().optional(),
  intercept: z.boolean().optional(),
  sync: z.object({ ok: z.boolean().optional(), disabled_lists: z.number().optional() }).nullish(),
});

const statusSchema = z.object({
  ready: readySchema.optional(),
  stats_today: z
    .object({
      queries: z.number(),
      blocked: z.number(),
    })
    .nullable()
    .optional(),
  person_ips: z.record(z.string(), z.array(z.string())).optional(),
});

const catalogSchema = z.object({
  groups: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
  services: z.array(z.object({ id: z.string(), name: z.string(), group_id: z.string() })).optional(),
  source: z.string().optional(),
});

const checkHostSchema = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
  domain: z.string().optional(),
  reason: z.string().optional(),
  rule: z.string().nullable().optional(),
  service_name: z.string().nullable().optional(),
});

const queryLogSchema = z.object({
  ok: z.boolean().optional(),
  items: z
    .array(
      z.object({
        time: z.string(),
        domain: z.string(),
        client_ip: z.string(),
        client_name: z.string(),
        person_id: z.string().nullable().optional(),
        reason: z.string(),
        rule: z.string().nullable().optional(),
        service_name: z.string().nullable().optional(),
      }),
    )
    .optional(),
});

const mutationSchema = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
});

const refreshSchema = z.object({
  ok: z.boolean(),
  updated: z.number().optional(),
  error: z.string().optional(),
});

export interface CatalogGroup {
  id: string;
  name: string;
}

export interface CatalogService {
  id: string;
  name: string;
  group_id: string;
}

export interface BlockedLogItem {
  time: string;
  domain: string;
  client_ip: string;
  client_name: string;
  person_id: string | null;
  reason: string;
  rule: string | null;
  service_name: string | null;
}

export interface CheckHostResult {
  ok: boolean;
  error?: string;
  domain?: string;
  reason?: string;
  rule?: string | null;
  service_name?: string | null;
}

export interface ContentFilteringData {
  global: GlobalFilterConfig;
  profiles: Map<string, ProfileFilterConfig>;
  people: Person[];
  milkflint: Section[];
  ready: {
    installed: boolean;
    enabled: boolean;
    state: string | null;
    answered: boolean;
    intercept: boolean;
    sync?: z.output<typeof readySchema>['sync'];
  };
  statsToday: { queries: number; blocked: number } | null;
  personIps: Record<string, string[]>;
  groups: CatalogGroup[];
  services: CatalogService[];
  interceptMissingZones: InterceptZone[];
}

export async function loadContentFiltering(): Promise<ContentFilteringData> {
  const [milkflint, firewall, st, cat] = await Promise.all([
    getConfig('milkflint'),
    getConfig('firewall'),
    call('milkflint.contentfilter', 'status', {}, statusSchema).catch(() => undefined),
    call('milkflint.contentfilter', 'catalog', {}, catalogSchema).catch(() => undefined),
  ]);

  const people = parsePeople(milkflint);
  const global = parseGlobalConfig(milkflint);
  const profiles = parseProfiles(milkflint);

  // Determine which inside zones do not yet have an active port-53 DNS intercept rule.
  const interceptZones: InterceptZone[] = [];
  for (const z of firewall) {
    if (z['.type'] !== 'zone') continue;
    const zname = str(z, 'name');
    if (zname === 'lan' || zname === 'guest' || zname === 'guest2' || zname === 'guest3' || zname === 'wg_in') {
      const secName = interceptSection(zname);
      const sec = firewall.find((r) => r['.name'] === secName && r['.type'] === 'redirect');
      const enabled = sec !== undefined && bool(sec, 'enabled', true);
      if (!enabled) interceptZones.push(zname);
    }
  }

  return {
    global,
    profiles,
    people,
    milkflint,
    ready: {
      installed: st?.ready?.installed ?? true,
      enabled: st?.ready?.enabled ?? false,
      state: st?.ready === undefined ? 'unavailable' : (st.ready.state ?? null),
      sync: st?.ready?.sync,
      answered: st?.ready?.answered ?? false,
      intercept: st?.ready?.intercept ?? interceptZones.length === 0,
    },
    statsToday: st?.stats_today ?? null,
    personIps: st?.person_ips ?? {},
    groups: cat?.groups ?? [],
    services: cat?.services ?? [],
    interceptMissingZones: interceptZones,
  };
}

export async function saveChangesAndSync(changes: Change[]): Promise<void> {
  if (changes.length > 0) {
    await stage(changes);
    await applyUnchecked();
  }
  await exec('milkflint.contentfilter', 'sync').catch(() => undefined);
}

export async function enableDnsIntercept(zones: readonly InterceptZone[]): Promise<void> {
  const firewall = await getConfig('firewall');
  const changes: Change[] = [];
  for (const z of zones) {
    const secName = interceptSection(z);
    if (!INTERCEPT_SECTIONS.includes(secName)) continue;
    const existing = firewall.find((r) => r['.name'] === secName);
    if (existing !== undefined) {
      changes.push({ op: 'set', config: 'firewall', section: secName, values: { enabled: '1' } });
    } else {
      changes.push(addIntercept(z));
    }
  }
  if (changes.length > 0) {
    await stage(changes);
    await applyUnchecked();
    await exec('milkflint.contentfilter', 'sync').catch(() => undefined);
  }
}

export async function checkHost(domain: string, personId?: string): Promise<CheckHostResult> {
  const parsed = await call(
    'milkflint.contentfilter',
    'check_host',
    {
      domain,
      ...(personId !== undefined && personId !== '' ? { person_id: personId } : {}),
    },
    checkHostSchema,
  );
  return {
    ok: parsed.ok,
    ...(parsed.error !== undefined ? { error: parsed.error } : {}),
    ...(parsed.domain !== undefined ? { domain: parsed.domain } : {}),
    ...(parsed.reason !== undefined ? { reason: parsed.reason } : {}),
    ...(parsed.rule !== undefined ? { rule: parsed.rule } : {}),
    ...(parsed.service_name !== undefined ? { service_name: parsed.service_name } : {}),
  };
}

export async function fetchBlockedLog(params?: {
  search?: string;
  personId?: string;
  limit?: number;
}): Promise<BlockedLogItem[]> {
  const parsed = await call(
    'milkflint.contentfilter',
    'querylog',
    {
      ...(params?.search !== undefined && params.search !== '' ? { search: params.search } : {}),
      ...(params?.personId !== undefined && params.personId !== '' ? { person_id: params.personId } : {}),
      limit: params?.limit ?? 60,
    },
    queryLogSchema,
  );
  if (parsed.ok === false || parsed.items === undefined) throw new Error('No query log');
  return parsed.items.map((x) => ({
    time: x.time,
    domain: x.domain,
    client_ip: x.client_ip,
    client_name: x.client_name,
    person_id: x.person_id ?? null,
    reason: x.reason,
    rule: x.rule ?? null,
    service_name: x.service_name ?? null,
  }));
}

export async function quickAllow(domain: string, personId?: string): Promise<void> {
  const parsed = await call(
    'milkflint.contentfilter',
    'quick_allow',
    {
      domain,
      ...(personId !== undefined && personId !== '' ? { person_id: personId } : {}),
    },
    mutationSchema,
  );
  if (!parsed.ok) throw new Error(parsed.error ?? tr('Could not allow domain.'));
}

export async function refreshLists(): Promise<{ updated: number }> {
  const parsed = await call('milkflint.contentfilter', 'refresh_lists', {}, refreshSchema);
  if (!parsed.ok) throw new Error(parsed.error ?? tr('List refresh failed.'));
  return { updated: parsed.updated ?? 0 };
}
