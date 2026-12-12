import { GlobeIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'internet',
  title: 'Internet',
  description: 'Configure your internet connection and DNS servers.',
  icon: GlobeIcon,
  order: 30,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.InternetPage,
  ),
} satisfies Feature;
