// Parts of a page the menu's search opens directly: a tab, or a card the page
// scrolls to, at #/<page>/<id>. Each page reads that id from its address
// (lib/router's tabFrom, or its own effect for a card). Keywords as in
// keywords.ts: other words for what it is, lower case.
import { tr } from '@/lib/i18n';
import type { FeatureId } from './ids';

export interface Section {
  page: FeatureId;
  /** What follows the page's id in the address. */
  id: string;
  title: string;
  keywords: string;
}

export const sections: readonly Section[] = [
  // Nearby networks' tabs (wifi-scan/page.tsx)
  {
    page: 'wifi-scan',
    id: 'radar',
    get title(): string {
      return tr('Radar scan');
    },
    keywords: 'radar dfs weather channel check listen 5 ghz',
  },
  // Logs' tabs (logs/page.tsx)
  {
    page: 'logs',
    id: 'system',
    get title(): string {
      return tr('System log');
    },
    keywords: 'syslog logread messages events',
  },
  {
    page: 'logs',
    id: 'kernel',
    get title(): string {
      return tr('Kernel log');
    },
    keywords: 'dmesg kernel driver',
  },
  {
    page: 'logs',
    id: 'wifi',
    get title(): string {
      return tr('Wi-Fi log');
    },
    keywords: 'wireless hostapd connects disconnects roaming',
  },
  {
    page: 'logs',
    id: 'radar',
    get title(): string {
      return tr('Radar log');
    },
    keywords: 'radar dfs weather channel check',
  },
  {
    page: 'logs',
    id: 'debug',
    get title(): string {
      return tr('Debug log');
    },
    keywords: 'debug counters snapshot dropout',
  },
  {
    page: 'logs',
    id: 'dns',
    get title(): string {
      return tr('DNS log');
    },
    keywords: 'dns slow lookups queries',
  },
  {
    page: 'logs',
    id: 'banip',
    get title(): string {
      return tr('banIP log');
    },
    keywords: 'banip blocked blocks',
  },
  {
    page: 'logs',
    id: 'crash',
    get title(): string {
      return tr('Crash reports');
    },
    keywords: 'crash crashes oops panic kfence memory errors',
  },
  // banIP's tabs (banip/page.tsx)
  {
    page: 'banip',
    id: 'lists',
    get title(): string {
      return tr('Your lists');
    },
    keywords: 'allowlist blocklist allow block own addresses',
  },
  {
    page: 'banip',
    id: 'activity',
    get title(): string {
      return tr('Activity');
    },
    keywords: 'blocked hits recent attacks',
  },
  // Firewall's tabs (firewall/page.tsx)
  {
    page: 'firewall',
    id: 'zones',
    get title(): string {
      return tr('Zones');
    },
    keywords: 'zone lan wan guest forwarding masquerade',
  },
  // cards a page scrolls to (admin-password/page.tsx)
  { page: 'admin-password', id: 'https', title: 'HTTPS', keywords: 'https certificate tls ssl redirect secure' },
  { page: 'admin-password', id: 'ssh', title: 'SSH', keywords: 'ssh dropbear port password auth gateway keys' },
  {
    page: 'admin-password',
    id: 'ssh-keys',
    get title(): string {
      return tr('SSH keys');
    },
    keywords: 'ssh keys authorized_keys dropbear public key fingerprint',
  },
  // Startup's tabs (startup/page.tsx)
  {
    page: 'startup',
    id: 'services',
    get title(): string {
      return tr('Services');
    },
    keywords: 'init.d enable disable start stop restart reload boot',
  },
  {
    page: 'startup',
    id: 'local',
    get title(): string {
      return tr('Local startup');
    },
    keywords: 'rc.local boot script commands shell',
  },
  // Interfaces & Devices tabs (network-devices/page.tsx)
  {
    page: 'network-devices',
    id: 'devices',
    get title(): string {
      return tr('Network devices');
    },
    keywords: 'mac address clone override mtu vlan bridge',
  },
  {
    page: 'network-devices',
    id: 'interfaces',
    get title(): string {
      return tr('Logical interfaces');
    },
    keywords: 'interface up down restart dhcp static proto',
  },
  // System Overview installed packages & processes
  {
    page: 'system-overview',
    id: 'packages',
    get title(): string {
      return tr('Installed packages');
    },
    keywords: 'software packages apk opkg installed versions',
  },
  {
    page: 'system-overview',
    id: 'processes',
    get title(): string {
      return tr('Processes');
    },
    keywords: 'processes top pid cpu memory kill terminate signal',
  },
];
