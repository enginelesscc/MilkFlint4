import { tr } from '@/lib/i18n';
import { LayoutDashboardIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'dashboard',
  get title(): string {
    return tr('Home');
  },
  get description(): string {
    return tr('Live connection status, traffic and device activity.');
  },
  icon: LayoutDashboardIcon,
  order: 0,
  page: lazyPage(
    () => import('./page'),
    (m) => m.DashboardPage,
  ),
} satisfies Feature;
