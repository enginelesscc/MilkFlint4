import { tr } from '@/lib/i18n';
import { RadioTowerIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'wifi',
  get title(): string {
    return tr('Networks & radios');
  },
  get description(): string {
    return tr('Set the network name, security and radio options for each band.');
  },
  icon: RadioTowerIcon,
  group: 'wifi',
  order: 10,
  page: lazyPage(
    () => import('./page'),
    (m) => m.WifiPage,
  ),
} satisfies Feature;
