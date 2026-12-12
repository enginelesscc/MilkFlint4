import { tr } from '@/lib/i18n';
import { ShieldCheckIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'content-filtering',
  get title(): string {
    return tr('Content filtering');
  },
  get description(): string {
    return tr('Block sites and apps across the network or set separate rules for each person.');
  },
  icon: ShieldCheckIcon,
  group: 'security',
  order: 35,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.ContentFilteringPage,
  ),
} satisfies Feature;
