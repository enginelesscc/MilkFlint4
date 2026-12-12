import { tr } from '@/lib/i18n';
import { UsersIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-guest',
  get title(): string {
    return tr('Guest Wi-Fi');
  },
  get description(): string {
    return tr('Create isolated Wi-Fi networks for visitors or smart home devices.');
  },
  icon: UsersIcon,
  group: 'wifi',
  order: 20,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.GuestWifiPage,
  ),
} satisfies Feature;
