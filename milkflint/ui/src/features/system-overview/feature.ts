import { tr } from '@/lib/i18n';
import { RouterIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'system-overview',
  get title(): string {
    return tr('About this router');
  },
  get description(): string {
    return tr('View hardware details, firmware and resource usage.');
  },
  icon: RouterIcon,
  group: 'system',
  order: 10,
  page: lazyPage(
    () => import('./page'),
    (m) => m.SystemOverviewPage,
  ),
} satisfies Feature;
