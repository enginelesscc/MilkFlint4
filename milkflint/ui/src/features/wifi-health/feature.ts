import { tr } from '@/lib/i18n';
import { HeartPulseIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-health',
  get title(): string {
    return tr('Wi-Fi health');
  },
  get description(): string {
    return tr('Check signal quality, roaming, mesh connections and recent disconnects.');
  },
  icon: HeartPulseIcon,
  group: 'wifi',
  order: 35,
  page: lazyPage(
    () => import('./page'),
    (m) => m.WifiHealthPage,
  ),
} satisfies Feature;
