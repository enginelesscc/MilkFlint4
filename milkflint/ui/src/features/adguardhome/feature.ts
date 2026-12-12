import { tr } from '@/lib/i18n';
import { ShieldBanIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'adguardhome',
  title: 'AdGuard Home',
  get description(): string {
    return tr('Block ads and trackers with AdGuard Home.');
  },
  icon: ShieldBanIcon,
  group: 'security',
  order: 40,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.AdGuardHomePage,
  ),
} satisfies Feature;
