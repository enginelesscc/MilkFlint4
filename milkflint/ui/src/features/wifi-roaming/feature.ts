import { tr } from '@/lib/i18n';
import { RouteIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-roaming',
  get title(): string {
    return tr('Wi-Fi roaming');
  },
  get description(): string {
    return tr('Configure how devices switch between access points.');
  },
  icon: RouteIcon,
  group: 'wifi',
  order: 25,
  page: lazyPage(
    () => import('./page'),
    (m) => m.WifiRoamingPage,
  ),
} satisfies Feature;
