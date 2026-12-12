import { MonitorIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'lcd-setup',
  title: 'LCD Setup',
  description: 'Adjust the Flint 4 touchscreen, lock screen and sleep settings.',
  icon: MonitorIcon,
  group: 'system',
  order: 35,
  page: lazyPage(
    () => import('./page'),
    (m) => m.LcdSetupPage,
  ),
} satisfies Feature;
