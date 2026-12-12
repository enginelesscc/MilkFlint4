import { tr } from '@/lib/i18n';
import { KeyRoundIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'admin-password',
  get title(): string {
    return tr('Router access');
  },
  get description(): string {
    return tr('Manage the root password, HTTPS, SSH access and authorised keys.');
  },
  icon: KeyRoundIcon,
  group: 'security',
  order: 60,
  page: lazyPage(
    () => import('./page'),
    (m) => m.RouterAccessPage,
  ),
} satisfies Feature;
