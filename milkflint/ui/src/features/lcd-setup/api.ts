// OpenWrt's GL.iNet panel controller config and live DRM/service status.
import { tr } from '@/lib/i18n';
import { z } from 'zod';
import { getConfig, type Section } from '@/lib/api/uci';
import { call } from '@/lib/ubus';
import { parseLcd, type LcdForm } from './model';

const execResult = z.object({ code: z.number(), stdout: z.string().optional(), stderr: z.string().optional() }).loose();
const lcdStatusSchema = z.object({ display_present: z.boolean(), service_running: z.boolean() });
export type LcdStatus = z.output<typeof lcdStatusSchema>;

export interface LcdData {
  form: LcdForm;
  sections: Section[];
  liveStatus?: LcdStatus | undefined;
}

/** Load the upstream glinet_panel config and live panel status. */
export async function loadLcd(): Promise<LcdData> {
  const [sections, liveStatus] = await Promise.all([
    getConfig('glinet_panel').catch((): Section[] => []),
    call('milkflint.lcd', 'status', {}, lcdStatusSchema).catch(() => undefined),
  ]);
  const section = sections.find((s) => s['.type'] === 'panel');
  return { form: parseLcd(section), sections, liveStatus };
}

/** Restart the upstream DRM/touchscreen controller so it reloads its UCI settings. */
export async function reloadLcd(): Promise<void> {
  const r = await call('file', 'exec', { command: '/etc/init.d/glinet-panel-ui', params: ['restart'] }, execResult);
  if (r.code === 0) return;
  const said = (r.stderr ?? r.stdout ?? '').trim();
  throw new Error(tr('The display service could not restart. {0}', said === '' ? tr('exit {0}', String(r.code)) : said));
}
