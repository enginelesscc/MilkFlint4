import { tr } from '@/lib/i18n';
import { bool, type Change, list, type Section, str } from '@/lib/api/uci';

export type Mwan3Tab = 'overview' | 'interfaces' | 'members' | 'policies' | 'rules';

export const MWAN3_TABS: readonly { id: Mwan3Tab; label: string }[] = [
  {
    id: 'overview',
    get label(): string {
      return tr('Overview');
    },
  },
  {
    id: 'interfaces',
    get label(): string {
      return tr('WAN interfaces');
    },
  },
  {
    id: 'members',
    get label(): string {
      return tr('Members');
    },
  },
  {
    id: 'policies',
    get label(): string {
      return tr('Policies');
    },
  },
  {
    id: 'rules',
    get label(): string {
      return tr('Traffic rules');
    },
  },
];

export interface Mwan3Interface {
  name: string;
  enabled: boolean;
  family: 'ipv4' | 'ipv6';
  trackIps: string[];
  reliability: string;
  count: string;
  timeout: string;
  interval: string;
  down: string;
  up: string;
  initialState: 'online' | 'offline';
}

export interface Mwan3InterfaceDraft {
  isNew: boolean;
  name: string;
  enabled: boolean;
  family: 'ipv4' | 'ipv6';
  trackIpsText: string;
  reliability: string;
  count: string;
  timeout: string;
  interval: string;
  down: string;
  up: string;
  initialState: 'online' | 'offline';
}

export interface Mwan3Member {
  name: string;
  iface: string;
  metric: string;
  weight: string;
}

export interface Mwan3MemberDraft {
  isNew: boolean;
  name: string;
  iface: string;
  metric: string;
  weight: string;
}

export interface Mwan3Policy {
  name: string;
  useMembers: string[];
  lastResort: 'unreachable' | 'blackhole' | 'default';
}

export interface Mwan3PolicyDraft {
  isNew: boolean;
  name: string;
  useMembers: string[];
  lastResort: 'unreachable' | 'blackhole' | 'default';
}

export interface Mwan3Rule {
  name: string;
  family: 'any' | 'ipv4' | 'ipv6';
  proto: string;
  srcIp: string;
  srcPort: string;
  destIp: string;
  destPort: string;
  sticky: boolean;
  timeout: string;
  usePolicy: string;
}

export interface Mwan3RuleDraft {
  isNew: boolean;
  name: string;
  family: 'any' | 'ipv4' | 'ipv6';
  proto: string;
  srcIp: string;
  srcPort: string;
  destIp: string;
  destPort: string;
  sticky: boolean;
  timeout: string;
  usePolicy: string;
}

export interface Mwan3ParsedConfig {
  interfaces: Mwan3Interface[];
  members: Mwan3Member[];
  policies: Mwan3Policy[];
  rules: Mwan3Rule[];
}

const SECTION_NAME_RE = /^[a-zA-Z0-9_]{1,15}$/;
const PORT_LIST_RE = /^(\d{1,5}(:\d{1,5})?)(,\d{1,5}(:\d{1,5})?)*$/;

function isPositiveInt(v: string, min: number, max: number): boolean {
  const s = v.trim();
  if (!/^\d+$/.test(s)) return false;
  const n = Number(s);
  return n >= min && n <= max;
}

export function parseMwan3Config(sections: readonly Section[]): Mwan3ParsedConfig {
  const interfaces: Mwan3Interface[] = [];
  const members: Mwan3Member[] = [];
  const policies: Mwan3Policy[] = [];
  const rules: Mwan3Rule[] = [];

  for (const s of sections) {
    const t = s['.type'];
    if (t === 'interface') {
      const fam = str(s, 'family') === 'ipv6' ? 'ipv6' : 'ipv4';
      const init = str(s, 'initial_state') === 'offline' ? 'offline' : 'online';
      interfaces.push({
        name: s['.name'],
        enabled: bool(s, 'enabled', false),
        family: fam,
        trackIps: list(s, 'track_ip'),
        reliability: str(s, 'reliability') ?? '1',
        count: str(s, 'count') ?? '1',
        timeout: str(s, 'timeout') ?? '4',
        interval: str(s, 'interval') ?? '10',
        down: str(s, 'down') ?? '5',
        up: str(s, 'up') ?? '5',
        initialState: init,
      });
    } else if (t === 'member') {
      members.push({
        name: s['.name'],
        iface: str(s, 'interface') ?? '',
        metric: str(s, 'metric') ?? '1',
        weight: str(s, 'weight') ?? '1',
      });
    } else if (t === 'policy') {
      const lr = str(s, 'last_resort');
      const lastResort = lr === 'blackhole' || lr === 'default' ? lr : 'unreachable';
      policies.push({
        name: s['.name'],
        useMembers: list(s, 'use_member'),
        lastResort,
      });
    } else if (t === 'rule') {
      const famRaw = str(s, 'family');
      const family = famRaw === 'ipv4' || famRaw === 'ipv6' ? famRaw : 'any';
      rules.push({
        name: s['.name'],
        family,
        proto: str(s, 'proto') ?? 'all',
        srcIp: str(s, 'src_ip') ?? '',
        srcPort: str(s, 'src_port') ?? '',
        destIp: str(s, 'dest_ip') ?? '',
        destPort: str(s, 'dest_port') ?? '',
        sticky: bool(s, 'sticky', false),
        timeout: str(s, 'timeout') ?? '',
        usePolicy: str(s, 'use_policy') ?? '',
      });
    }
  }
  return { interfaces, members, policies, rules };
}

export function interfaceDraftFrom(item?: Mwan3Interface): Mwan3InterfaceDraft {
  if (item === undefined) {
    return {
      isNew: true,
      name: '',
      enabled: true,
      family: 'ipv4',
      trackIpsText: '1.1.1.1, 1.0.0.1',
      reliability: '1',
      count: '1',
      timeout: '4',
      interval: '10',
      down: '5',
      up: '5',
      initialState: 'online',
    };
  }
  return {
    isNew: false,
    name: item.name,
    enabled: item.enabled,
    family: item.family,
    trackIpsText: item.trackIps.join(', '),
    reliability: item.reliability,
    count: item.count,
    timeout: item.timeout,
    interval: item.interval,
    down: item.down,
    up: item.up,
    initialState: item.initialState,
  };
}

export function splitTrackIps(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

export function validateMwan3Interface(
  d: Mwan3InterfaceDraft,
  existingNames: ReadonlySet<string>,
): Partial<Record<keyof Mwan3InterfaceDraft, string>> {
  const e: Partial<Record<keyof Mwan3InterfaceDraft, string>> = {};
  const name = d.name.trim();
  if (!SECTION_NAME_RE.test(name)) e.name = tr('Use 1–15 letters, digits, or underscores.');
  else if (d.isNew && existingNames.has(name)) e.name = tr('An entry with this interface name already exists.');
  const ips = splitTrackIps(d.trackIpsText);
  if (d.enabled && ips.length === 0) e.trackIpsText = tr('Enter at least one tracking host IP.');
  if (!isPositiveInt(d.reliability, 1, 100)) e.reliability = tr('Enter 1–100.');
  else if (ips.length > 0 && Number(d.reliability) > ips.length) {
    e.reliability = tr('Cannot exceed {0} tracking IP(s).', String(ips.length));
  }
  if (!isPositiveInt(d.count, 1, 10)) e.count = tr('Enter 1–10.');
  if (!isPositiveInt(d.timeout, 1, 60)) e.timeout = tr('Enter 1–60 seconds.');
  if (!isPositiveInt(d.interval, 1, 3600)) e.interval = tr('Enter 1–3600 seconds.');
  if (!isPositiveInt(d.down, 1, 100)) e.down = tr('Enter 1–100.');
  if (!isPositiveInt(d.up, 1, 100)) e.up = tr('Enter 1–100.');
  return e;
}

export function mwan3InterfaceToChanges(d: Mwan3InterfaceDraft, isExisting: boolean): Change[] {
  const name = d.name.trim();
  const trackIps = splitTrackIps(d.trackIpsText);
  const values: Record<string, string | string[]> = {
    enabled: d.enabled ? '1' : '0',
    family: d.family,
    reliability: d.reliability.trim(),
    count: d.count.trim(),
    timeout: d.timeout.trim(),
    interval: d.interval.trim(),
    down: d.down.trim(),
    up: d.up.trim(),
    initial_state: d.initialState,
  };
  if (trackIps.length > 0) values['track_ip'] = trackIps;
  if (!isExisting) {
    return [{ op: 'add', config: 'mwan3', type: 'interface', name, values }];
  }
  const changes: Change[] = [{ op: 'set', config: 'mwan3', section: name, values }];
  if (trackIps.length === 0) {
    changes.push({ op: 'unset', config: 'mwan3', section: name, options: ['track_ip'] });
  }
  return changes;
}

export function memberDraftFrom(item?: Mwan3Member, defaultIface = 'wan'): Mwan3MemberDraft {
  if (item === undefined) {
    return { isNew: true, name: '', iface: defaultIface, metric: '1', weight: '1' };
  }
  return { isNew: false, name: item.name, iface: item.iface, metric: item.metric, weight: item.weight };
}

export function validateMwan3Member(
  d: Mwan3MemberDraft,
  existingNames: ReadonlySet<string>,
): Partial<Record<keyof Mwan3MemberDraft, string>> {
  const e: Partial<Record<keyof Mwan3MemberDraft, string>> = {};
  const name = d.name.trim();
  if (!SECTION_NAME_RE.test(name)) e.name = tr('Use 1–15 letters, digits, or underscores.');
  else if (d.isNew && existingNames.has(name)) e.name = tr('A member with this name already exists.');
  if (d.iface.trim() === '') e.iface = tr('Select a tracked WAN interface.');
  if (!isPositiveInt(d.metric, 1, 1000)) e.metric = tr('Enter 1–1000.');
  if (!isPositiveInt(d.weight, 1, 1000)) e.weight = tr('Enter 1–1000.');
  return e;
}

export function mwan3MemberToChanges(d: Mwan3MemberDraft, isExisting: boolean): Change[] {
  const name = d.name.trim();
  const values: Record<string, string> = {
    interface: d.iface.trim(),
    metric: d.metric.trim(),
    weight: d.weight.trim(),
  };
  if (!isExisting) {
    return [{ op: 'add', config: 'mwan3', type: 'member', name, values }];
  }
  return [{ op: 'set', config: 'mwan3', section: name, values }];
}

export function policyDraftFrom(item?: Mwan3Policy): Mwan3PolicyDraft {
  if (item === undefined) {
    return { isNew: true, name: '', useMembers: [], lastResort: 'unreachable' };
  }
  return { isNew: false, name: item.name, useMembers: [...item.useMembers], lastResort: item.lastResort };
}

export function validateMwan3Policy(
  d: Mwan3PolicyDraft,
  existingNames: ReadonlySet<string>,
): Partial<Record<keyof Mwan3PolicyDraft, string>> {
  const e: Partial<Record<keyof Mwan3PolicyDraft, string>> = {};
  const name = d.name.trim();
  if (!SECTION_NAME_RE.test(name)) e.name = tr('Use 1–15 letters, digits, or underscores.');
  else if (d.isNew && existingNames.has(name)) e.name = tr('A policy with this name already exists.');
  if (d.useMembers.length === 0) e.useMembers = tr('Select at least one member.');
  return e;
}

export function mwan3PolicyToChanges(d: Mwan3PolicyDraft, isExisting: boolean): Change[] {
  const name = d.name.trim();
  const values: Record<string, string | string[]> = {
    use_member: d.useMembers,
    last_resort: d.lastResort,
  };
  if (!isExisting) {
    return [{ op: 'add', config: 'mwan3', type: 'policy', name, values }];
  }
  return [{ op: 'set', config: 'mwan3', section: name, values }];
}

export function ruleDraftFrom(item?: Mwan3Rule, defaultPolicy = 'balanced'): Mwan3RuleDraft {
  if (item === undefined) {
    return {
      isNew: true,
      name: '',
      family: 'any',
      proto: 'all',
      srcIp: '',
      srcPort: '',
      destIp: '',
      destPort: '',
      sticky: false,
      timeout: '',
      usePolicy: defaultPolicy,
    };
  }
  return { ...item, isNew: false };
}

export function validateMwan3Rule(
  d: Mwan3RuleDraft,
  existingNames: ReadonlySet<string>,
): Partial<Record<keyof Mwan3RuleDraft, string>> {
  const e: Partial<Record<keyof Mwan3RuleDraft, string>> = {};
  const name = d.name.trim();
  if (!SECTION_NAME_RE.test(name)) e.name = tr('Use 1–15 letters, digits, or underscores.');
  else if (d.isNew && existingNames.has(name)) e.name = tr('A rule with this name already exists.');
  if (d.usePolicy.trim() === '') e.usePolicy = tr('Select a target policy.');
  if (d.srcPort.trim() !== '' && !PORT_LIST_RE.test(d.srcPort.trim())) {
    e.srcPort = tr('Use ports or ranges like 80,443 or 8000:8100.');
  }
  if (d.destPort.trim() !== '' && !PORT_LIST_RE.test(d.destPort.trim())) {
    e.destPort = tr('Use ports or ranges like 443 or 8000:8100.');
  }
  if (d.timeout.trim() !== '' && !isPositiveInt(d.timeout, 1, 86400)) {
    e.timeout = tr('Enter 1–86400 seconds.');
  }
  return e;
}

export function mwan3RuleToChanges(d: Mwan3RuleDraft, isExisting: boolean): Change[] {
  const name = d.name.trim();
  const values: Record<string, string> = {
    use_policy: d.usePolicy.trim(),
    sticky: d.sticky ? '1' : '0',
  };
  const unset: string[] = [];

  const opt = (key: string, val: string): void => {
    const t = val.trim();
    if (t !== '') values[key] = t;
    else if (isExisting) unset.push(key);
  };

  if (d.family !== 'any') values['family'] = d.family;
  else if (isExisting) unset.push('family');
  if (d.proto !== 'all' && d.proto.trim() !== '') values['proto'] = d.proto.trim();
  else if (isExisting) unset.push('proto');

  opt('src_ip', d.srcIp);
  opt('src_port', d.srcPort);
  opt('dest_ip', d.destIp);
  opt('dest_port', d.destPort);
  if (d.sticky && d.timeout.trim() !== '') values['timeout'] = d.timeout.trim();
  else if (isExisting) unset.push('timeout');

  if (!isExisting) {
    return [{ op: 'add', config: 'mwan3', type: 'rule', name, values }];
  }
  const changes: Change[] = [{ op: 'set', config: 'mwan3', section: name, values }];
  if (unset.length > 0) changes.push({ op: 'unset', config: 'mwan3', section: name, options: unset });
  return changes;
}

export function deleteMwan3SectionChanges(sectionName: string): Change[] {
  return [{ op: 'delete', config: 'mwan3', section: sectionName }];
}
