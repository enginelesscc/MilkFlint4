import { tr } from '@/lib/i18n';
import { RouterIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'mode',
  get title(): string {
    return tr('Operating mode');
  },
  get description(): string {
    return tr('Use the Flint 4 as your main router or as an access point on an existing network.');
  },
  icon: RouterIcon,
  group: 'network',
  order: 45,
  page: lazyPage(
    () => import('./page'),
    (m) => m.ModePage,
  ),
} satisfies Feature;
