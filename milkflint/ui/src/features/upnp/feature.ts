import { tr } from '@/lib/i18n';
import { PlugZapIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'upnp',
  title: 'UPnP',
  get description(): string {
    return tr('Let applications request port mappings through UPnP and NAT-PMP.');
  },
  icon: PlugZapIcon,
  group: 'security',
  order: 30,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.UpnpPage,
  ),
} satisfies Feature;
