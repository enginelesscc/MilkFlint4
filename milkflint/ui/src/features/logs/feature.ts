import { tr } from '@/lib/i18n';
import { ScrollTextIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'logs',
  get title(): string {
    return tr('Logs');
  },
  get description(): string {
    return tr('Review system events, Wi-Fi activity, DNS lookups and crash reports.');
  },
  icon: ScrollTextIcon,
  group: 'system',
  order: 60,
  page: lazyPage(
    () => import('./page'),
    (m) => m.LogsPage,
  ),
} satisfies Feature;
