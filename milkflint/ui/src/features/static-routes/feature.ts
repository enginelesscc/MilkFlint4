import { tr } from '@/lib/i18n';
import { RouteIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'static-routes',
  get title(): string {
    return tr('Static routes');
  },
  get description(): string {
    return tr('Add persistent IPv4 and IPv6 routes for downstream networks and gateways.');
  },
  icon: RouteIcon,
  group: 'network',
  order: 48,
  page: lazyPage(
    () => import('./page'),
    (m) => m.StaticRoutesPage,
  ),
} satisfies Feature;
