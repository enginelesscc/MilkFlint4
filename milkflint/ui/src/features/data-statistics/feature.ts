import { tr } from '@/lib/i18n';
import { ChartColumnIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'data-statistics',
  get title(): string {
    return tr('Data usage');
  },
  get description(): string {
    return tr('Compare download and upload totals by device and type of traffic.');
  },
  icon: ChartColumnIcon,
  group: 'devices',
  order: 20,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.DataStatisticsPage,
  ),
} satisfies Feature;
