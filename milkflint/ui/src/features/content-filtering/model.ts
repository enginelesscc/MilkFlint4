import { tr } from '@/lib/i18n';
import { bool, type Change, list, type Section, str } from '@/lib/api/uci';
import { type Day, DAYS } from '../device-control/model';

export const CF_SECTION = 'contentfilter';
export const CF_PROFILE_TYPE = 'cf_profile';
export const CF_SECTION_TYPE = 'contentfilter';

export type ProtectionPreset = 'off' | 'safe' | 'family' | 'strict' | 'custom';
export type EnforceScope = 'all' | 'profiles';

export interface SafeSearchEngine {
  readonly id: 'google' | 'youtube' | 'bing' | 'duckduckgo' | 'pixabay' | 'yandex';
  readonly label: string;
}

export const SAFESEARCH_ENGINES: readonly SafeSearchEngine[] = [
  { id: 'google', label: 'Google' },
  {
    id: 'youtube',
    get label(): string {
      return tr('YouTube Restricted Mode');
    },
  },
  { id: 'bing', label: 'Bing' },
  { id: 'duckduckgo', label: 'DuckDuckGo' },
  { id: 'pixabay', label: 'Pixabay' },
  { id: 'yandex', label: 'Yandex' },
] as const;

export interface FilterCategory {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly services: readonly string[];
}

export const FILTER_CATEGORIES: readonly FilterCategory[] = [
  {
    id: 'social',
    get label(): string {
      return tr('Social media');
    },
    get hint(): string {
      return tr('TikTok, Instagram, Facebook, Snapchat, X, Reddit and Pinterest.');
    },
    services: [
      'facebook',
      'instagram',
      'tiktok',
      'snapchat',
      'twitter',
      'reddit',
      'pinterest',
      'linkedin',
      'mastodon',
      'bluesky',
      'threads',
      'tumblr',
      'vk',
      'weibo',
    ],
  },
  {
    id: 'games',
    get label(): string {
      return tr('Games');
    },
    get hint(): string {
      return tr('Roblox, Steam, Epic Games, Minecraft, PlayStation, Xbox Live and Nintendo.');
    },
    services: [
      'roblox',
      'steam',
      'epic_games',
      'minecraft',
      'leagueoflegends',
      'blizzard_entertainment',
      'ea',
      'nintendo',
      'playstation',
      'xboxlive',
      'riot_games',
      'rockstar_games',
      'ubisoft',
      'activision_blizzard',
      'gog',
    ],
  },
  {
    id: 'entertainment',
    get label(): string {
      return tr('Streaming & video');
    },
    get hint(): string {
      return tr('YouTube, Netflix, Twitch, Disney+, Hulu, Prime Video and Spotify.');
    },
    services: [
      'youtube',
      'netflix',
      'twitch',
      'disneyplus',
      'hulu',
      'prime_video',
      'spotify',
      'apple_tv_plus',
      'crunchyroll',
      'hbomax',
      'paramount_plus',
      'peacock_tv',
      'vimeo',
      'dailymotion',
    ],
  },
  {
    id: 'shopping',
    get label(): string {
      return tr('Shopping');
    },
    get hint(): string {
      return tr('Amazon, eBay, Temu, AliExpress, Shein and major retail stores.');
    },
    services: ['amazon', 'ebay', 'aliexpress', 'temu', 'shein', 'walmart', 'target', 'bestbuy', 'etsy'],
  },
  {
    id: 'gambling',
    get label(): string {
      return tr('Gambling apps');
    },
    get hint(): string {
      return tr('Online sportsbooks, poker and betting platforms.');
    },
    services: ['bet365', 'betfair', 'betway', 'draftkings', 'fanduel', 'pokerstars', '888'],
  },
  {
    id: 'messaging',
    get label(): string {
      return tr('Chat & messaging');
    },
    get hint(): string {
      return tr('Discord, WhatsApp, Telegram, Signal and Viber.');
    },
    services: ['discord', 'whatsapp', 'telegram', 'signal', 'skype', 'viber', 'wechat', 'line', 'kakaotalk'],
  },
  {
    id: 'dating',
    label: 'Dating',
    get hint(): string {
      return tr('Tinder, Bumble, Hinge and dating platforms.');
    },
    services: ['tinder', 'bumble', 'hinge', 'okcupid', 'match', 'badoo', 'grindr'],
  },
] as const;

export interface CuratedListSpec {
  readonly id: 'adult' | 'gambling' | 'malware' | 'ads' | 'doh_bypass';
  readonly label: string;
  readonly hint: string;
}

export const CURATED_BLOCKLISTS: readonly CuratedListSpec[] = [
  {
    id: 'adult',
    get label(): string {
      return tr('Adult & NSFW domains');
    },
    get hint(): string {
      return tr('HaGeZi NSFW blocks sites with adult content.');
    },
  },
  {
    id: 'gambling',
    get label(): string {
      return tr('Gambling domains');
    },
    get hint(): string {
      return tr('HaGeZi Gambling Mini blocks online casinos and betting sites.');
    },
  },
  {
    id: 'malware',
    get label(): string {
      return tr('Malware & phishing');
    },
    get hint(): string {
      return tr('HaGeZi Threat Intelligence Mini blocks known malware and phishing sites.');
    },
  },
  {
    id: 'ads',
    get label(): string {
      return tr('Ads, trackers & telemetry');
    },
    get hint(): string {
      return tr('HaGeZi Pro Mini blocks ads, trackers and device telemetry.');
    },
  },
  {
    id: 'doh_bypass',
    get label(): string {
      return tr('Public DoH & proxy bypass');
    },
    get hint(): string {
      return tr('HaGeZi DoH/VPN/Proxy Bypass blocks domains used by encrypted DNS services, VPNs and proxies.');
    },
  },
] as const;

export interface AllowSchedule {
  enabled: boolean;
  days: Day[];
  /** HH:MM when selected categories/apps become temporarily allowed (e.g. 16:00). */
  start: string;
  /** HH:MM when blocking resumes again (same day, strictly after start). */
  stop: string;
}

export interface GlobalFilterConfig {
  enabled: boolean;
  preset: ProtectionPreset;
  adult: boolean;
  malware: boolean;
  ads: boolean;
  safeSearch: boolean;
  safeSearchEngines: string[];
  categories: string[];
  services: string[];
  blockDomains: string[];
  allowDomains: string[];
  lists: string[];
  schedule: AllowSchedule;
  blockDot: boolean;
  blockDoh: boolean;
  blockPrivateRelay: boolean;
  enforceScope: EnforceScope;
}

export interface ProfileFilterConfig {
  personId: string;
  enabled: boolean;
  preset: ProtectionPreset;
  adult: boolean;
  malware: boolean;
  ads: boolean;
  safeSearch: boolean;
  safeSearchEngines: string[];
  categories: string[];
  services: string[];
  blockDomains: string[];
  allowDomains: string[];
  schedule: AllowSchedule;
}

export const DEFAULT_GLOBAL_CONFIG: GlobalFilterConfig = {
  enabled: false,
  preset: 'off',
  adult: false,
  malware: true,
  ads: false,
  safeSearch: false,
  safeSearchEngines: [],
  categories: [],
  services: [],
  blockDomains: [],
  allowDomains: [],
  lists: [],
  schedule: { enabled: false, days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], start: '18:00', stop: '20:00' },
  blockDot: false,
  blockDoh: false,
  blockPrivateRelay: false,
  enforceScope: 'all',
};

export function defaultProfileConfig(personId: string): ProfileFilterConfig {
  return {
    personId,
    enabled: false,
    preset: 'off',
    adult: true,
    malware: true,
    ads: true,
    safeSearch: true,
    safeSearchEngines: [],
    categories: ['gambling'],
    services: [],
    blockDomains: [],
    allowDomains: [],
    schedule: { enabled: false, days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], start: '18:00', stop: '20:00' },
  };
}

export const PRESET_DESCRIPTIONS: Record<
  Exclude<ProtectionPreset, 'custom'>,
  { readonly label: string; readonly hint: string }
> = {
  off: {
    get label(): string {
      return tr('Off');
    },
    get hint(): string {
      return tr('Do not apply MilkFlint content filtering rules.');
    },
  },
  safe: {
    get label(): string {
      return tr('Safe');
    },
    get hint(): string {
      return tr('Blocks malware, phishing, ads and known gambling apps.');
    },
  },
  family: {
    get label(): string {
      return tr('Family');
    },
    get hint(): string {
      return tr(
        'Adds adult and dating filters, SafeSearch and YouTube Restricted Mode. Also limits encrypted DNS and Private Relay.',
      );
    },
  },
  strict: {
    get label(): string {
      return tr('Strict');
    },
    get hint(): string {
      return tr('Also blocks social media, known DNS over HTTPS servers and common proxy services.');
    },
  },
};

// The ad filter has a shortcut on the network tab and a switch in the list.
export function setBlocklist(cur: GlobalFilterConfig, id: string, on: boolean): GlobalFilterConfig {
  const lists = on ? [...new Set([...cur.lists, id])] : cur.lists.filter((item) => item !== id);
  return { ...cur, enabled: true, preset: 'custom', lists, ads: lists.includes('ads') };
}

export function applyPresetToGlobal(cur: GlobalFilterConfig, preset: Exclude<ProtectionPreset, 'custom'>): GlobalFilterConfig {
  switch (preset) {
    case 'off':
      return {
        ...cur,
        enabled: false,
        preset: 'off',
      };
    case 'safe':
      return {
        ...cur,
        enabled: true,
        preset: 'safe',
        adult: false,
        malware: true,
        ads: true,
        safeSearch: false,
        categories: ['gambling'],
        lists: ['malware', 'ads'],
        blockDot: false,
        blockDoh: false,
        blockPrivateRelay: false,
      };
    case 'family':
      return {
        ...cur,
        enabled: true,
        preset: 'family',
        adult: true,
        malware: true,
        ads: true,
        safeSearch: true,
        categories: ['gambling', 'dating'],
        lists: ['adult', 'gambling', 'malware', 'ads'],
        blockDot: true,
        blockDoh: false,
        blockPrivateRelay: true,
      };
    case 'strict':
      return {
        ...cur,
        enabled: true,
        preset: 'strict',
        adult: true,
        malware: true,
        ads: true,
        safeSearch: true,
        categories: ['social', 'gambling', 'dating'],
        lists: ['adult', 'gambling', 'malware', 'ads', 'doh_bypass'],
        blockDot: true,
        blockDoh: true,
        blockPrivateRelay: true,
      };
  }
}

export function applyPresetToProfile(cur: ProfileFilterConfig, preset: Exclude<ProtectionPreset, 'custom'>): ProfileFilterConfig {
  switch (preset) {
    case 'off':
      return { ...cur, enabled: false, preset: 'off' };
    case 'safe':
      return {
        ...cur,
        enabled: true,
        preset: 'safe',
        adult: false,
        malware: true,
        ads: true,
        safeSearch: false,
        categories: ['gambling'],
      };
    case 'family':
      return {
        ...cur,
        enabled: true,
        preset: 'family',
        adult: true,
        malware: true,
        ads: true,
        safeSearch: true,
        categories: ['gambling', 'dating'],
      };
    case 'strict':
      return {
        ...cur,
        enabled: true,
        preset: 'strict',
        adult: true,
        malware: true,
        ads: true,
        safeSearch: true,
        categories: ['social', 'games', 'gambling', 'dating'],
      };
  }
}

const DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function normalizeDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/^\.+|\.+$/g, '');
}

export function validateDomain(raw: string): string | undefined {
  const d = normalizeDomain(raw);
  if (d.length === 0) return tr('Enter a domain name such as example.com.');
  if (d.length > 253 || !DOMAIN_RE.test(d)) return tr('Enter a valid domain name (for example tiktok.com or play.example.org).');
  return undefined;
}

function toMinutes(hhmm: string): number {
  const m = HHMM_RE.exec(hhmm.trim());
  if (m === null) return Number.NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function validateAllowSchedule(s: AllowSchedule): string | undefined {
  if (!s.enabled) return undefined;
  if (s.days.length === 0) return tr('Pick at least one day for the allowed window.');
  const start = toMinutes(s.start);
  const stop = toMinutes(s.stop);
  if (Number.isNaN(start) || Number.isNaN(stop)) return tr('Use 24-hour hh:mm times, such as 16:00 and 19:00.');
  if (stop <= start) return tr('End time must be later than start time on the same day.');
  return undefined;
}

export function formatAllowSchedule(s: AllowSchedule): string {
  if (!s.enabled) return tr('Blocked apps stay blocked all day');
  const dayText = s.days.length === DAYS.length ? tr('every day') : s.days.join(', ');
  return tr('Allowed {0}–{1} ({2}), blocked outside this window', s.start, s.stop, dayText);
}

export function expandCategoryServices(categories: readonly string[], services: readonly string[]): string[] {
  const out = new Set<string>();
  for (const cid of categories) {
    const found = FILTER_CATEGORIES.find((c) => c.id === cid);
    if (found !== undefined) {
      for (const s of found.services) out.add(s);
    }
  }
  for (const s of services) out.add(s);
  return [...out].sort();
}

const DAY_BY_LOWER = new Map<string, Day>(DAYS.map((d) => [d.toLowerCase(), d]));

function parseDays(raw: readonly string[]): Day[] {
  const out = new Set<Day>();
  for (const item of raw) {
    const d = DAY_BY_LOWER.get(item.trim().toLowerCase());
    if (d !== undefined) out.add(d);
  }
  return DAYS.filter((d) => out.has(d));
}

function parsePreset(raw: string | undefined): ProtectionPreset {
  return raw === 'off' || raw === 'safe' || raw === 'family' || raw === 'strict' || raw === 'custom' ? raw : 'custom';
}

function parseSchedule(s: Section | undefined, fallback: AllowSchedule): AllowSchedule {
  if (s === undefined) return { ...fallback, days: [...fallback.days] };
  const days = parseDays(list(s, 'schedule_day'));
  return {
    enabled: bool(s, 'schedule_enabled'),
    days: days.length > 0 ? days : [...fallback.days],
    start: str(s, 'schedule_start') ?? fallback.start,
    stop: str(s, 'schedule_stop') ?? fallback.stop,
  };
}

export function parseGlobalConfig(milkflint: readonly Section[]): GlobalFilterConfig {
  const s = milkflint.find((x) => x['.name'] === CF_SECTION && x['.type'] === CF_SECTION_TYPE);
  if (s === undefined) return { ...DEFAULT_GLOBAL_CONFIG, schedule: { ...DEFAULT_GLOBAL_CONFIG.schedule } };
  const lists = new Set(list(s, 'list'));
  // Older versions saved the ads switch separately from the list picker.
  if (bool(s, 'ads')) lists.add('ads');
  return {
    enabled: bool(s, 'enabled'),
    preset: parsePreset(str(s, 'preset')),
    adult: bool(s, 'adult'),
    malware: bool(s, 'malware'),
    ads: lists.has('ads'),
    safeSearch: bool(s, 'safesearch'),
    safeSearchEngines: list(s, 'safesearch_engine'),
    categories: list(s, 'category'),
    services: list(s, 'service'),
    blockDomains: list(s, 'block_domain'),
    allowDomains: list(s, 'allow_domain'),
    lists: [...lists],
    schedule: parseSchedule(s, DEFAULT_GLOBAL_CONFIG.schedule),
    blockDot: bool(s, 'block_dot'),
    blockDoh: bool(s, 'block_doh'),
    blockPrivateRelay: bool(s, 'block_private_relay'),
    enforceScope: str(s, 'enforce_scope') === 'profiles' ? 'profiles' : 'all',
  };
}

export function parseProfiles(milkflint: readonly Section[]): Map<string, ProfileFilterConfig> {
  const out = new Map<string, ProfileFilterConfig>();
  for (const s of milkflint) {
    if (s['.type'] !== CF_PROFILE_TYPE || !s['.name'].startsWith('cf_')) continue;
    const personId = s['.name'].slice(3);
    if (!/^devctl_[a-z0-9]{4}$/.test(personId)) continue;
    const def = defaultProfileConfig(personId);
    out.set(personId, {
      personId,
      enabled: bool(s, 'enabled'),
      preset: parsePreset(str(s, 'preset')),
      adult: bool(s, 'adult'),
      malware: bool(s, 'malware'),
      ads: str(s, 'ads') === undefined ? true : bool(s, 'ads'),
      safeSearch: bool(s, 'safesearch'),
      safeSearchEngines: list(s, 'safesearch_engine'),
      categories: list(s, 'category'),
      services: list(s, 'service'),
      blockDomains: list(s, 'block_domain'),
      allowDomains: list(s, 'allow_domain'),
      schedule: parseSchedule(s, def.schedule),
    });
  }
  return out;
}

function domainLists(v: readonly string[]): string[] {
  return [...new Set(v.map(normalizeDomain).filter((d) => validateDomain(d) === undefined))];
}

function scheduleValues(s: AllowSchedule): Record<string, string | string[] | undefined> {
  if (!s.enabled) {
    return {
      schedule_enabled: '0',
      schedule_day: undefined,
      schedule_start: undefined,
      schedule_stop: undefined,
    };
  }
  return {
    schedule_enabled: '1',
    schedule_day: s.days.map((d) => d.toLowerCase()),
    schedule_start: s.start,
    schedule_stop: s.stop,
  };
}

function splitValuesAndUnset(raw: Record<string, string | string[] | undefined>): {
  values: Record<string, string | string[]>;
  unset: string[];
} {
  const values: Record<string, string | string[]> = {};
  const unset: string[] = [];
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined || (Array.isArray(v) && v.length === 0)) unset.push(k);
    else values[k] = v;
  }
  return { values, unset };
}

export function globalConfigChanges(next: GlobalFilterConfig, existingMilkflint: readonly Section[]): Change[] {
  const exists = existingMilkflint.some((s) => s['.name'] === CF_SECTION);
  const { values, unset } = splitValuesAndUnset({
    enabled: next.enabled ? '1' : '0',
    preset: next.preset,
    adult: next.adult ? '1' : '0',
    malware: next.malware ? '1' : '0',
    ads: next.lists.includes('ads') ? '1' : '0',
    safesearch: next.safeSearch ? '1' : '0',
    safesearch_engine: next.safeSearchEngines,
    category: next.categories,
    service: next.services,
    block_domain: domainLists(next.blockDomains),
    allow_domain: domainLists(next.allowDomains),
    list: next.lists,
    block_dot: next.blockDot ? '1' : '0',
    block_doh: next.blockDoh ? '1' : '0',
    block_private_relay: next.blockPrivateRelay ? '1' : '0',
    enforce_scope: next.enforceScope,
    ...scheduleValues(next.schedule),
  });
  if (!exists) {
    return [{ op: 'add', config: 'milkflint', type: CF_SECTION_TYPE, name: CF_SECTION, values }];
  }
  const out: Change[] = [{ op: 'set', config: 'milkflint', section: CF_SECTION, values }];
  if (unset.length > 0) out.push({ op: 'unset', config: 'milkflint', section: CF_SECTION, options: unset });
  return out;
}

export function profileChanges(next: ProfileFilterConfig, existingMilkflint: readonly Section[]): Change[] {
  const name = `cf_${next.personId}`;
  const exists = existingMilkflint.some((s) => s['.name'] === name);
  const { values, unset } = splitValuesAndUnset({
    enabled: next.enabled ? '1' : '0',
    preset: next.preset,
    adult: next.adult ? '1' : '0',
    malware: next.malware ? '1' : '0',
    ads: next.ads ? '1' : '0',
    safesearch: next.safeSearch ? '1' : '0',
    safesearch_engine: next.safeSearchEngines,
    category: next.categories,
    service: next.services,
    block_domain: domainLists(next.blockDomains),
    allow_domain: domainLists(next.allowDomains),
    ...scheduleValues(next.schedule),
  });
  if (!exists) {
    return [{ op: 'add', config: 'milkflint', type: CF_PROFILE_TYPE, name, values }];
  }
  const out: Change[] = [{ op: 'set', config: 'milkflint', section: name, values }];
  if (unset.length > 0) out.push({ op: 'unset', config: 'milkflint', section: name, options: unset });
  return out;
}

export interface ReasonDescription {
  readonly label: string;
  readonly tone: 'warning' | 'destructive' | 'info' | 'secondary';
}

export function describeFilterReason(reason: string): ReasonDescription {
  switch (reason) {
    case 'FilteredBlockedService':
      return { label: tr('Blocked app'), tone: 'info' };
    case 'FilteredParental':
      return { label: tr('Adult content'), tone: 'destructive' };
    case 'FilteredSafeBrowsing':
      return { label: tr('Malware / phishing'), tone: 'destructive' };
    case 'FilteredSafeSearch':
      return { label: 'SafeSearch', tone: 'info' };
    case 'FilteredBlackList':
      return { label: tr('Blocklist'), tone: 'warning' };
    case 'FilteredInvalid':
      return { label: tr('Custom rule'), tone: 'warning' };
    case 'NotFilteredAllowList':
    case 'NotFilteredWhiteList':
      return { label: tr('Allowed by override'), tone: 'secondary' };
    default:
      if (reason.startsWith('Filtered')) return { label: tr('Filtered'), tone: 'warning' };
      return { label: tr('Allowed'), tone: 'secondary' };
  }
}

export function summarizeContentFilter(
  global: GlobalFilterConfig,
  profiles: ReadonlyMap<string, ProfileFilterConfig>,
): {
  readonly activeProfiles: number;
  readonly networkServicesCount: number;
  readonly enforcementCount: number;
} {
  let activeProfiles = 0;
  for (const p of profiles.values()) {
    if (p.enabled) activeProfiles++;
  }
  const networkServicesCount = global.enabled ? expandCategoryServices(global.categories, global.services).length : 0;
  const enforcementCount =
    (global.enabled && global.blockDot ? 1 : 0) +
    (global.enabled && global.blockDoh ? 1 : 0) +
    (global.enabled && global.blockPrivateRelay ? 1 : 0);
  return { activeProfiles, networkServicesCount, enforcementCount };
}
