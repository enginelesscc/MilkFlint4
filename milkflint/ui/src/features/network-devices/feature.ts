import { tr } from '@/lib/i18n';
import { EthernetPortIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'network-devices',
  get title(): string {
    return tr('Interfaces & devices');
  },
  get description(): string {
    return tr('Manage network interfaces, ports, bridges, VLANs, MAC addresses and MTU.');
  },
  icon: EthernetPortIcon,
  group: 'network',
  order: 45,
  page: lazyPage(
    () => import('./page'),
    (m) => m.NetworkDevicesPage,
  ),
} satisfies Feature;
