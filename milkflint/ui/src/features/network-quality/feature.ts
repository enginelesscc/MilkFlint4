import { tr } from '@/lib/i18n';
import { RadarIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'network-quality',
  get title(): string {
    return tr('Network quality');
  },
  get description(): string {
    return tr('Track latency to your gateway, internet destinations and DNS servers.');
  },
  icon: RadarIcon,
  group: 'speed',
  order: 20,
  page: lazyPage(
    () => import('./page'),
    (m) => m.NetworkQualityPage,
  ),
} satisfies Feature;
