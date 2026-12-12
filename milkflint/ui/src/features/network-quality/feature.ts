import { RadarIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'network-quality',
  title: 'Network quality',
  description: 'Track latency to your gateway, internet destinations and DNS servers.',
  icon: RadarIcon,
  group: 'speed',
  order: 20,
  page: lazyPage(
    () => import('./page'),
    (m) => m.NetworkQualityPage,
  ),
} satisfies Feature;
