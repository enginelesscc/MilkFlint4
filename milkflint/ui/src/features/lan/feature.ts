import { tr } from '@/lib/i18n';
import { NetworkIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'lan',
  title: 'LAN',
  get description(): string {
    return tr('Set the router’s local address and DHCP range. Review leases and active connections.');
  },
  icon: NetworkIcon,
  group: 'network',
  order: 30,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.LanPage,
  ),
} satisfies Feature;
