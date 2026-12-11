import { RouteIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'static-routes',
  title: 'Static routes',
  description: 'Custom IPv4 and IPv6 routing table rules for downstream subnets and gateways.',
  icon: RouteIcon,
  group: 'network',
  order: 48,
  page: lazyPage(
    () => import('./page'),
    (m) => m.StaticRoutesPage,
  ),
} satisfies Feature;
