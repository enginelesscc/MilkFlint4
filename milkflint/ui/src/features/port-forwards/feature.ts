import { ArrowRightLeftIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'port-forwards',
  title: 'Port forwards',
  description: 'Forward incoming connections on selected ports to a device on your network.',
  icon: ArrowRightLeftIcon,
  group: 'security',
  order: 20,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.PortForwardsPage,
  ),
} satisfies Feature;
