import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { UpnpPage } from '@/features/upnp/page';
import type * as Ubus from '@/lib/ubus';

const router = vi.hoisted(() => ({ running: true, clears: 0, restartFailed: false, cleared: true }));

vi.mock('@/lib/ubus', async (importOriginal) => ({
  ...(await importOriginal<typeof Ubus>()),
  call: (object: string, method: string, _args: unknown, schema: { parse: (value: unknown) => unknown }) => {
    if (object === 'uci' && method === 'get')
      return Promise.resolve(schema.parse({ values: { config: { '.name': 'config', '.type': 'upnpd', enabled: '1' } } }));
    if (object === 'milkflint.upnp' && method === 'mappings') {
      const port = { proto: 'UDP', ext_port: 1234, int_addr: '192.168.1.10', int_port: 1234, remaining: 90, description: 'Game' };
      return Promise.resolve(
        schema.parse({
          running: router.running,
          mappings: !router.running || (router.clears > 0 && router.cleared) ? [] : [port],
        }),
      );
    }
    if (object === 'milkflint.upnp' && method === 'clear') {
      router.clears++;
      return Promise.resolve(schema.parse({ cleared: router.cleared, restart_failed: router.restartFailed }));
    }
    return Promise.reject(new Error('No device name available'));
  },
}));

beforeEach(() => {
  router.running = true;
  router.clears = 0;
  router.restartFailed = false;
  router.cleared = true;
});

afterEach(async () => {
  await cleanup();
});

async function showPorts() {
  const screen = await render(
    <TooltipProvider>
      <UpnpPage />
    </TooltipProvider>,
  );
  const clear = screen.getByRole('button', { name: 'Clear all' });
  await expect.element(clear).toBeEnabled();
  const dialog = screen.getByRole('dialog', { name: 'Close all temporary ports?' });
  return { screen, clear, dialog };
}

test('clearing temporary ports requires confirmation and refreshes the list', async () => {
  const { screen, clear, dialog } = await showPorts();
  await clear.click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(router.clears).toBe(0);
  await clear.click();
  await dialog.getByRole('button', { name: 'Clear all' }).click();
  await expect.element(screen.getByText('No temporary ports are open.')).toBeVisible();
  expect(router.clears).toBe(1);
  await expect.element(clear).toBeDisabled();
});

test('a failed restart is reported even if clearing the ports succeeded', async () => {
  router.restartFailed = true;
  const { screen, clear, dialog } = await showPorts();
  await clear.click();
  await dialog.getByRole('button', { name: 'Clear all' }).click();
  await expect.element(screen.getByText('UPnP could not restart. Check the system log.')).toBeVisible();
});

test('a failed clear leaves the port visible and allows another attempt', async () => {
  router.cleared = false;
  const { screen, clear, dialog } = await showPorts();
  await clear.click();
  await dialog.getByRole('button', { name: 'Clear all' }).click();
  await expect.element(screen.getByText('Could not clear all temporary ports.')).toBeVisible();
  await expect.element(clear).toBeEnabled();
});

test('an enabled service that stopped does not appear to be accepting requests', async () => {
  router.running = false;
  const screen = await render(
    <TooltipProvider>
      <UpnpPage />
    </TooltipProvider>,
  );
  await expect.element(screen.getByText('UPnP is enabled but is not running. Check the system log.')).toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Clear all' })).toBeDisabled();
});
