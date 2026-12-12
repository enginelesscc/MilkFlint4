import { KeyRoundIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'admin-password',
  title: 'Router access',
  description: 'Manage the root password, HTTPS, SSH access and authorised keys.',
  icon: KeyRoundIcon,
  group: 'security',
  order: 60,
  page: lazyPage(
    () => import('./page'),
    (m) => m.RouterAccessPage,
  ),
} satisfies Feature;
