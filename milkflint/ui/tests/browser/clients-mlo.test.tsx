import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { Device } from '@/features/clients/api';
import { DevicesList } from '@/features/clients/devices-list';
import { DeviceSheet } from '@/features/clients/device-sheet';

const device: Device = {
  mac: 'aa:bb:cc:dd:ee:ff',
  name: 'Laptop',
  ip: '192.168.1.23',
  online: true,
  network: 'lan',
  leaseExpires: undefined,
  reservation: undefined,
  firstSeen: undefined,
  down: undefined,
  up: undefined,
  wifi: {
    band: 'Multi-Link · 6 GHz + 5 GHz',
    associationFrequency: 6135,
    linkFrequencies: [6135, 5180],
    ssid: 'A'.repeat(32),
    signal: -54,
    snr: 39,
    rate: 1e9,
    connected: 120,
    txBytes: undefined,
    rxBytes: undefined,
    node: undefined,
  },
};

afterEach(async () => {
  await cleanup();
  await page.viewport(1400, 1000);
});

test.each([375, 1080])('a long SSID leaves both negotiated bands visible at %i px', async (width) => {
  await page.viewport(width, 800);
  await render(
    <TooltipProvider>
      <DevicesList devices={[device]} busy={false} onEdit={vi.fn()} />
    </TooltipProvider>,
  );
  const bands = [...document.querySelectorAll('span')].find((s) => s.textContent === device.wifi?.band && s.clientWidth > 0);
  expect(bands).toBeDefined();
  if (bands === undefined) return;
  expect(bands.scrollWidth).toBeLessThanOrEqual(bands.clientWidth + 1);
  expect(bands.getBoundingClientRect().right).toBeLessThanOrEqual(width);
});

test('device details distinguish the association from the additional negotiated link', async () => {
  await render(
    <TooltipProvider>
      <DeviceSheet
        device={device}
        data={{ devices: [device], routerIp: '192.168.1.1', prefix: 24 }}
        links={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    </TooltipProvider>,
  );
  const details = document.querySelector('[aria-labelledby="dev-now"]');
  expect(details?.textContent).toContain(' · LAN');
  expect(details?.textContent).toContain('Association frequency6135 MHz');
  expect(details?.textContent).toContain('Other links5180 MHz');
});
