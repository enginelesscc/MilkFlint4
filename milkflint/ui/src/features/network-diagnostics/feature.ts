import { tr } from '@/lib/i18n';
import { ActivityIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'network-diagnostics',
  get title(): string {
    return tr('Network diagnostics');
  },
  get description(): string {
    return tr('Test connectivity and DNS, trace routes and view neighbouring devices.');
  },
  icon: ActivityIcon,
  group: 'network',
  order: 50,
  page: lazyPage(
    () => import('./page'),
    (m) => m.NetworkDiagnosticsPage,
  ),
} satisfies Feature;
