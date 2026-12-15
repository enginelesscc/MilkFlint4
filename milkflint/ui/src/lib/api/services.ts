import { z } from 'zod';
import { call } from '@/lib/ubus';
import type { Change } from './uci';

// A disabled service has no reload trigger. Run once per changed config,
// including queue changes made on the Internet, guest and VPN pages.
const services = [
  { config: 'sqm', object: 'milkflint.sqm', name: 'Smart Queue' },
  { config: 'upnpd', object: 'milkflint.upnp', name: 'UPnP' },
];

export async function syncServices(changes: readonly Change[]): Promise<string | undefined> {
  const failed: string[] = [];
  for (const service of services) {
    if (!changes.some((change) => change.config === service.config)) continue;
    const result = await call(service.object, 'sync', {}, z.object({ ok: z.boolean() })).catch(() => undefined);
    if (result?.ok !== true) failed.push(service.name);
  }
  return failed.length === 0 ? undefined : failed.join(', ');
}
