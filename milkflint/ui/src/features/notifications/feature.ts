import { tr } from '@/lib/i18n';
import { BellRingIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'notifications',
  get title(): string {
    return tr('Notifications');
  },
  get description(): string {
    return tr('Send selected router events to your ntfy server.');
  },
  icon: BellRingIcon,
  group: 'system',
  order: 45,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.NotificationsPage,
  ),
} satisfies Feature;
