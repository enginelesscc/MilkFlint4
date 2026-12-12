import { RadarIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-scan',
  title: 'Nearby networks',
  description: 'Scan nearby networks, compare channel activity and check for radar on 5 GHz.',
  icon: RadarIcon,
  group: 'wifi',
  order: 40,
  page: lazyPage(
    () => import('./page'),
    (m) => m.NearbyPage,
  ),
} satisfies Feature;
