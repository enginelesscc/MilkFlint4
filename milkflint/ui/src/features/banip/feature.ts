import { tr } from '@/lib/i18n';
import { ShieldXIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'banip',
  title: 'banIP',
  get description(): string {
    return tr('Block unwanted traffic by IP address, network or domain.');
  },
  icon: ShieldXIcon,
  group: 'security',
  order: 50,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.BanipPage,
  ),
} satisfies Feature;
