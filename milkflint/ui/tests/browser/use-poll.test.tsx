import type { ReactElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { usePoll } from '@/hooks/use-poll';

afterEach(async () => {
  await cleanup();
});

function Log({ read, source, follow }: { read: () => Promise<string>; source: string; follow: boolean }): ReactElement {
  const { data, error, loading, refresh } = usePoll(read, 60_000, source, follow);
  return (
    <>
      <output>
        {loading ? 'Loading' : data}
        {error instanceof Error && error.message}
      </output>
      <button onClick={refresh}>Refresh</button>
    </>
  );
}

test('pausing keeps the current log until a manual refresh or a change of source', async () => {
  const read = vi
    .fn<() => Promise<string>>()
    .mockResolvedValueOnce('First line')
    .mockResolvedValueOnce('New line')
    .mockResolvedValue('Kernel');
  const view = await render(<Log read={read} source="system" follow />);
  const output = view.getByRole('status');
  await expect.element(output).toHaveTextContent('First line');
  await view.rerender(<Log read={read} source="system" follow={false} />);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(read).toHaveBeenCalledTimes(1);
  await view.getByRole('button').click();
  await expect.element(output).toHaveTextContent('New line');
  await view.rerender(<Log read={read} source="kernel" follow={false} />);
  await expect.element(output).toHaveTextContent('Kernel');
  expect(read).toHaveBeenCalledTimes(3);
});

test('changing log sources clears errors and ignores late responses from the previous source', async () => {
  const late = Promise.withResolvers<string>();
  const next = Promise.withResolvers<string>();
  const first = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error('No system log')).mockReturnValue(late.promise);
  const view = await render(<Log read={first} source="system" follow />);
  const output = view.getByRole('status');
  await expect.element(output).toHaveTextContent('No system log');
  await view.getByRole('button').click();
  await view.rerender(<Log read={() => next.promise} source="kernel" follow />);
  await expect.element(output).toHaveTextContent('Loading');
  late.resolve('Previous log');
  next.resolve('Kernel');
  await expect.element(output).toHaveTextContent('Kernel');
});
