import { tr } from '@/lib/i18n';
import { MonitorIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'lcd-setup',
  get title(): string {
    return tr('LCD Setup');
  },
  get description(): string {
    return tr('Adjust the Flint 4 touchscreen, lock screen and sleep settings.');
  },
  icon: MonitorIcon,
  group: 'system',
  order: 35,
  page: lazyPage(
    () => import('./page'),
    (m) => m.LcdSetupPage,
  ),
} satisfies Feature;
