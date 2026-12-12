import { tr } from '@/lib/i18n';
import { SmartphoneIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'remote-access',
  get title(): string {
    return tr('Remote access');
  },
  get description(): string {
    return tr('Connect to your home network over WireGuard when you’re away.');
  },
  icon: SmartphoneIcon,
  group: 'vpn',
  order: 10,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.RemoteAccessPage,
  ),
} satisfies Feature;
