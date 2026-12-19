import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { ModeStatus } from '@/features/mode/api';
import { ModePage } from '@/features/mode/page';
import type * as ModeApi from '@/features/mode/api';
import type * as RouterMode from '@/lib/router-mode';

const router = vi.hoisted(() => ({
  status: vi.fn<() => Promise<ModeStatus>>(),
  refresh: vi.fn(),
  start: vi.fn(),
}));
vi.mock('@/features/mode/api', async (importOriginal) => ({
  ...(await importOriginal<typeof ModeApi>()),
  getModeStatus: router.status,
  switchMode: router.start,
}));
vi.mock('@/lib/router-mode', async (importOriginal) => ({
  ...(await importOriginal<typeof RouterMode>()),
  refreshRouterMode: router.refresh,
}));

const initial: ModeStatus = {
  now: 100,
  mode: 'router',
  switching: false,
  lan: { proto: 'static', ipaddr: '192.168.1.1', dns: [] },
  wan_port: 'lan2',
  bridge_offload: false,
  bridge_offload_available: false,
};

afterEach(async () => {
  await cleanup();
  vi.resetAllMocks();
});

test('a successful mode switch stops polling and unlocks the controls', async () => {
  router.status.mockResolvedValueOnce(initial).mockResolvedValue({
    ...initial,
    now: 108,
    mode: 'ap',
    lan: { proto: 'dhcp', dns: [] },
    last: { state: 'done', target: 'ap', mode: 'ap', started: 101, finished: 107, address: '192.168.0.8' },
  });
  router.start.mockResolvedValue({ at: 101, seconds: 120 });
  const screen = await render(
    <TooltipProvider>
      <ModePage />
    </TooltipProvider>,
  );
  await screen.getByRole('radio', { name: /Access point/ }).click();
  await screen.getByRole('button', { name: 'Switch to access point mode' }).click();
  await screen.getByRole('dialog').getByRole('button', { name: 'Switch', exact: true }).click();
  await expect.element(screen.getByText('In access point mode')).toBeVisible();
  const back = screen.getByRole('radio', { name: /Router/ });
  await expect.element(back).toBeEnabled();
  await back.click();
  await expect.element(screen.getByRole('button', { name: 'Switch to router mode' })).toBeVisible();
  await new Promise((resolve) => window.setTimeout(resolve, 2200));
  expect(router.status).toHaveBeenCalledTimes(2);
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

test('a page reopened during a switch follows the rollback', async () => {
  router.status
    .mockResolvedValueOnce({ ...initial, switching: true, last: { state: 'switching', target: 'ap', started: 99 } })
    .mockResolvedValue({
      ...initial,
      now: 220,
      last: { state: 'failed', target: 'ap', mode: 'router', started: 99, finished: 219, error: 'No gateway.' },
    });
  const screen = await render(
    <TooltipProvider>
      <ModePage />
    </TooltipProvider>,
  );
  await expect.element(screen.getByText(/Switching to access point mode/)).toBeVisible();
  await expect.element(screen.getByText(/No gateway/)).toBeVisible();
  await expect.element(screen.getByRole('radio', { name: /Access point/ })).toBeEnabled();
  expect(router.refresh).toHaveBeenCalledTimes(1);
});
