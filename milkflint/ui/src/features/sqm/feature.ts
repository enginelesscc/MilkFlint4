import { GaugeIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'sqm',
  title: 'Smart Queue',
  description: 'Reduce latency on busy connections with Smart Queue Management (SQM) and CAKE.',
  icon: GaugeIcon,
  group: 'speed',
  order: 10,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.SqmPage,
  ),
} satisfies Feature;
