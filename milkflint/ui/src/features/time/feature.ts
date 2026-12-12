import { tr } from '@/lib/i18n';
import { ClockIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'time',
  get title(): string {
    return tr('Name & time');
  },
  get description(): string {
    return tr('Set the router’s hostname, time zone and clock.');
  },
  icon: ClockIcon,
  group: 'system',
  order: 40,
  page: lazyPage(
    () => import('./page'),
    (m) => m.TimePage,
  ),
} satisfies Feature;
