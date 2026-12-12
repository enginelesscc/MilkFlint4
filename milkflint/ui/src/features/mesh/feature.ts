import { tr } from '@/lib/i18n';
import { WaypointsIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'mesh',
  title: 'Mesh',
  get description(): string {
    return tr('Set up an 802.11s mesh network with mesh11sd.');
  },
  icon: WaypointsIcon,
  group: 'wifi',
  order: 30,
  page: lazyPage(
    () => import('./page'),
    (m) => m.MeshPage,
  ),
} satisfies Feature;
