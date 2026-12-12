import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LogsPage } from '@/features/logs/page';

const log = vi.hoisted(() => ({ lines: [] as string[] }));
vi.mock('@/features/logs/settings', () => ({ LogSettingsCard: () => null }));
vi.mock('@/hooks/use-poll', () => ({
  usePoll: (_load: unknown, _interval: number, key?: string) => ({
    data: key === undefined ? undefined : { lines: log.lines },
    refresh: vi.fn(),
  }),
}));

afterEach(async () => {
  await cleanup();
});

test('polling follows the tail only while the reader is at the bottom', async () => {
  const view = () => (
    <TooltipProvider>
      <LogsPage />
    </TooltipProvider>
  );
  log.lines = Array.from({ length: 120 }, (_, i) => `line ${String(i)}`);
  const screen = await render(view());
  const box = document.querySelector('pre');
  if (box === null) throw new Error('Missing log');
  const gap = () => box.scrollHeight - box.clientHeight - box.scrollTop;
  expect(box.scrollTop).toBeGreaterThan(0);
  expect(gap()).toBeLessThanOrEqual(1);
  box.scrollTop = 100;
  box.dispatchEvent(new Event('scroll'));
  log.lines = [...log.lines, 'new line'];
  await screen.rerender(view());
  expect(box.scrollTop).toBe(100);
  log.lines = [...log.lines.slice(1), 'rolling window'];
  await screen.rerender(view());
  expect(box.scrollTop).toBe(100);
  box.scrollTop = box.scrollHeight;
  box.dispatchEvent(new Event('scroll'));
  log.lines = [...log.lines, 'latest'];
  await screen.rerender(view());
  expect(gap()).toBeLessThanOrEqual(1);
});
