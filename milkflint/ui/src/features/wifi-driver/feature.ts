import { CpuIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi-driver',
  title: 'Wi-Fi driver',
  description: 'Configure airtime sharing, power saving and traffic priorities for each Wi-Fi band.',
  icon: CpuIcon,
  group: 'advanced',
  order: 20,
  page: lazyPage(
    () => import('./page'),
    (m) => m.WifiDriverPage,
  ),
} satisfies Feature;
