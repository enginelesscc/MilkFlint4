import { ScrollTextIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'logs',
  title: 'Logs',
  description: 'Review system events, Wi-Fi activity, DNS lookups and crash reports.',
  icon: ScrollTextIcon,
  group: 'system',
  order: 60,
  page: lazyPage(
    () => import('./page'),
    (m) => m.LogsPage,
  ),
} satisfies Feature;
