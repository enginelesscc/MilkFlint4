import { tr } from '@/lib/i18n';
import { z } from 'zod';
import { call, exec, getSessionId } from '@/lib/ubus';

export const IMAGE_PATH = '/tmp/firmware.bin';

// cgi-io can report a write error in the body of an HTTP 200 response.
export function uploadError(status: number, body: string, expectedSize: number): string | undefined {
  if (status < 200 || status >= 300) return tr('Upload failed (HTTP {0}).', String(status));
  let response: unknown;
  try {
    response = JSON.parse(body);
  } catch {
    return tr('The router did not confirm the upload. Try again.');
  }
  if (response !== null && typeof response === 'object') {
    if ('failure' in response) return tr('The router could not save the uploaded image.');
    if ('size' in response && response.size === expectedSize && expectedSize > 0) return undefined;
  }
  return tr('The router did not confirm the upload. Try again.');
}

export function uploadImage(file: File, onProgress: (fraction: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('sessionid', getSessionId());
    form.append('filename', IMAGE_PATH);
    form.append('filemode', '0600');
    form.append('filedata', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/cgi-bin/cgi-upload');
    xhr.timeout = 120_000;
    xhr.ontimeout = () => {
      reject(new Error(tr('The upload took longer than two minutes. Check your connection and try again.')));
    };
    xhr.onabort = () => {
      reject(new Error(tr('Upload cancelled.')));
    };
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      const error = uploadError(xhr.status, xhr.responseText, file.size);
      if (error === undefined) resolve();
      else reject(new Error(error));
    };
    xhr.onerror = () => {
      reject(new Error(tr('The router stopped responding during the upload.')));
    };
    xhr.send(form);
  });
}

const validationSchema = z
  .object({
    valid: z.boolean(),
    forceable: z.boolean().optional(),
    allow_backup: z.boolean().optional(),
    tests: z.record(z.string(), z.boolean()).optional(),
  })
  .loose();
export type Validation = z.output<typeof validationSchema>;

export function validateImage(): Promise<Validation> {
  return call('system', 'validate_firmware_image', { path: IMAGE_PATH }, validationSchema);
}

const checkSchema = z.object({
  present: z.boolean(),
  size: z.number().optional(),
  sha256: z.string().optional(),
  test_ok: z.boolean().optional(),
  test_output: z.string().optional(),
});
export type Check = z.output<typeof checkSchema>;

export function checkImage(): Promise<Check> {
  return call('milkflint.upgrade', 'check', {}, checkSchema);
}

export function startUpgrade(keep: boolean, force: boolean): Promise<void> {
  return exec('milkflint.upgrade', 'start', { keep, force });
}

export async function discardImage(): Promise<void> {
  const reply = await call('milkflint.upgrade', 'discard', {}, z.object({ discarded: z.boolean() }));
  if (!reply.discarded) throw new Error(tr('The router could not delete the firmware file.'));
}
