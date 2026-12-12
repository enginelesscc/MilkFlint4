import 'virtual:milkflint-themes.css';
import '@/styles.css';
import type { ReactElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { HomeGrid } from '@/features/dashboard/home-grid';
import { useDashboard } from '@/features/dashboard/use-dashboard';
import { SystemOverviewPage } from '@/features/system-overview/page';
import { setLanguage } from '@/lib/language';
import type * as Ubus from '@/lib/ubus';
import { dashboard, live, NOW } from './fixtures';

// The Flint 4 reports three temperatures under phy0. Neither the order of the
// readings nor the names of the wireless sections identify the radio.
const temperatures = [
  { name: 'mt7996_phy0.1', wiphy: 'phy0', celsius: 43 },
  { name: 'mt7996_phy0.2', wiphy: 'phy0', celsius: 111 },
  { name: 'mt7996_phy0.0', wiphy: 'phy0', celsius: 51 },
];
const d = dashboard('busy');
const replies: Record<string, unknown> = {
  'system board': d.board,
  'system info': d.info,
  'network.device status': {},
  'milkflint stats': { ...d.stats, temperatures },
  'milkflint packages': { packages: [] },
  'luci-rpc getWirelessDevices': {
    low: { up: true, iwinfo: { phy: 'phy0' }, config: { radio: 0, band: '2g' } },
    high: { up: true, iwinfo: { phy: 'phy0' }, config: { radio: '2', band: '6g' } },
    middle: { up: false, disabled: true, iwinfo: { phy: 'phy0' }, config: { radio: 1, band: '5g' } },
  },
  'milkflint.sensors history': {
    now: NOW,
    interval: 10,
    samples: [{ t: NOW, c: { 'mt7996_phy0.0': 47, 'mt7996_phy0.1': 40, 'mt7996_phy0.2': 64 } }],
  },
};

vi.mock('@/lib/ubus', async (importOriginal) => {
  const real = await importOriginal<typeof Ubus>();
  return {
    ...real,
    call: async (object: string, method: string, params: Record<string, unknown>, schema: { parse: (v: unknown) => unknown }) => {
      const { answer } = await import('./router');
      const raw = replies[object + ' ' + method] ?? answer('busy', object, method, params);
      if (raw === undefined) throw new real.UbusError(object, method, real.UbusStatus.methodNotFound);
      return schema.parse(raw);
    },
  };
});

function HomeTemperatures(): ReactElement | null {
  const { data, error } = useDashboard();
  if (error !== undefined) throw new Error('Dashboard failed to load', { cause: error });
  if (data === undefined) return null;
  return (
    <HomeGrid
      layout={[
        { key: 'card', id: 'temperatures', size: { w: 4, h: 1 } },
        { key: 'tile', id: 'temperatures', size: { w: 1, h: 1 } },
      ]}
      data={{ d: data, live: live('busy'), ap: false }}
    />
  );
}

afterEach(async () => {
  setLanguage('en');
  localStorage.removeItem('milkflint.language');
  await cleanup();
});

test.each(['en', 'de'] as const)('Home and About this router match temperatures to all three bands in %s', async (language) => {
  setLanguage(language);
  const { container } = await render(
    <TooltipProvider>
      <div style={{ width: '56rem' }}>
        <HomeTemperatures />
        <SystemOverviewPage />
      </div>
    </TooltipProvider>,
  );
  const bands =
    language === 'de' ? ['WLAN 5 GHz', 'WLAN 6 GHz', 'WLAN 2,4 GHz'] : ['Wi-Fi 5 GHz', 'Wi-Fi 6 GHz', 'Wi-Fi 2.4 GHz'];
  await vi.waitFor(() => {
    const labels = [...container.querySelectorAll('li span[title^="mt7996_"]')];
    expect(labels.map((label) => label.textContent)).toEqual(bands);
    const rows = labels.map((label) => label.closest('li')?.textContent);
    expect(rows.map((text) => text?.match(/\d+°C/)?.[0])).toEqual(['43°C', '111°C', '51°C']);
    expect(rows.map((text) => text?.match(/\d+–\d+/)?.[0])).toEqual(['40–43', '64–111', '47–51']);
    expect(container.querySelector('a[data-fit-box]')?.textContent).toContain(
      language === 'de' ? 'WLAN 6 GHz, heiß' : 'Wi-Fi 6 GHz, hot',
    );
    const overview = [...container.querySelectorAll('dt')].filter((dt) => dt.textContent.includes('mt7996_'));
    expect(overview.map((dt) => dt.firstElementChild?.textContent)).toEqual(bands);
  });
});
