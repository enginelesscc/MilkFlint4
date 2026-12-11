import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type * as NetDevApi from '@/features/network-devices/api';
import { NetworkDevicesPage } from '@/features/network-devices/page';
import type * as UciApi from '@/lib/api/uci';
import type { NetworkDevice, NetworkInterface } from '@/lib/api/network';
import type { Section } from '@/lib/api/uci';

const router: {
  sections: Section[];
  devices: Record<string, NetworkDevice>;
  interfaces: NetworkInterface[];
  staged: (readonly UciApi.Change[])[];
  actions: { name: string; op: string }[];
} = vi.hoisted(() => ({
  sections: [],
  devices: {},
  interfaces: [],
  staged: [],
  actions: [],
}));

vi.mock('@/features/network-devices/api', async (importOriginal) => {
  const real = await importOriginal<typeof NetDevApi>();
  return {
    ...real,
    loadNetworkDevicesData: () =>
      Promise.resolve({
        sections: router.sections,
        devices: router.devices,
        interfaces: router.interfaces,
      }),
    runInterfaceAction: (name: string, op: NetDevApi.NetIfaceOp) => {
      router.actions.push({ name, op });
      return Promise.resolve();
    },
  };
});

vi.mock('@/lib/api/uci', async (importOriginal) => {
  const real = await importOriginal<typeof UciApi>();
  return {
    ...real,
    stage: (changes: readonly UciApi.Change[]) => {
      router.staged.push(changes);
      return Promise.resolve();
    },
    applyUnchecked: () => Promise.resolve(true),
  };
});

beforeEach(() => {
  window.location.hash = '#/network-devices';
  router.sections = [
    {
      '.type': 'interface',
      '.name': 'lan',
      device: 'br-lan',
      proto: 'static',
      ipaddr: '192.168.1.1',
    },
    { '.type': 'interface', '.name': 'wan', device: 'eth1', proto: 'dhcp' },
  ];
  router.devices = {
    'br-lan': { type: 'bridge', up: true, carrier: true, macaddr: '94:83:c4:00:00:01', mtu: 1500 },
    eth1: { type: 'netdev', up: true, carrier: true, macaddr: '94:83:c4:00:00:02', mtu: 1500, speed: '10000FD' },
  };
  router.interfaces = [
    { interface: 'lan', up: true, proto: 'static', device: 'br-lan', 'ipv4-address': [{ address: '192.168.1.1', mask: 24 }] },
    { interface: 'wan', up: true, proto: 'dhcp', device: 'eth1', 'ipv4-address': [{ address: '203.0.113.10', mask: 24 }] },
  ];
  router.staged = [];
  router.actions = [];
});

afterEach(async () => {
  await cleanup();
  window.location.hash = '';
});

test('configures device MAC override as anonymous UCI device section', async () => {
  const screen = await render(
    <TooltipProvider>
      <NetworkDevicesPage />
    </TooltipProvider>,
  );

  await expect.element(screen.getByRole('heading', { name: 'Interfaces & devices', level: 1 })).toBeVisible();
  const panel = screen.getByRole('tabpanel', { name: 'Devices' });
  const ethRow = panel.getByRole('row').filter({ hasText: 'eth1' });
  await expect.element(ethRow).toBeVisible();
  await ethRow.getByRole('button', { name: 'Configure' }).click();

  await expect.element(screen.getByRole('heading', { name: 'Configure eth1' })).toBeVisible();
  await screen.getByLabelText('MAC address override').fill('02:11:22:33:44:55');
  await screen.getByRole('button', { name: 'Save & apply' }).click();

  await vi.waitFor(() => {
    expect(router.staged).toHaveLength(1);
  });
  expect(router.staged[0]).toEqual([
    {
      op: 'add',
      config: 'network',
      type: 'device',
      values: { name: 'eth1', macaddr: '02:11:22:33:44:55' },
    },
  ]);
});

test('triggers logical interface actions on Interfaces tab', async () => {
  window.location.hash = '#/network-devices/interfaces';
  const screen = await render(
    <TooltipProvider>
      <NetworkDevicesPage />
    </TooltipProvider>,
  );

  await expect.element(screen.getByRole('heading', { name: 'Logical interfaces' })).toBeVisible();
  const wanRow = screen.getByRole('row').filter({ hasText: 'wan' }).first();
  await wanRow.getByRole('button', { name: 'Restart' }).click();

  await vi.waitFor(() => {
    expect(router.actions).toEqual([{ name: 'wan', op: 'restart' }]);
  });
});
