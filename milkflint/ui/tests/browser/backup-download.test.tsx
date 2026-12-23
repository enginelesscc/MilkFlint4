import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type * as Ubus from '@/lib/ubus';
import { uploadImage } from '@/features/upgrade/api';
import { MAX_BACKUP_BYTES, uploadBackup } from '@/features/backup-reset/api';
import { BackupFirst } from '@/features/backup-reset/backup-first';
import { BackupResetPage } from '@/features/backup-reset/page';

vi.mock('@/lib/ubus', async (importOriginal) => ({
  ...(await importOriginal<typeof Ubus>()),
  getSessionId: () => 'test',
}));

afterEach(async () => {
  await cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function serveBackup(size: number) {
  const blob = new Blob(['test archive']);
  Object.defineProperty(blob, 'size', { value: size });
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, blob: () => Promise.resolve(blob) }));
  return vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
}

test('the backup page saves large archives and warns about the restore limit', async () => {
  const download = serveBackup(MAX_BACKUP_BYTES + 1);
  const screen = await render(
    <TooltipProvider>
      <BackupResetPage />
    </TooltipProvider>,
  );
  await screen.getByRole('button', { name: 'Download backup' }).click();
  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent(
      'This backup is larger than 32 MB. You can’t restore it here. Make a smaller backup before resetting or upgrading the router.',
    );
  expect(download).toHaveBeenCalledOnce();
});

test('before a reset, the backup prompt warns when the file is too large to restore', async () => {
  const download = serveBackup(MAX_BACKUP_BYTES + 1);
  const screen = await render(<BackupFirst />);
  await screen.getByRole('button', { name: 'Download a backup first' }).click();
  await expect
    .element(screen.getByRole('status'))
    .toHaveTextContent(
      'This backup is larger than 32 MB. You can’t restore it here. Make a smaller backup before resetting or upgrading the router.',
    );
  expect(download).toHaveBeenCalledOnce();
});

test('a backup exactly at the restore limit can be used', async () => {
  const download = serveBackup(MAX_BACKUP_BYTES);
  const screen = await render(<BackupFirst />);
  await screen.getByRole('button', { name: 'Download a backup first' }).click();
  await expect.element(screen.getByRole('status')).toHaveTextContent('Saved to your downloads.');
  expect(download).toHaveBeenCalledOnce();
});

test('an empty response is never presented as a successful backup', async () => {
  const download = serveBackup(0);
  const screen = await render(<BackupFirst />);
  await screen.getByRole('button', { name: 'Download a backup first' }).click();
  await expect
    .element(screen.getByRole('status'))
    .toHaveTextContent('Backup failed. The router returned an empty backup. Try again.');
  expect(download).not.toHaveBeenCalled();
});

test('backup and firmware uploads reject incomplete transfers, timeouts and cancellation', async () => {
  const file = new File(['data'], 'sample');
  const request = new XMLHttpRequest();
  vi.spyOn(request, 'open').mockImplementation(() => undefined);
  vi.spyOn(request, 'send').mockImplementation(() => undefined);
  vi.stubGlobal('XMLHttpRequest', function () {
    return request;
  });
  Object.defineProperty(request, 'status', { value: 200 });
  const reply = vi.spyOn(request, 'responseText', 'get');
  for (const upload of [() => uploadBackup(file), () => uploadImage(file, () => undefined)]) {
    const incomplete = upload();
    reply.mockReturnValue('{"size":3}');
    request.dispatchEvent(new ProgressEvent('load'));
    await expect(incomplete).rejects.toThrow(/confirm the upload/);
    const timeout = upload();
    expect(request.timeout).toBeGreaterThan(0);
    request.dispatchEvent(new ProgressEvent('timeout'));
    await expect(timeout).rejects.toThrow(/connection/);
    const cancelled = upload();
    request.dispatchEvent(new ProgressEvent('abort'));
    await expect(cancelled).rejects.toThrow(/cancelled/);
    const complete = upload();
    reply.mockReturnValue('{"size":4}');
    request.dispatchEvent(new ProgressEvent('load'));
    await expect(complete).resolves.toBeUndefined();
  }
});
