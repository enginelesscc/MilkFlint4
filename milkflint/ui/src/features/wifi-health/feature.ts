import { HeartPulseIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-health',
  title: 'Wi-Fi health',
  description: 'Link quality, weak clients, roaming, steering, mesh, and recent disconnects.',
  icon: HeartPulseIcon,
  group: 'wifi',
  order: 35,
  page: lazyPage(
    () => import('./page'),
    (m) => m.WifiHealthPage,
  ),
} satisfies Feature;
