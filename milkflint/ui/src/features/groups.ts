import { tr } from '@/lib/i18n';
import {
  GaugeIcon,
  GlobeLockIcon,
  MonitorSmartphoneIcon,
  NetworkIcon,
  SettingsIcon,
  ShieldIcon,
  SlidersHorizontalIcon,
  WifiIcon,
} from 'lucide-react';
import type { Group } from './types';

// The menu, by task: what people do every day first, then what they set up
// once, then the router itself. Top-level pages (Home, Internet) share the
// order scale with the groups.
export const groups: readonly Group[] = [
  {
    id: 'devices',
    get title(): string {
      return tr('Devices');
    },
    icon: MonitorSmartphoneIcon,
    order: 10,
    band: 'everyday',
  },
  {
    id: 'wifi',
    get title(): string {
      return tr('Wi-Fi');
    },
    icon: WifiIcon,
    order: 20,
    band: 'everyday',
  },
  {
    id: 'speed',
    get title(): string {
      return tr('Speed & latency');
    },
    icon: GaugeIcon,
    order: 40,
    band: 'everyday',
  },
  {
    id: 'network',
    get title(): string {
      return tr('Network');
    },
    icon: NetworkIcon,
    order: 50,
    band: 'setup',
  },
  {
    id: 'security',
    get title(): string {
      return tr('Security');
    },
    icon: ShieldIcon,
    order: 60,
    band: 'setup',
  },
  { id: 'vpn', title: 'VPN', icon: GlobeLockIcon, order: 70, band: 'setup' },
  { id: 'system', title: 'System', icon: SettingsIcon, order: 80, band: 'router' },
  {
    id: 'advanced',
    get title(): string {
      return tr('Advanced');
    },
    icon: SlidersHorizontalIcon,
    order: 90,
    band: 'router',
  },
];
