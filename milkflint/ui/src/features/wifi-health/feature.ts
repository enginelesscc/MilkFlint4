import { HeartPulseIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-health',
  title: 'Wi-Fi health',
  description: 'Check signal quality, roaming, mesh connections and recent disconnects.',
  icon: HeartPulseIcon,
  group: 'wifi',
  order: 35,
  page: lazyPage(
    () => import('./page'),
    (m) => m.WifiHealthPage,
  ),
} satisfies Feature;
