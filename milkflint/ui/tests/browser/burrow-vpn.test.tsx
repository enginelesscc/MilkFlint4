import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type * as Api from '@/features/burrow-vpn/api';
import { BurrowVpnPage } from '@/features/burrow-vpn/page';

const router = vi.hoisted(() => ({
  settings: [] as unknown[],
  connects: 0,
  failNextSave: false,
  failNextConnect: false,
  reconnect: undefined as Promise<void> | undefined,
}));

vi.mock('@/features/burrow-vpn/api', async (importOriginal) => {
  const real = await importOriginal<typeof Api>();
  return {
    ...real,
    getBurrowAccounts: () =>
      Promise.resolve([
        {
          id: 'mullvad1',
          label: 'Home VPN',
          provider: 'mullvad',
          provider_name: 'Mullvad',
          available: true,
          held: false,
          instances: ['home'],
          login: 'none',
        },
      ]),
    getBurrowInstances: () =>
      Promise.resolve([
        {
          instance: 'home',
          provider: 'Mullvad',
          account: 'mullvad1',
          account_label: 'Home VPN',
          state: 'connected',
          enabled: true,
          configured: true,
          routing: { mode: 'split', source_networks: ['lan'], killswitch: false, ipv6_block: true },
        },
      ]),
    getBurrowProviders: () =>
      Promise.resolve([{ id: 'mullvad', name: 'Mullvad', unavailable: false, capabilities: { login: 'none' } }]),
    getBurrowSession: () => Promise.resolve({ logged_in: true }),
    getBurrowInstanceSettings: () =>
      Promise.resolve({
        instance: 'home',
        account: 'mullvad1',
        source_networks: ['lan'],
        locations: ['se'],
        entry_locations: [],
        routing_table: '',
        mtu: null,
        hop_mode: null,
        country_code: 'se',
        city_code: '',
        exit_mode: 'server',
        fixed_server: 'SE#1',
        entry_mode: 'auto',
        entry_fixed_server: '',
        rotation_enabled: false,
        rotation_mode: 'interval',
        rotation_interval: 360,
        rotation_time: '04:30',
        watchdog: true,
        verify_timeout: 8,
        max_retries: 10,
        auto_routing: true,
        killswitch: false,
        ipv6_mode: 'auto',
        require_ipv6: false,
        vpn_dns: 'off',
      }),
    setBurrowInstanceSettings: (_instance: string, value: unknown) => {
      if (router.failNextSave) {
        router.failNextSave = false;
        return Promise.reject(new Error('invalid value for Burrow setting: mtu'));
      }
      router.settings.push(value);
      return Promise.resolve();
    },
    connectBurrowInstance: () => {
      router.connects++;
      if (router.failNextConnect) {
        router.failNextConnect = false;
        return Promise.reject(new Error('provider endpoint unreachable'));
      }
      return router.reconnect ?? Promise.resolve();
    },
  };
});

beforeEach(() => {
  router.settings = [];
  router.connects = 0;
  router.reconnect = undefined;
  router.failNextSave = false;
  router.failNextConnect = false;
});

afterEach(async () => {
  await cleanup();
});

async function drawPage(): Promise<Awaited<ReturnType<typeof render>>> {
  const screen = await render(
    <TooltipProvider>
      <BurrowVpnPage />
    </TooltipProvider>,
  );
  await expect.element(screen.getByRole('heading', { name: 'Burrow VPN', level: 1 })).toBeVisible();
  await expect.element(screen.getByLabelText('Fixed exit server ID')).toHaveValue('SE#1');
  return screen;
}

test('native Burrow settings save and re-apply the running tunnel', async () => {
  const screen = await drawPage();
  await screen.getByLabelText('Routed networks').fill('lan, guest');
  await screen.getByRole('checkbox', { name: /Kill switch/ }).click();
  await screen.getByLabelText('Fixed exit server ID').fill('SE#2');
  await screen.getByRole('button', { name: 'Save tunnel settings' }).click();

  await vi.waitFor(() => {
    expect(router.settings).toHaveLength(1);
  });
  expect(router.settings[0]).toMatchObject({ source_networks: ['lan', 'guest'], killswitch: true, fixed_server: 'SE#2' });
  expect(router.connects).toBe(1);
  await expect.element(screen.getByText('Burrow tunnel settings saved.')).toBeVisible();
});

test('comma-separated fields preserve trailing commas while typing and surface save errors', async () => {
  const screen = await drawPage();
  const networks = screen.getByLabelText('Routed networks');
  await networks.fill('lan, ');
  await expect.element(networks).toHaveValue('lan, ');

  router.failNextSave = true;
  await screen.getByRole('button', { name: 'Save tunnel settings' }).click();
  await expect.element(screen.getByText('invalid value for Burrow setting: mtu')).toBeVisible();
});

test('drafts clear once settings save even if reconnecting fails', async () => {
  const screen = await drawPage();
  await screen.getByLabelText('Fixed exit server ID').fill('SE#9');
  router.failNextConnect = true;
  await screen.getByRole('button', { name: 'Save tunnel settings' }).click();
  await expect
    .element(screen.getByText('Settings saved. The tunnel could not reconnect. provider endpoint unreachable'))
    .toBeVisible();
  await expect.element(screen.getByRole('button', { name: 'Discard changes' })).toBeDisabled();
});

test('edits made during reconnect keep the settings that were just saved', async () => {
  const screen = await drawPage();
  const networks = screen.getByLabelText('Routed networks');
  const server = screen.getByLabelText('Fixed exit server ID');
  const save = screen.getByRole('button', { name: 'Save tunnel settings' });
  const pending = Promise.withResolvers<undefined>();
  router.reconnect = pending.promise;
  await networks.fill('lan, guest');
  await server.fill('SE#2');
  await save.click();
  await vi.waitFor(() => {
    expect(router.connects).toBe(1);
  });
  await expect.element(networks).toHaveValue('lan, guest');
  await expect.element(server).toHaveValue('SE#2');
  await server.fill('SE#3');
  pending.resolve(undefined);
  await expect.element(save).toBeEnabled();
  await expect.element(server).toHaveValue('SE#3');
  await save.click();
  await vi.waitFor(() => {
    expect(router.settings[1]).toMatchObject({ source_networks: ['lan', 'guest'], fixed_server: 'SE#3' });
  });
});
