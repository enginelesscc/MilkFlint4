import { ShieldCheckIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'content-filtering',
  title: 'Content filtering',
  description: 'Block adult sites, malware, gambling, apps and custom domains network-wide or per person.',
  icon: ShieldCheckIcon,
  group: 'security',
  order: 35,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.ContentFilteringPage,
  ),
} satisfies Feature;
