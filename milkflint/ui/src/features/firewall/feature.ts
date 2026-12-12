import { tr } from '@/lib/i18n';
import { BrickWallIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'firewall',
  title: 'Firewall',
  get description(): string {
    return tr('Control traffic between the internet, the router and your local networks.');
  },
  icon: BrickWallIcon,
  group: 'security',
  order: 10,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.FirewallPage,
  ),
} satisfies Feature;
