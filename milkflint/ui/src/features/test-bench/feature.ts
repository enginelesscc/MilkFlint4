import { FlaskConicalIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'test-bench',
  title: 'Test bench',
  description: 'Test speed, latency and DNS from several devices while monitoring the router.',
  icon: FlaskConicalIcon,
  group: 'speed',
  order: 30,
  page: lazyPage(
    () => import('./page'),
    (m) => m.TestBenchPage,
  ),
} satisfies Feature;
