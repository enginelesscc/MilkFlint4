import { tr } from '@/lib/i18n';
import { CpuIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-driver',
  get title(): string {
    return tr('Wi-Fi driver');
  },
  get description(): string {
    return tr('Configure airtime sharing, power saving and traffic priorities for each Wi-Fi band.');
  },
  icon: CpuIcon,
  group: 'advanced',
  order: 20,
  page: lazyPage(
    () => import('./page'),
    (m) => m.WifiDriverPage,
  ),
} satisfies Feature;
