import { RouteIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-roaming',
  title: 'Wi-Fi roaming',
  description: 'Configure how devices switch between access points.',
  icon: RouteIcon,
  group: 'wifi',
  order: 25,
  page: lazyPage(
    () => import('./page'),
    (m) => m.WifiRoamingPage,
  ),
} satisfies Feature;
