import { SplitIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'mwan3',
  title: 'Multi-WAN',
  description: 'Monitor multiple internet connections and configure failover, load balancing and traffic rules.',
  icon: SplitIcon,
  group: 'network',
  order: 49,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.Mwan3Page,
  ),
} satisfies Feature;
