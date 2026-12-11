import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type * as Api from '@/features/wifi-health/api';
import { classifyClientLink, explainWifiEvent } from '@/features/wifi-health/model';
import { WifiHealthPage } from '@/features/wifi-health/page';

const sampleData: Api.WifiHealthData = {
  backend: {
    wpad_full: true,
    usteer_installed: true,
    usteer_running: true,
    ifaces: [
      {
        name: 'default_radio1',
        device: 'radio1',
        ssid: 'MilkFlint',
        disabled: false,
        ieee80211r: true,
        ieee80211k: true,
        bss_transition: true,
        mobility_domain: 'a1b2',
        ft_over_ds: true,
      },
    ],
    neighbors: [{ bssid: 'aa:bb:cc:dd:ee:01', ssid: 'MilkFlint', freq: 5180, signal: -64, load: 12, roam_events: 2 }],
    mesh: {
      installed: true,
      running: true,
      auto_config: true,
      portal_detect: '1',
      peers: [{ id: 'ap-hallway', hostname: 'ap-hallway', mac: 'aa:bb:cc:dd:ee:02', signal: -58, metric: 120 }],
    },
    events: [],
  },
  radios: [
    {
      radio: 'radio1',
      band: '5 GHz',
      up: true,
      disabled: false,
      retryFailed: false,
      channel: 36,
      htmode: 'HE80',
      txpower: 23,
      noise: -92,
    },
  ],
  clients: [
    {
      mac: '11:22:33:44:55:66',
      name: 'Hallway-Phone',
      ip: '192.168.1.42',
      ssid: 'MilkFlint',
      band: '5 GHz',
      ifname: 'phy1-ap0',
      signal: -77,
      noise: -92,
      txMbps: 54,
      rxMbps: 48,
      generation: 6,
      connectedSeconds: 420,
      inactiveMs: 120,
      assessment: classifyClientLink(-77, -92, 54_000, 48_000),
    },
  ],
  events: [
    explainWifiEvent('hostapd: phy1-ap0: STA 11:22:33:44:55:66 FT-AUTH complete', 'wifi.log'),
    explainWifiEvent('hostapd: phy1-ap0: AP-STA-DISCONNECTED 11:22:33:44:55:66 reason=4', 'syslog'),
  ],
};

vi.mock('@/features/wifi-health/api', async (importOriginal) => {
  const real = await importOriginal<typeof Api>();
  return {
    ...real,
    loadWifiHealth: () => Promise.resolve(sampleData),
  };
});

afterEach(async () => {
  await cleanup();
});

test('Wi-Fi health shows weak clients, roaming/mesh status, and plain-language event filters', async () => {
  const screen = await render(
    <TooltipProvider>
      <WifiHealthPage />
    </TooltipProvider>,
  );

  await expect.element(screen.getByRole('heading', { name: 'Wi-Fi health', level: 1 })).toBeVisible();
  await expect.element(screen.getByRole('table').getByText('Hallway-Phone')).toBeVisible();
  await expect.element(screen.getByText('1 weak client connected')).toBeVisible();
  await expect.element(screen.getByText('ap-hallway · -58 dBm')).toBeVisible();
  await expect.element(screen.getByText('Fast Transition (802.11r) roam')).toBeVisible();

  await screen.getByRole('button', { name: 'Disconnects (1)' }).click();
  await expect.element(screen.getByText('Client disconnected (idle timeout)')).toBeVisible();
  await expect.element(screen.getByText('Fast Transition (802.11r) roam')).not.toBeInTheDocument();
});
