import { tr } from '@/lib/i18n';
import { MonitorSmartphoneIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'clients',
  get title(): string {
    return tr('All devices');
  },
  get description(): string {
    return tr('Rename devices, reserve IP addresses and manage network access.');
  },
  icon: MonitorSmartphoneIcon,
  group: 'devices',
  order: 10,
  page: lazyPage(
    () => import('./page'),
    (m) => m.ClientsPage,
  ),
} satisfies Feature;
