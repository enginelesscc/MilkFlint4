import { ShieldUserIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'device-control',
  title: 'Device control',
  description: 'Schedule or pause internet access for individual devices or groups.',
  icon: ShieldUserIcon,
  group: 'devices',
  order: 15,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.DeviceControlPage,
  ),
} satisfies Feature;
