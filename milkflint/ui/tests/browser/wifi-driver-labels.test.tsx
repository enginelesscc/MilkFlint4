// Each switch needs a distinct id so clicking its label toggles the right band.
import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { type ReactElement, useState } from 'react';
import { afterEach, expect, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { airtimeBandDefaults } from '@/features/wifi/airtime';
import type { RadioForm, RadioOptions } from '@/features/wifi/model';
import { MURU_DEFAULTS } from '@/features/wifi/muru';
import { twtOf } from '@/features/wifi/twt';
import { AirtimeSection, TwtSection } from '@/features/wifi-driver/sections';

function sampleBand(more: Partial<RadioForm> = {}): RadioForm {
  return {
    radio: 'radio0',
    band: '2g',
    enabled: true,
    channel: '1',
    modePrefix: 'HE',
    width: '20',
    requireMode: '',
    txpower: '',
    allowDfs: true,
    iface: 'default_radio0',
    ssid: 'home',
    encryption: 'sae-mixed',
    cipher: '',
    key: 'correct horse',
    hidden: false,
    randomBssid: false,
    beamforming: true,
    muMimo: true,
    spr: { mode: 'auto', threshold: -72 },
    qosMap: '',
    twt: twtOf(undefined, () => undefined),
    holdBack: 'short',
    airtime: false,
    airtimeBands: airtimeBandDefaults('2g'),
    multicastToUnicast: false,
    muru: { ...MURU_DEFAULTS },
    ...more,
  };
}

const OPTIONS: RadioOptions = {
  channels: [],
  txpowers: [],
  htmodes: undefined,
  dfs: [],
  cacMs: {},
  spr: undefined,
  twtLimits: false,
  muru: undefined,
};

function AirtimeHarness(): ReactElement {
  const [form, setForm] = useState<RadioForm>(() => sampleBand());
  return (
    <TooltipProvider>
      <AirtimeSection
        forms={[form]}
        saved={[form]}
        set={() => (key, value) => {
          setForm((prev) => ({ ...prev, [key]: value }));
        }}
      />
    </TooltipProvider>
  );
}

function TwtHarness(): ReactElement {
  const [form, setForm] = useState<RadioForm>(() => sampleBand({ twt: { ...twtOf('0', () => undefined) } }));
  return (
    <TooltipProvider>
      <TwtSection
        forms={[form]}
        options={{ radio0: OPTIONS }}
        set={() => (key, value) => {
          setForm((prev) => ({ ...prev, [key]: value }));
        }}
      />
    </TooltipProvider>
  );
}

afterEach(async () => {
  await cleanup();
});

test('airtime switch is named by its label, and the label toggles it', async () => {
  const screen = await render(<AirtimeHarness />);
  const sw = screen.getByRole('switch', { name: 'Smaller share for poor links' });
  await expect.element(sw).not.toBeChecked();
  await screen.getByText('Smaller share for poor links', { exact: true }).click();
  await expect.element(sw).toBeChecked();
});

test('wake-schedule switch is named by its label, and the label toggles it', async () => {
  const screen = await render(<TwtHarness />);
  const sw = screen.getByRole('switch', { name: 'Offer wake schedules' });
  await expect.element(sw).not.toBeChecked();
  await screen.getByText('Offer wake schedules', { exact: true }).click();
  await expect.element(sw).toBeChecked();
});
