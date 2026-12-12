import { tr } from '@/lib/i18n';
import { ServerIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'dns',
  title: 'DNS',
  get description(): string {
    return tr('Configure DNS servers, encryption, filtering and local hostnames.');
  },
  icon: ServerIcon,
  group: 'network',
  order: 10,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.DnsPage,
  ),
} satisfies Feature;
