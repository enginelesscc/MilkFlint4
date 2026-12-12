import { tr } from '@/lib/i18n';
import { RadarIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-scan',
  get title(): string {
    return tr('Nearby networks');
  },
  get description(): string {
    return tr('Scan nearby networks, compare channel activity and check for radar on 5 GHz.');
  },
  icon: RadarIcon,
  group: 'wifi',
  order: 40,
  page: lazyPage(
    () => import('./page'),
    (m) => m.NearbyPage,
  ),
} satisfies Feature;
