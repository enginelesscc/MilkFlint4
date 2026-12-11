import { WaypointsIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'burrow-vpn',
  title: 'Burrow VPN',
  description: 'Manage provider based WireGuard tunnels, routing, and the kill switch.',
  icon: WaypointsIcon,
  group: 'vpn',
  order: 30,
  routerOnly: true,
  page: lazyPage(
    () => import('./page'),
    (m) => m.BurrowVpnPage,
  ),
} satisfies Feature;
