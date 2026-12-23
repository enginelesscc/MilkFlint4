import { bool, type Change, type Section, str } from '@/lib/api/uci';

export type Mode = 'native' | 'relay' | 'off';
export type Addressing = 'slaac' | 'both' | 'dhcpv6';

// In auto mode pppd creates wan_6. With ipv6=1, wan6 runs DHCPv6 on the PPP link.
export function wanIpv6Enabled(wan: Section | undefined, wan6: Section | undefined): boolean {
  if (str(wan, 'proto') === 'pppoe') {
    const link = str(wan, 'ipv6') ?? 'auto';
    if (link === '0') return false;
    if (link === 'auto' || link === '') return true;
  }
  return wan6 !== undefined && !bool(wan6, 'disabled');
}

export interface Ipv6Form {
  mode: Mode;
  addressing: Addressing;
  ula: string;
  gateway: '0' | '1' | '2';
  interval: 'fast' | 'standard' | 'custom';
}

export interface Ipv6Data {
  form: Ipv6Form;
  wanPppoe: boolean;
  wan6Exists: boolean;
  dhcpWan6Exists: boolean;
}

export function ipv6Data(network: readonly Section[], dhcp: readonly Section[]): Ipv6Data {
  const wan = network.find((s) => s['.name'] === 'wan');
  const wan6 = network.find((s) => s['.name'] === 'wan6');
  const globals = network.find((s) => s['.type'] === 'globals');
  const lan = dhcp.find((s) => s['.type'] === 'dhcp' && str(s, 'interface') === 'lan');
  const mode: Mode = !wanIpv6Enabled(wan, wan6) ? 'off' : str(lan, 'ra') === 'relay' ? 'relay' : 'native';
  const gateway = str(lan, 'ra_default');
  const min = str(lan, 'ra_mininterval');
  const max = str(lan, 'ra_maxinterval');
  const slaac = bool(lan, 'ra_slaac', true);
  const dhcpv6 = (str(lan, 'dhcpv6') ?? 'server') === 'server';
  return {
    form: {
      mode,
      addressing: slaac && dhcpv6 ? 'both' : slaac ? 'slaac' : 'dhcpv6',
      gateway: gateway === '1' || gateway === '2' ? gateway : '0',
      interval: min === '20' && max === '60' ? 'fast' : min === '200' && max === '600' ? 'standard' : 'custom',
      ula: str(globals, 'ula_prefix') ?? '',
    },
    wanPppoe: str(wan, 'proto') === 'pppoe',
    wan6Exists: wan6 !== undefined,
    dhcpWan6Exists: dhcp.some((s) => s['.name'] === 'wan6'),
  };
}

export function toChanges(f: Ipv6Form, data: Ipv6Data): Change[] {
  const changes: Change[] = [];
  const wan6: Record<string, string> = { disabled: f.mode === 'off' ? '1' : '0' };
  if (data.wanPppoe) {
    changes.push({ op: 'set', config: 'network', section: 'wan', values: { ipv6: f.mode === 'off' ? '0' : '1' } });
    wan6['device'] = '@wan';
  }
  changes.push(
    data.wan6Exists
      ? { op: 'set', config: 'network', section: 'wan6', values: wan6 }
      : { op: 'add', config: 'network', type: 'interface', name: 'wan6', values: { ...wan6, device: '@wan', proto: 'dhcpv6' } },
  );
  if (f.ula !== '') changes.push({ op: 'set', config: 'network', section: 'globals', values: { ula_prefix: f.ula } });
  else if (data.form.ula !== '') changes.push({ op: 'unset', config: 'network', section: 'globals', options: ['ula_prefix'] });

  if (f.mode === 'relay') {
    const relay = { ra: 'relay', dhcpv6: 'relay', ndp: 'relay' };
    changes.push(
      data.dhcpWan6Exists
        ? { op: 'set', config: 'dhcp', section: 'wan6', values: { ...relay, interface: 'wan6', master: '1' } }
        : {
            op: 'add',
            config: 'dhcp',
            type: 'dhcp',
            name: 'wan6',
            values: { ...relay, interface: 'wan6', master: '1', ignore: '1' },
          },
    );
    changes.push({ op: 'set', config: 'dhcp', section: 'lan', values: relay });
  } else {
    if (data.dhcpWan6Exists) changes.push({ op: 'delete', config: 'dhcp', section: 'wan6' });
    if (f.mode === 'off') {
      changes.push({
        op: 'set',
        config: 'dhcp',
        section: 'lan',
        values: { ra: 'disabled', dhcpv6: 'disabled', ndp: 'disabled' },
      });
    } else {
      changes.push({
        op: 'set',
        config: 'dhcp',
        section: 'lan',
        values: {
          ra: 'server',
          ...(f.gateway !== data.form.gateway ? { ra_default: f.gateway } : {}),
          ...(f.interval !== data.form.interval && f.interval !== 'custom'
            ? { ra_mininterval: f.interval === 'fast' ? '20' : '200', ra_maxinterval: f.interval === 'fast' ? '60' : '600' }
            : {}),
          dhcpv6: f.addressing === 'slaac' ? 'disabled' : 'server',
          ndp: 'disabled',
          ra_slaac: f.addressing === 'dhcpv6' ? '0' : '1',
          ra_flags: f.addressing === 'slaac' ? ['none'] : ['managed-config', 'other-config'],
        },
      });
    }
  }
  return changes;
}
