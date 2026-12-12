import { tr } from '@/lib/i18n';
import { ArrowRightLeftIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'port-forwards',
  get title(): string {
    return tr('Port forwards');
  },
  get description(): string {
    return tr('Forward incoming connections on selected ports to a device on your network.');
  },
  icon: ArrowRightLeftIcon,
  group: 'security',
  order: 20,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.PortForwardsPage,
  ),
} satisfies Feature;
