import { LayoutDashboardIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'dashboard',
  title: 'Home',
  description: 'Live connection status, traffic and device activity.',
  icon: LayoutDashboardIcon,
  order: 0,
  page: lazyPage(
    () => import('./page'),
    (m) => m.DashboardPage,
  ),
} satisfies Feature;
