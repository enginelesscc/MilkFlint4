import { z } from 'zod';
import { call } from '@/lib/ubus';

const settings = z.object({
  enabled: z.boolean(),
  server: z.string(),
  topic: z.string(),
  token_set: z.boolean(),
  new_device: z.boolean(),
  interface_down: z.boolean(),
});
export type NotificationSettings = z.output<typeof settings>;

export function getNotificationSettings(): Promise<NotificationSettings> {
  return call('milkflint.notifications', 'get', {}, settings);
}

export function saveNotificationSettings(value: {
  enabled: boolean;
  server: string;
  topic: string;
  token: string;
  token_set: boolean;
  new_device: boolean;
  interface_down: boolean;
}): Promise<void> {
  return call(
    'milkflint.notifications',
    'set',
    value,
    z.object({ saved: z.boolean().optional(), error: z.string().optional() }),
  ).then((r) => {
    if (r.saved !== true) throw new Error(r.error ?? 'Could not save notification settings.');
  });
}

export function sendTestNotification(value: { server: string; topic: string; token: string; token_set: boolean }): Promise<void> {
  return call(
    'milkflint.notifications',
    'test',
    value,
    z.object({ sent: z.boolean().optional(), error: z.string().optional() }),
  ).then((r) => {
    if (r.sent !== true) throw new Error(r.error ?? 'The router could not send the test notification.');
  });
}
