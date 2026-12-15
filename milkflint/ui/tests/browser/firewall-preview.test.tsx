import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { FirewallData } from '@/features/firewall/api';
import { parseFirewall } from '@/features/firewall/model';
import { RuleSheet } from '@/features/firewall/rule-sheet';
import type { Section } from '@/lib/api/uci';

const sections: Section[] = [
  { '.type': 'defaults', '.name': 'defaults', input: 'REJECT', output: 'ACCEPT', forward: 'DROP' },
  { '.type': 'zone', '.name': 'lan', name: 'lan', network: ['lan'], input: 'ACCEPT', output: 'ACCEPT', forward: 'ACCEPT' },
  {
    '.type': 'zone',
    '.name': 'wan',
    name: 'wan',
    network: ['wan', 'wan6'],
    input: 'DROP',
    output: 'ACCEPT',
    forward: 'DROP',
    masq: '1',
  },
];

const firewallData: FirewallData = {
  cfg: parseFirewall(sections),
  sections,
  milkflint: [],
  devices: [],
  names: { byIp: new Map(), byMac: new Map() },
  networks: [{ name: 'lan', up: true, device: 'br-lan', ipv4: { address: '192.168.1.1', prefix: 24 } }],
  routerIp: '192.168.1.1',
  wanAddress: undefined,
  upnp: false,
};

afterEach(async () => {
  await cleanup();
});

test('RuleSheet shows live change preview and highlights sensitive internet ports', async () => {
  const screen = await render(
    <TooltipProvider>
      <RuleSheet rule={undefined} preset={undefined} data={firewallData} onClose={() => undefined} onSave={() => undefined} />
    </TooltipProvider>,
  );

  const preview = screen.getByRole('region', { name: 'Change preview' });
  await expect.element(preview.getByRole('status', { name: 'High internet exposure' })).toBeVisible();

  await screen.getByRole('button', { name: 'WireGuard' }).click();
  await expect.element(preview.getByRole('status', { name: 'Scoped internet exposure' })).toBeVisible();
  await expect.element(preview.getByText(/on port 51820\./)).toBeVisible();
});
