import { tr } from '@/lib/i18n';
import { SatelliteDishIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'radar-scan',
  get title(): string {
    return tr('Radar scan');
  },
  get description(): string {
    return tr('Scan 5 GHz channels for radar and review detections.');
  },
  icon: SatelliteDishIcon,
  group: 'wifi',
  order: 40,
  // a tab of Nearby networks (#/wifi-scan/radar); this address opens it
  inMenu: false,
  page: lazyPage(
    () => import('./page'),
    (m) => m.RadarScanPage,
  ),
} satisfies Feature;
