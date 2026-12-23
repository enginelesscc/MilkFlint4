import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { useApply } from '@/hooks/use-apply';
import type { ReactElement } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

afterEach(async () => {
  await cleanup();
});

test('dismissing a save error leaves the editor open', async () => {
  const view = await render(
    <>
      <Dialog defaultOpen>
        <DialogContent>
          <DialogTitle>Network settings</DialogTitle>
          <DialogDescription>Keep this draft open.</DialogDescription>
        </DialogContent>
      </Dialog>
      <ApplyStatus state={{ phase: 'failed', message: 'Save failed' }} />
    </>,
  );
  const button = document.querySelector<HTMLElement>('[data-apply-status] button');
  if (button === null) throw new Error('Missing dismiss button');
  const box = button.getBoundingClientRect();
  expect(button.contains(document.elementFromPoint(box.x + 8, box.y + 8))).toBe(true);
  button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  button.click();
  await expect.element(view.getByRole('dialog')).toBeVisible();
  expect(document.querySelector('[data-apply-status]')).toBeNull();
});

vi.mock('@/lib/api/uci', () => ({
  stage: () => Promise.resolve(),
  applyUnchecked: () => Promise.resolve(true),
}));
vi.mock('@/lib/api/services', () => ({ syncServices: () => Promise.resolve(undefined) }));

function SaveSettings(): ReactElement {
  const { apply, state } = useApply();
  return (
    <>
      <button
        onClick={() =>
          void apply([{ op: 'set', config: 'dropbear', section: 'main', values: { Port: '22' } }], {
            afterSave: () => Promise.reject(new Error('SSH restart failed')),
          })
        }
      >
        Save settings
      </button>
      <ApplyStatus state={state} />
    </>
  );
}

test('a failed restart does not tell users their settings were lost', async () => {
  const view = await render(<SaveSettings />);
  await view.getByRole('button', { name: 'Save settings' }).click();
  await expect.element(view.getByText('Changes saved')).toBeVisible();
  await expect.element(view.getByText('SSH restart failed')).toBeVisible();
  await view.getByRole('button', { name: 'Dismiss' }).click();
  await view.getByRole('button', { name: 'Save settings' }).click();
  await expect.element(view.getByText('SSH restart failed')).toBeVisible();
});
