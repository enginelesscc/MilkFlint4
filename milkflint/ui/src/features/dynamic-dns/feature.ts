import { RefreshCwIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'dynamic-dns',
  title: 'Dynamic DNS',
  description: 'Keep a hostname up to date when your public IP address changes.',
  icon: RefreshCwIcon,
  group: 'network',
  order: 40,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.DynamicDnsPage,
  ),
} satisfies Feature;
