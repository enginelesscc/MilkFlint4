import { WaypointsIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'burrow-vpn',
  title: 'Burrow VPN',
  description: 'Manage WireGuard tunnels, routing and the VPN kill switch.',
  icon: WaypointsIcon,
  group: 'vpn',
  order: 30,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.BurrowVpnPage,
  ),
} satisfies Feature;
