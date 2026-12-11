#!/usr/bin/env node
/**
 * High-res MilkFlint4 1.10 README screenshots (3200x2000 Monokai milk dark):
 * serves built package/milkflint/milkflint-ui/htdocs + rich ubus mock and
 * captures the 6 flagship 1.10 feature pages into milkflint/docs/readme/.
 *
 * Run from milkflint/ui:
 *   node scripts/readme-1.10-screenshots.mjs
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HTDOCS = fileURLToPath(new URL('../../../package/milkflint/milkflint-ui/htdocs/', import.meta.url));
const OUT = fileURLToPath(new URL('../../docs/readme/', import.meta.url));
const PORT = Number(process.env.README_SHOTS_PORT || 5399);
const SESSION = '10a1b2c3d4e5f60718293a4b5c6d7e90';
const NOW = Math.floor(Date.now() / 1000);

if (!fs.existsSync(path.join(HTDOCS, 'index.html'))) {
  console.error(`Built UI not found at ${HTDOCS}\nRun \`pnpm build && node scripts/package.ts\` from milkflint/ui first.`);
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

function ok(data) {
  return [0, data ?? {}];
}

function uci(sections) {
  return {
    values: Object.fromEntries(
      sections.map(([name, type, options], index) => [
        name,
        { '.anonymous': false, '.type': type, '.name': name, '.index': index, ...options },
      ]),
    ),
  };
}

const WIFI_CLIENTS = [
  {
    mac: '94:83:c4:77:00:01',
    name: 'Garage-Cam-2K',
    ip: '192.168.1.142',
    radio: 'radio0',
    ifname: 'phy0-ap0',
    signal: -79,
    tx: 72_200,
    rx: 57_800,
    secs: 42_100,
  },
  {
    mac: '5c:e9:1e:00:06:a6',
    name: 'iPad-Air-11-inch',
    ip: '192.168.1.106',
    radio: 'radio1',
    ifname: 'phy1-ap0',
    signal: -69,
    tx: 540_000,
    rx: 432_000,
    secs: 8_400,
  },
  {
    mac: '5c:e9:1e:00:07:a7',
    name: 'PlayStation-5',
    ip: '192.168.1.107',
    radio: 'radio1',
    ifname: 'phy1-ap0',
    signal: -58,
    tx: 1_201_000,
    rx: 960_000,
    secs: 19_600,
  },
  {
    mac: '5c:e9:1e:00:04:a4',
    name: 'Galaxy-S24-Ultra',
    ip: '192.168.1.112',
    radio: 'radio2',
    ifname: 'phy2-ap0',
    signal: -52,
    tx: 2_882_000,
    rx: 2_402_000,
    secs: 3_150,
  },
  {
    mac: '5c:e9:1e:00:01:a1',
    name: 'MacBook-Pro-16',
    ip: '192.168.1.101',
    radio: 'radio2',
    ifname: 'phy2-ap0',
    signal: -49,
    tx: 4_323_000,
    rx: 3_840_000,
    secs: 14_900,
  },
  {
    mac: '5c:e9:1e:00:08:a8',
    name: 'Nas-Studio-10G',
    ip: '192.168.1.50',
    radio: null,
    ifname: 'lan2',
    signal: null,
    tx: 0,
    rx: 0,
    secs: 0,
  },
];

function uciConfig(name) {
  switch (name) {
    case 'milkflint':
      return uci([
        ['defaults', 'defaults', {}],
        ['mode', 'mode', { mode: 'router' }],
        ['roaming', 'roaming', { apply_all: '1' }],
        ['mesh', 'mesh', { role: 'main-auto' }],
        [
          'contentfilter',
          'contentfilter',
          {
            enabled: '1',
            preset: 'family',
            adult: '1',
            malware: '1',
            ads: '1',
            safesearch: '1',
            safesearch_engine: ['google', 'youtube', 'bing', 'duckduckgo'],
            category: ['gambling', 'dating'],
            service: ['tiktok', 'roblox'],
            list: ['adult', 'gambling', 'malware', 'ads'],
            block_dot: '1',
            block_doh: '0',
            block_private_relay: '1',
            enforce_scope: 'all',
            block_domain: ['ads.example.net'],
            allow_domain: ['khanacademy.org'],
          },
        ],
        [
          'devctl_kids',
          'person',
          {
            name: 'Kids',
            mac: ['5c:e9:1e:00:06:a6', '5c:e9:1e:00:07:a7'],
            safesearch: '1',
          },
        ],
        [
          'devctl_work',
          'person',
          {
            name: 'Home office',
            mac: ['5c:e9:1e:00:01:a1'],
          },
        ],
        [
          'cf_devctl_kids',
          'cf_profile',
          {
            enabled: '1',
            preset: 'strict',
            adult: '1',
            malware: '1',
            ads: '1',
            safesearch: '1',
            safesearch_engine: ['google', 'youtube'],
            category: ['social', 'games', 'gambling', 'dating'],
            service: ['tiktok', 'roblox', 'youtube'],
            schedule_enabled: '1',
            schedule_day: ['mon', 'tue', 'wed', 'thu', 'fri'],
            schedule_start: '17:00',
            schedule_stop: '19:00',
          },
        ],
        [
          'cf_devctl_work',
          'cf_profile',
          {
            enabled: '1',
            preset: 'safe',
            adult: '0',
            malware: '1',
            ads: '1',
            safesearch: '0',
            category: ['gambling'],
          },
        ],
      ]);

    case 'network':
      return uci([
        ['loopback', 'interface', { device: 'lo', proto: 'static', ipaddr: '127.0.0.1', netmask: '255.0.0.0' }],
        [
          'lan',
          'interface',
          { device: 'br-lan', proto: 'static', ipaddr: '192.168.1.1', netmask: '255.255.255.0', ip6assign: '60' },
        ],
        ['wan', 'interface', { device: 'wan', proto: 'dhcp' }],
        ['wan6', 'interface', { device: 'wan', proto: 'dhcpv6' }],
        ['guest', 'interface', { device: 'br-guest', proto: 'static', ipaddr: '192.168.9.1', netmask: '255.255.255.0' }],
      ]);

    case 'dhcp':
      return uci([
        ['lan', 'dhcp', { interface: 'lan', start: '100', limit: '150', leasetime: '12h' }],
        ['dnsmasq', 'dnsmasq', { localise_queries: '1', rebind_protection: '1' }],
        ['intercept_lan', 'mf_intercept', { interface: 'lan', enabled: '1' }],
        ['intercept_guest', 'mf_intercept', { interface: 'guest', enabled: '1' }],
      ]);

    case 'firewall':
      return uci([
        [
          'defaults',
          'defaults',
          {
            syn_flood: '1',
            input: 'REJECT',
            output: 'ACCEPT',
            forward: 'REJECT',
            flow_offloading: '1',
            flow_offloading_hw: '1',
          },
        ],
        ['lan', 'zone', { name: 'lan', network: ['lan'], input: 'ACCEPT', output: 'ACCEPT', forward: 'ACCEPT' }],
        [
          'wan',
          'zone',
          {
            name: 'wan',
            network: ['wan', 'wan6'],
            input: 'REJECT',
            output: 'ACCEPT',
            forward: 'REJECT',
            masq: '1',
            mtu_fix: '1',
          },
        ],
        ['lan_wan', 'forwarding', { src: 'lan', dest: 'wan' }],
        [
          'milkflint_dns_intercept',
          'redirect',
          {
            name: 'Intercept DNS (MilkFlint)',
            src: 'lan',
            src_dport: '53',
            dest_port: '53',
            proto: ['tcp', 'udp'],
            target: 'DNAT',
            enabled: '1',
          },
        ],
        [
          'allow_dhcp_renew',
          'rule',
          { name: 'Allow-DHCP-Renew', src: 'wan', proto: ['udp'], dest_port: '68', target: 'ACCEPT', family: 'ipv4' },
        ],
        [
          'allow_ping',
          'rule',
          { name: 'Allow-Ping', src: 'wan', proto: ['icmp'], icmp_type: ['echo-request'], target: 'ACCEPT', family: 'ipv4' },
        ],
        [
          'allow_wireguard',
          'rule',
          { name: 'Allow WireGuard VPN', src: 'wan', proto: ['udp'], dest_port: '51820', target: 'ACCEPT', family: 'ipv4' },
        ],
        [
          'remote_nas_web',
          'rule',
          {
            name: 'Allow Remote Admin',
            src: 'wan',
            dest: 'lan',
            proto: ['tcp'],
            dest_port: '22 443 8080',
            target: 'ACCEPT',
            family: 'ipv4',
          },
        ],
      ]);

    case 'upnpd':
      return uci([['config', 'upnpd', { enabled: '1', enable_upnp: '1', enable_natpmp: '1', secure_mode: '1' }]]);

    case 'adguardhome':
      return uci([['config', 'adguardhome', { enabled: '1', port: '5353', web_port: '3000' }]]);

    case 'wireless':
      return uci([
        ['radio0', 'wifi-device', { type: 'mac80211', band: '2g', channel: '6', htmode: 'HE20', country: 'US' }],
        ['radio1', 'wifi-device', { type: 'mac80211', band: '5g', channel: '36', htmode: 'HE160', country: 'US' }],
        ['radio2', 'wifi-device', { type: 'mac80211', band: '6g', channel: '37', htmode: 'EHT320', country: 'US' }],
        [
          'wifinet0',
          'wifi-iface',
          {
            device: 'radio0',
            mode: 'ap',
            ssid: 'MilkFlint',
            network: ['lan'],
            encryption: 'sae-mixed',
            ieee80211r: '1',
            ieee80211k: '1',
            bss_transition: '1',
            mobility_domain: 'a1b2',
            ft_over_ds: '1',
          },
        ],
        [
          'wifinet1',
          'wifi-iface',
          {
            device: 'radio1',
            mode: 'ap',
            ssid: 'MilkFlint',
            network: ['lan'],
            encryption: 'sae-mixed',
            ieee80211r: '1',
            ieee80211k: '1',
            bss_transition: '1',
            mobility_domain: 'a1b2',
            ft_over_ds: '1',
          },
        ],
        [
          'wifinet2',
          'wifi-iface',
          {
            device: 'radio2',
            mode: 'ap',
            ssid: 'MilkFlint-6G',
            network: ['lan'],
            encryption: 'sae',
            ieee80211r: '1',
            ieee80211k: '1',
            bss_transition: '1',
            mobility_domain: 'a1b2',
            ft_over_ds: '1',
          },
        ],
      ]);

    case 'system':
      return uci([['@system[0]', 'system', { hostname: 'MilkFlint4', timezone: 'UTC' }]]);

    default:
      return uci([]);
  }
}

function handleCall(object, method, params = {}) {
  if (object === 'session' && method === 'login') {
    return ok({ ubus_rpc_session: SESSION, data: { username: 'root' } });
  }
  if (object === 'session' && method === 'access') return ok({});
  if (object === 'session' && method === 'destroy') return ok({});

  if (object === 'system' && method === 'board') {
    return ok({
      hostname: 'MilkFlint4',
      model: 'GL.iNet GL-BE14000',
      board_name: 'glinet,gl-be14000',
      kernel: '6.18.64',
      system: 'ARMv8 Processor rev 0',
      rootfs_type: 'squashfs',
      release: {
        distribution: 'MilkFlint4',
        version: '1.10',
        revision: 'r33311-981c978eff',
        description: 'MilkFlint4 1.10',
      },
    });
  }

  if (object === 'system' && method === 'info') {
    return ok({
      localtime: NOW,
      uptime: 259_200,
      load: [28_000, 22_000, 19_000],
      memory: { total: 2_048_000_000, free: 980_000_000, buffered: 64_000_000, available: 1_320_000_000, cached: 240_000_000 },
      root: { total: 128_000_000, free: 92_000_000, used: 36_000_000, avail: 92_000_000 },
    });
  }

  if (object === 'uci' && method === 'get') return ok(uciConfig(params.config));
  if (object === 'uci' && method === 'changes') return ok({ changes: {} });

  if (object === 'network.interface' && method === 'dump') {
    return ok({
      interface: [
        {
          interface: 'lan',
          up: true,
          proto: 'static',
          l3_device: 'br-lan',
          device: 'br-lan',
          'ipv4-address': [{ address: '192.168.1.1', mask: 24 }],
          'ipv6-prefix-assignment': [{ address: 'fd00::', mask: 64 }],
        },
        {
          interface: 'wan',
          up: true,
          proto: 'dhcp',
          l3_device: 'wan',
          device: 'wan',
          uptime: 259_200,
          'ipv4-address': [{ address: '203.0.113.10', mask: 24 }],
          route: [{ target: '0.0.0.0', mask: 0, nexthop: '203.0.113.1' }],
          'dns-server': ['1.1.1.1', '9.9.9.9'],
        },
        {
          interface: 'wan6',
          up: true,
          proto: 'dhcpv6',
          l3_device: 'wan',
          device: 'wan',
          uptime: 259_200,
          'ipv6-address': [{ address: '2001:db8::10', mask: 128 }],
          route: [{ target: '::', mask: 0, nexthop: 'fe80::1' }],
        },
        {
          interface: 'guest',
          up: true,
          proto: 'static',
          l3_device: 'br-guest',
          device: 'br-guest',
          'ipv4-address': [{ address: '192.168.9.1', mask: 24 }],
        },
      ],
    });
  }

  if (object === 'luci-rpc' && method === 'getDHCPLeases') {
    return ok({
      dhcp_leases: WIFI_CLIENTS.map((c) => ({
        hostname: c.name,
        macaddr: c.mac,
        ipaddr: c.ip,
        expires: 36_000,
      })),
      dhcp6_leases: [
        { hostname: 'Nas-Studio-10G', duid: '000300015ce91e0008a8', ip6addrs: ['fd00::50'], expires: 36_000 },
        { hostname: 'MacBook-Pro-16', duid: '000300015ce91e0001a1', ip6addrs: ['fd00::61'], expires: 36_000 },
      ],
    });
  }

  if (object === 'luci-rpc' && method === 'getHostHints') {
    const hints = {};
    for (const c of WIFI_CLIENTS) {
      hints[c.mac] = {
        name: c.name,
        ipaddrs: [c.ip],
        ip6addrs: c.ip === '192.168.1.50' ? ['fd00::50'] : c.ip === '192.168.1.101' ? ['fd00::61'] : [],
      };
    }
    return ok(hints);
  }

  if (object === 'luci-rpc' && method === 'getWirelessDevices') {
    const ap = (section, ifname, ssid) => ({
      section,
      ifname,
      config: { mode: 'ap', ssid, network: ['lan'], encryption: 'sae-mixed' },
    });
    return ok({
      radio0: {
        up: true,
        disabled: false,
        config: { band: '2g', channel: '6', htmode: 'HE20', country: 'US', txpower: '20' },
        iwinfo: { phy: 'phy0', htmodes: ['HT20', 'HE20'] },
        interfaces: [ap('wifinet0', 'phy0-ap0', 'MilkFlint')],
      },
      radio1: {
        up: true,
        disabled: false,
        config: { band: '5g', channel: '36', htmode: 'HE160', country: 'US', txpower: '24' },
        iwinfo: { phy: 'phy1', htmodes: ['VHT80', 'HE80', 'HE160'] },
        interfaces: [ap('wifinet1', 'phy1-ap0', 'MilkFlint')],
      },
      radio2: {
        up: true,
        disabled: false,
        config: { band: '6g', channel: '37', htmode: 'EHT320', country: 'US', txpower: '18' },
        iwinfo: { phy: 'phy2', htmodes: ['HE160', 'EHT160', 'EHT320'] },
        interfaces: [ap('wifinet2', 'phy2-ap0', 'MilkFlint-6G')],
      },
    });
  }

  if (object === 'iwinfo' && method === 'info') {
    const dev = String(params.device ?? '');
    const map = {
      'phy0-ap0': { phy: 'phy0', ssid: 'MilkFlint', channel: 6, frequency: 2437, txpower: 20, htmode: 'HE20' },
      'phy1-ap0': { phy: 'phy1', ssid: 'MilkFlint', channel: 36, frequency: 5180, txpower: 24, htmode: 'HE160' },
      'phy2-ap0': { phy: 'phy2', ssid: 'MilkFlint-6G', channel: 37, frequency: 6135, txpower: 18, htmode: 'EHT320' },
    };
    const info = map[dev] ?? map['phy1-ap0'];
    return ok({ ...info, bssid: '94:83:c4:00:11:21', country: 'US', mode: 'Master', noise: -93, quality: 70, quality_max: 70 });
  }

  if (object === 'iwinfo' && method === 'assoclist') {
    const dev = String(params.device ?? '');
    const matching = WIFI_CLIENTS.filter((c) => c.ifname === dev);
    return ok({
      results: matching.map((c) => ({
        mac: c.mac,
        signal: c.signal,
        noise: -93,
        inactive: 120,
        connected_time: c.secs,
        authorized: true,
        rx: {
          bytes: 420_000_000,
          packets: 310_000,
          rate: c.rx,
          mhz: c.radio === 'radio2' ? 320 : c.radio === 'radio1' ? 160 : 20,
          nss: 2,
          eht: c.radio === 'radio2',
          he: c.radio !== 'radio0',
        },
        tx: {
          bytes: 980_000_000,
          packets: 640_000,
          rate: c.tx,
          mhz: c.radio === 'radio2' ? 320 : c.radio === 'radio1' ? 160 : 20,
          nss: 2,
          eht: c.radio === 'radio2',
          he: c.radio !== 'radio0',
        },
      })),
    });
  }

  if (object === 'file' && method === 'exec') {
    const cmd = String(params.command ?? '');
    if (cmd === 'nft') {
      return ok({
        code: 0,
        stdout: JSON.stringify({
          nftables: [
            {
              rule: {
                table: 'fw4',
                chain: 'input_wan',
                comment: 'Allow-DHCP-Renew',
                expr: [{ counter: { packets: 184, bytes: 61_440 } }],
              },
            },
            {
              rule: {
                table: 'fw4',
                chain: 'input_wan',
                comment: 'Allow-Ping',
                expr: [{ counter: { packets: 42, bytes: 3_528 } }],
              },
            },
            {
              rule: {
                table: 'fw4',
                chain: 'input_wan',
                comment: 'Allow WireGuard VPN',
                expr: [{ counter: { packets: 48_120, bytes: 38_420_100 } }],
              },
            },
            {
              rule: {
                table: 'fw4',
                chain: 'forward_wan',
                comment: 'Allow Remote Admin',
                expr: [{ counter: { packets: 19, bytes: 1_840 } }],
              },
            },
          ],
        }),
        stderr: '',
      });
    }
    return ok({ code: 0, stdout: 'Syntax OK\n', stderr: '' });
  }

  if (object === 'milkflint.themes' && method === 'get') {
    return ok({ theme: 'monokai-milk', custom: [] });
  }
  if (object === 'milkflint.mode' && method === 'status') {
    return ok({
      now: NOW,
      mode: 'router',
      handmade: false,
      switching: false,
      last: null,
      wan_port: 'wan',
      lan: { proto: 'static', ipaddr: '192.168.1.1', netmask: '255.255.255.0', gateway: null, dns: [] },
      lan_now: { up: true, ipaddr: '192.168.1.1', prefix: 24, gateway: null, dns: [] },
      uplink: { up: true, ipaddr: '203.0.113.10', prefix: 24, gateway: '203.0.113.1', dns: ['1.1.1.1'] },
      router_address: '192.168.1.1',
      firewall_defaults: 'defaults',
      bridge_offload: false,
      bridge_offload_available: true,
    });
  }
  if (object === 'milkflint.adminpassword' && method === 'status') return ok({ set: true });
  if (object === 'milkflint.devices' && (method === 'get' || method === 'sync')) {
    return ok({ now: NOW, retain: 2_592_000, devices: [] });
  }

  if (object === 'milkflint.contentfilter') {
    if (method === 'status') {
      return ok({
        ready: { installed: true, enabled: true, state: 'active', answered: true, intercept: true },
        stats_today: { queries: 14_820, blocked: 1_426 },
        person_ips: {
          devctl_kids: ['192.168.1.106', '192.168.1.107'],
          devctl_work: ['192.168.1.101'],
        },
        curated_lists: [],
      });
    }
    if (method === 'catalog') {
      return ok({
        groups: [
          { id: 'social_network', name: 'Social network' },
          { id: 'gaming', name: 'Gaming' },
          { id: 'streaming', name: 'Streaming & video' },
          { id: 'chat', name: 'Chat & messaging' },
        ],
        services: [
          { id: 'tiktok', name: 'TikTok', group_id: 'social_network' },
          { id: 'instagram', name: 'Instagram', group_id: 'social_network' },
          { id: 'snapchat', name: 'Snapchat', group_id: 'social_network' },
          { id: 'reddit', name: 'Reddit', group_id: 'social_network' },
          { id: 'roblox', name: 'Roblox', group_id: 'gaming' },
          { id: 'steam', name: 'Steam', group_id: 'gaming' },
          { id: 'minecraft', name: 'Minecraft', group_id: 'gaming' },
          { id: 'youtube', name: 'YouTube', group_id: 'streaming' },
          { id: 'netflix', name: 'Netflix', group_id: 'streaming' },
          { id: 'twitch', name: 'Twitch', group_id: 'streaming' },
          { id: 'discord', name: 'Discord', group_id: 'chat' },
          { id: 'bet365', name: 'Bet365', group_id: 'gambling' },
        ],
      });
    }
    if (method === 'querylog') {
      return ok({
        ok: true,
        items: [
          {
            time: new Date((NOW - 45) * 1000).toISOString(),
            domain: 'api2.musical.ly',
            client_ip: '192.168.1.106',
            client_name: 'iPad-Air-11-inch',
            person_id: 'devctl_kids',
            reason: 'FilteredBlockedService',
            rule: null,
            service_name: 'TikTok',
          },
          {
            time: new Date((NOW - 110) * 1000).toISOString(),
            domain: 'apis.roblox.com',
            client_ip: '192.168.1.107',
            client_name: 'PlayStation-5',
            person_id: 'devctl_kids',
            reason: 'FilteredBlockedService',
            rule: null,
            service_name: 'Roblox',
          },
          {
            time: new Date((NOW - 240) * 1000).toISOString(),
            domain: 'mask.icloud.com',
            client_ip: '192.168.1.106',
            client_name: 'iPad-Air-11-inch',
            person_id: 'devctl_kids',
            reason: 'FilteredBlackList',
            rule: '||mask.icloud.com^',
            service_name: null,
          },
        ],
      });
    }
    if (method === 'check_host') {
      return ok({
        ok: true,
        domain: String(params.domain ?? 'tiktok.com'),
        reason: 'FilteredBlockedService',
        rule: null,
        service_name: 'TikTok',
      });
    }
    return ok({ ok: true });
  }

  if (object === 'burrow') {
    if (method === 'providers') {
      return ok({
        providers: [
          {
            id: 'proton',
            name: 'Proton VPN',
            unavailable: false,
            capabilities: {
              login: 'browser_srp',
              hop_modes: [
                { id: 'single', label: 'Single hop' },
                { id: 'double', label: 'Secure Core (Double hop)' },
              ],
            },
          },
          {
            id: 'mullvad',
            name: 'Mullvad VPN',
            unavailable: false,
            capabilities: {
              login: 'account_number',
              hop_modes: [{ id: 'single', label: 'Single hop' }],
            },
          },
        ],
      });
    }
    if (method === 'accounts') {
      return ok({
        accounts: [
          {
            id: 'proton_main',
            label: 'Proton Unlimited',
            provider: 'proton',
            provider_name: 'Proton VPN',
            available: true,
            held: false,
            instances: ['proton_eu'],
            login: 'alex@proton.me',
          },
        ],
      });
    }
    if (method === 'session_state') {
      return ok({ logged_in: true, username: 'alex@proton.me' });
    }
    if (method === 'instances') {
      return ok({
        instances: [
          {
            instance: 'proton_eu',
            provider: 'proton',
            account: 'proton_main',
            account_label: 'Proton Unlimited',
            state: 'connected',
            enabled: true,
            configured: true,
            gateway: 'ch-zrh-04.protonvpn.net',
            endpoint: '185.159.157.42:51820',
            latest_handshake_seconds: 18,
            action_required: null,
            account_pending: null,
            routing: {
              mode: 'selected',
              source_networks: ['lan', 'guest'],
              killswitch: true,
              ipv6_block: true,
            },
          },
        ],
      });
    }
    if (method === 'instance_settings') {
      return ok({
        settings: {
          instance: 'proton_eu',
          account: 'proton_main',
          source_networks: ['lan', 'guest'],
          locations: ['CH', 'DK', 'SE', 'NL', 'DE'],
          entry_locations: ['SE', 'IS'],
          routing_table: '100',
          mtu: 1420,
          hop_mode: 'double',
          country_code: 'CH',
          city_code: 'ZRH',
          exit_mode: 'country',
          fixed_server: '',
          entry_mode: 'auto',
          entry_fixed_server: '',
          rotation_enabled: true,
          rotation_mode: 'interval',
          rotation_interval: 24,
          rotation_time: '04:00',
          watchdog: true,
          verify_timeout: 30,
          max_retries: 3,
          auto_routing: true,
          killswitch: true,
          ipv6_mode: 'block',
          require_ipv6: false,
          vpn_dns: '10.2.0.1',
        },
      });
    }
    return ok({ ok: true });
  }

  if (object === 'milkflint.diagnostics') {
    if (method === 'overview') {
      return ok({
        mode: 'router',
        wan: {
          iface: 'wan',
          up: true,
          proto: 'dhcp',
          device: 'wan',
          ipv4: '203.0.113.10',
          ipv6: '2001:db8::10',
          gateway4: '203.0.113.1',
          gateway6: 'fe80::1',
          uptime: 259_200,
        },
        dns_servers: ['127.0.0.1', '1.1.1.1', '9.9.9.9'],
        checks: {
          gateway: { target: '203.0.113.1', ok: true, rtt_ms: 1.4 },
          internet: { target: '1.1.1.1', ok: true, rtt_ms: 8.2 },
          dns: { host: 'one.one.one.one', ok: true, rtt_ms: 4.1, addresses: ['1.1.1.1', '1.0.0.1'] },
        },
        neighbors: WIFI_CLIENTS.map((c) => ({
          ip: c.ip,
          mac: c.mac,
          dev: 'br-lan',
          family: 'ipv4',
          state: 'REACHABLE',
        })).concat([
          { ip: 'fd00::50', mac: '5c:e9:1e:00:08:a8', dev: 'br-lan', family: 'ipv6', state: 'REACHABLE' },
          { ip: 'fe80::1', mac: '94:83:c4:ff:01:01', dev: 'wan', family: 'ipv6', state: 'STALE' },
        ]),
        routes: {
          ipv4: [
            'default via 203.0.113.1 dev wan proto dhcp src 203.0.113.10 metric 10',
            '192.168.1.0/24 dev br-lan proto kernel scope link src 192.168.1.1',
          ],
          ipv6: ['default via fe80::1 dev wan proto ra metric 512', 'fd00::/64 dev br-lan proto static metric 1024'],
        },
      });
    }
    if (method === 'run') {
      return ok({
        tool: String(params.tool ?? 'ping'),
        target: String(params.target ?? '1.1.1.1'),
        family: String(params.family ?? 'ipv4'),
        exit_code: 0,
        duration_ms: 210,
        truncated: false,
        timed_out: false,
        output: [
          'PING 1.1.1.1 (1.1.1.1): 56 data bytes',
          '64 bytes from 1.1.1.1: seq=0 ttl=57 time=8.120 ms',
          '64 bytes from 1.1.1.1: seq=1 ttl=57 time=8.290 ms',
          '64 bytes from 1.1.1.1: seq=2 ttl=57 time=7.940 ms',
          '64 bytes from 1.1.1.1: seq=3 ttl=57 time=8.450 ms',
          '',
          '--- 1.1.1.1 ping statistics ---',
          '4 packets transmitted, 4 packets received, 0% packet loss',
          'round-trip min/avg/max = 7.940/8.200/8.450 ms',
        ].join('\n'),
        records: { A: ['1.1.1.1', '1.0.0.1'] },
        resolved: ['1.1.1.1'],
      });
    }
  }

  if (object === 'milkflint.wifi_health' && method === 'status') {
    return ok({
      wpad_full: true,
      usteer_installed: true,
      usteer_running: true,
      ifaces: [
        {
          name: 'wifinet0',
          device: 'radio0',
          ssid: 'MilkFlint',
          disabled: false,
          ieee80211r: true,
          ieee80211k: true,
          bss_transition: true,
          mobility_domain: 'a1b2',
          ft_over_ds: true,
        },
        {
          name: 'wifinet1',
          device: 'radio1',
          ssid: 'MilkFlint',
          disabled: false,
          ieee80211r: true,
          ieee80211k: true,
          bss_transition: true,
          mobility_domain: 'a1b2',
          ft_over_ds: true,
        },
        {
          name: 'wifinet2',
          device: 'radio2',
          ssid: 'MilkFlint-6G',
          disabled: false,
          ieee80211r: true,
          ieee80211k: true,
          bss_transition: true,
          mobility_domain: 'a1b2',
          ft_over_ds: true,
        },
      ],
      neighbors: [
        { bssid: '94:83:c4:11:22:33', ssid: 'MilkFlint', freq: 5180, signal: -58, load: 14, roam_events: 5 },
        { bssid: '94:83:c4:44:55:66', ssid: 'MilkFlint', freq: 6135, signal: -64, load: 9, roam_events: 3 },
      ],
      mesh: {
        installed: true,
        running: true,
        auto_config: true,
        portal_detect: '1',
        peers: [
          { id: 'peer-1', hostname: 'AP-Living', mac: '94:83:c4:11:22:33', signal: -58, metric: 112 },
          { id: 'peer-2', hostname: 'AP-Office', mac: '94:83:c4:44:55:66', signal: -64, metric: 185 },
        ],
      },
      events: [
        { raw: 'daemon.info hostapd: phy1-ap0: STA 5c:e9:1e:00:06:a6 IEEE 802.11: associated (aid 2, FT)', source: 'syslog' },
        {
          raw: 'daemon.notice usteer: steered 5c:e9:1e:00:04:a4 to 6 GHz AP-Living via BSS Transition Request',
          source: 'syslog',
        },
        {
          raw: 'daemon.info hostapd: phy0-ap0: STA 94:83:c4:77:00:01 weak signal -79 dBm (retry rate elevated)',
          source: 'syslog',
        },
        { raw: 'kern.info mt7996e: phy0-dfs CAC completed cleanly on 5180 MHz, 160 MHz active', source: 'syslog' },
      ],
    });
  }

  if (object === 'milkflint.upnp' && method === 'mappings') {
    return ok({
      mappings: [
        {
          family: 'ipv4',
          proto: 'UDP',
          ext_port: 3074,
          int_addr: '192.168.1.107',
          int_port: 3074,
          remaining: 4_200,
          description: 'PlayStation Network',
        },
        {
          family: 'ipv4',
          proto: 'TCP',
          ext_port: 27036,
          int_addr: '192.168.1.101',
          int_port: 27036,
          remaining: 2_850,
          description: 'Steam Remote Play',
        },
        {
          family: 'ipv6',
          proto: 'TCP',
          ext_port: 51413,
          int_addr: 'fd00::50',
          int_port: 51413,
          remaining: 1_920,
          description: 'Transmission IPv6 (PCP)',
          remote_addr: '2001:db8::42',
          uid: 12,
        },
        {
          family: 'ipv6',
          proto: 'UDP',
          ext_port: 41641,
          int_addr: 'fd00::61',
          int_port: 41641,
          remaining: 3_540,
          description: 'Tailscale Peer Relay (PCP)',
          uid: 14,
        },
      ],
    });
  }

  return ok({});
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url?.startsWith('/ubus') && req.method === 'POST') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      const items = Array.isArray(body) ? body : [body];
      const out = items.map((r) => {
        const [, obj, meth, args] = r.params ?? [];
        return { jsonrpc: '2.0', id: r.id ?? 0, result: handleCall(obj, meth, args ?? {}) };
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(Array.isArray(body) ? out : out[0]));
    });
    return;
  }
  if (req.url === '/cgi-bin/milkflint-device-control' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ip: '192.168.1.101', mac: '5c:e9:1e:00:01:a1' }));
    return;
  }

  let urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/' || urlPath === '/milkflint' || urlPath === '/milkflint/') {
    urlPath = '/index.html';
  } else if (urlPath.startsWith('/milkflint/')) {
    urlPath = urlPath.slice('/milkflint'.length);
  }
  const filePath = path.join(HTDOCS, urlPath === '/' ? 'index.html' : urlPath);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  deviceScaleFactor: 2,
  colorScheme: 'dark',
});
const page = await context.newPage();

const errors = [];
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
page.on('response', (res) => {
  if (res.status() >= 400) errors.push(`http ${res.status()}: ${res.url()}`);
});

async function openAndWait(hash, settleMs = 700) {
  await page.goto(`http://127.0.0.1:${PORT}/milkflint/${hash}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(settleMs);
  const state = await page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    dark: document.documentElement.getAttribute('data-darkmode'),
  }));
  if (state.theme !== 'monokai-milk' || state.dark !== 'true') {
    throw new Error(`Expected monokai-milk dark on ${hash}, got ${JSON.stringify(state)}`);
  }
}

async function capture(fileName) {
  const dest = path.join(OUT, fileName);
  await page.screenshot({ path: dest, fullPage: false, type: 'png' });
  console.log('wrote', fileName, fs.statSync(dest).size);
}

// Log in once on initial load (persists session in localStorage/sessionStorage)
await openAndWait('#/', 600);
const pw = page.locator('input[type="password"]');
if (await pw.count()) {
  await pw.fill('sim');
  await page
    .getByRole('button', { name: /log in|sign in|continue/i })
    .first()
    .click();
  await page.waitForTimeout(800);
}

// 1. Content Filtering (#/content-filtering)
await openAndWait('#/content-filtering', 900);
await capture('content-filtering-monokai-dark.png');

// 2. Burrow VPN (#/burrow-vpn) — scroll slightly so Provider accounts + Tunnel instances/Connected tunnel show nicely
await openAndWait('#/burrow-vpn', 900);
await capture('burrow-vpn-monokai-dark.png');

// 3. Network Diagnostics (#/network-diagnostics) — run Ping first so result cards show
await openAndWait('#/network-diagnostics', 800);
const pingRun = page.getByRole('button', { name: /run ping/i });
if (await pingRun.count()) {
  await pingRun.first().click();
  await page.waitForTimeout(800);
}
await capture('network-diagnostics-monokai-dark.png');

// 4. Wi-Fi Health (#/wifi-health)
await openAndWait('#/wifi-health', 900);
await capture('wifi-health-monokai-dark.png');

// 5. Firewall Change Preview (#/firewall) — open Allow Remote Admin sheet and scroll Change preview into full view
await openAndWait('#/firewall', 900);
const editBtn = page.getByRole('button', { name: /edit allow remote admin/i });
if (await editBtn.count()) {
  await editBtn.first().click();
  await page.waitForTimeout(700);
  const preview = page.getByText('Change preview').first();
  if (await preview.count()) {
    await preview.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
  }
}
await capture('firewall-preview-monokai-dark.png');

// 6. UPnP (#/upnp) — IPv4 + IPv6 PCP pinholes
await openAndWait('#/upnp', 900);
await capture('upnp-monokai-dark.png');

await context.close();
await browser.close();
server.close();

if (errors.length > 0) {
  console.error('ERRORS DETECTED:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('ALL 6 SCREENSHOTS CAPTURED CLEANLY');
