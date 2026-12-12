import { tr } from '@/lib/i18n';
import { CloudUploadIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'upgrade',
  get title(): string {
    return tr('Upgrade');
  },
  get description(): string {
    return tr('Install a new firmware image.');
  },
  icon: CloudUploadIcon,
  group: 'system',
  order: 20,
  page: lazyPage(
    () => import('./page'),
    (m) => m.UpgradePage,
  ),
} satisfies Feature;
