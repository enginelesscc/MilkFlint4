import { tr } from '@/lib/i18n';
import { z } from 'zod';
import { call, exec, getSessionId, routerHealth } from '@/lib/ubus';

const RESTORE_PATH = '/tmp/milkflint-restore.tar.gz';
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;

/** Download a configuration backup (OpenWrt's cgi-io, like LuCI). */
export async function downloadBackup(): Promise<Blob> {
  const res = await fetch('/cgi-bin/cgi-backup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ sessionid: getSessionId() }),
  });
  if (!res.ok) throw new Error(tr('The router answered {0}.', String(res.status)));
  return res.blob();
}

export const largeBackupMessage = (): string =>
  tr(
    'This backup is larger than 32 MB. You can’t restore it here. Make a smaller backup before resetting or upgrading the router.',
  );

/** Save the file even when it exceeds this page’s restore limit. */
export async function saveBackup(): Promise<'done' | 'large'> {
  const backup = await downloadBackup();
  if (backup.size === 0) throw new Error(tr('The router returned an empty backup. Try again.'));
  const url = URL.createObjectURL(backup);
  const a = document.createElement('a');
  a.href = url;
  a.download = `router-backup-${new Date().toISOString().slice(0, 10)}.tar.gz`;
  a.click();
  URL.revokeObjectURL(url);
  return backup.size > MAX_BACKUP_BYTES ? 'large' : 'done';
}

/** Upload an OpenWrt backup to router RAM through the authenticated cgi-io endpoint. */
export function uploadBackup(file: File): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('sessionid', getSessionId());
    form.append('filename', RESTORE_PATH);
    form.append('filemode', '0600');
    form.append('filedata', file);
    const request = new XMLHttpRequest();
    request.open('POST', '/cgi-bin/cgi-upload');
    request.timeout = 60_000;
    request.ontimeout = () => {
      reject(new Error(tr('The backup upload timed out. Check your connection and try again.')));
    };
    request.onabort = () => {
      reject(new Error(tr('Upload cancelled.')));
    };
    request.onload = () => {
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(tr('Upload failed ({0}).', String(request.status))));
        return;
      }
      try {
        const reply: unknown = JSON.parse(request.responseText);
        if (typeof reply === 'object' && reply !== null && 'failure' in reply) {
          const message =
            'message' in reply && typeof reply.message === 'string'
              ? reply.message
              : tr('The router rejected the backup upload.');
          reject(new Error(message));
          return;
        }
        if (typeof reply !== 'object' || reply === null || !('size' in reply) || reply.size !== file.size || file.size === 0) {
          reject(new Error(tr('The router did not confirm the upload. Try again.')));
          return;
        }
      } catch {
        reject(new Error(tr('The router returned an invalid response to the backup upload.')));
        return;
      }
      resolve();
    };
    request.onerror = () => {
      reject(new Error(tr('Upload failed: the router stopped responding.')));
    };
    request.send(form);
  });
}

/** Restore the uploaded archive through sysupgrade's supported restore path. */
export async function restoreBackup(): Promise<void> {
  const result = await call(
    'milkflint.maintenance',
    'restore',
    {},
    z.object({ scheduled: z.boolean().optional(), error: z.string().optional() }),
  );
  if (result.error !== undefined) throw new Error(result.error);
  if (result.scheduled !== true) throw new Error(tr('The router did not start the restore.'));
}

/**
 * Erase all settings and restart. The router replies first, then resets
 * (milkflint.maintenance in this feature's rpcd plugin).
 */
export function factoryReset(): Promise<void> {
  return exec('milkflint.maintenance', 'factory_reset');
}

/** Where a restart has got to, as seen from the browser. */
export type RestartPhase = 'starting' | 'offline' | 'back';

const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));

/**
 * Follow the router through a restart, then reload the page. It checks the
 * router every 2 s: it's back once it answers but no longer knows this
 * page's login (sessions don't survive a restart), so a check that lands
 * before it has gone down can't reload into the old firmware. If it still
 * knows the login after `giveUpMs` it never restarted: the page reloads
 * anyway and can say so.
 */
export async function waitForRouterAndReload(onPhase?: (phase: RestartPhase) => void, giveUpMs = 240_000): Promise<never> {
  const session = getSessionId();
  const start = Date.now();
  let offline = false;
  for (;;) {
    await sleep(2000);
    const health = await routerHealth(session, 3000);
    if (health === 'restarted') break;
    if (health === 'down') {
      if (!offline) onPhase?.('offline');
      offline = true;
    } else if (Date.now() - start > giveUpMs) {
      break;
    }
  }
  onPhase?.('back');
  await sleep(1000);
  window.location.reload();
  return new Promise<never>(() => undefined);
}
