import 'virtual:milkflint-themes.css';
import '@/styles.css';
import type { ReactElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { airtimeBandDefaults } from '@/features/wifi/airtime';
import type { LiveBand } from '@/features/wifi/live';
import type { MloCardProps, MloForm } from '@/features/wifi/mlo';
import { MloCard } from '@/features/wifi/mlo-card';
import type { RadioForm } from '@/features/wifi/model';
import { MURU_DEFAULTS } from '@/features/wifi/muru';
import { twtOf } from '@/features/wifi/twt';
import { qrModules, wifiQrText } from '@/lib/qr';

// The browser keeps the theme another file's tests chose (lib/theme.ts reads it as it loads), and these
// read the default theme's hints and badges: forget it before anything is imported.
vi.hoisted(() => {
  localStorage.removeItem('milkflint.theme-id');
});

function band(radio: string, b: string, more: Partial<RadioForm> = {}): RadioForm {
  return {
    radio,
    band: b,
    enabled: true,
    channel: b === '2g' ? '6' : b === '5g' ? '36' : '37',
    modePrefix: 'EHT',
    width: b === '2g' ? '20' : '80',
    requireMode: '',
    txpower: '',
    allowDfs: true,
    iface: `default_${radio}`,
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
    airtime: true,
    airtimeBands: { ...airtimeBandDefaults(b), auto: 'balanced' },
    multicastToUnicast: false,
    muru: { ...MURU_DEFAULTS },
    ...more,
  };
}

function liveBand(radio: string, b: string, state: LiveBand['state']): LiveBand {
  return {
    radio,
    band: b,
    state,
    ssid: 'home',
    section: `default_${radio}`,
    channel: undefined,
    block: undefined,
    htmode: undefined,
    clients: 0,
    guests: undefined,
    weakest: undefined,
    down: undefined,
    up: undefined,
    sent: undefined,
    received: undefined,
    airtime: undefined,
    noise: undefined,
    txpower: undefined,
    history: [],
  };
}

const three = (): RadioForm[] => [band('radio0', '2g'), band('radio1', '5g'), band('radio2', '6g')];

const off: MloForm = { iface: undefined, enabled: false, ssid: '', key: '', hidden: false, radios: ['radio1', 'radio2'] };
const on: MloForm = {
  iface: 'milkflint_mlo',
  enabled: true,
  ssid: 'home-7',
  key: 'correct horse battery',
  hidden: false,
  radios: ['radio1', 'radio2'],
};

/** The card on a saved, running network over 5 + 6 GHz unless `props` say otherwise. */
function card(props: Partial<MloCardProps> = {}): { onChange: ReturnType<typeof vi.fn>; ui: ReactElement } {
  const onChange = vi.fn();
  return {
    onChange,
    ui: (
      <TooltipProvider>
        <MloCard mlo={on} saved={on} bands={three()} live={undefined} errors={{}} onChange={onChange} {...props} />
      </TooltipProvider>
    ),
  };
}

afterEach(async () => {
  await cleanup();
});

test('off, the card says what Multi-Link is and who it is for, and offers only the switch', async () => {
  const { ui, onChange } = card({ mlo: off, saved: off });
  const screen = await render(ui);

  await expect.element(screen.getByRole('heading', { name: 'Multi-Link network', level: 2 })).toBeVisible();
  await expect.element(screen.getByText(/a Wi-Fi 7 device \(most phones and laptops from 2024 on\)/)).toBeVisible();
  await expect.element(screen.getByText(/Older devices gain nothing from it/)).toBeVisible();
  await expect.element(screen.getByText('Off: turn it on with the switch.')).toBeVisible();
  await expect.element(screen.getByLabelText('Network name')).not.toBeInTheDocument();
  await expect.element(screen.getByRole('switch', { name: 'Link 5 GHz' })).not.toBeInTheDocument();

  const power = screen.getByRole('switch', { name: 'Multi-Link network on' });
  await expect.element(power).not.toBeChecked();
  await power.click();
  expect(onChange).toHaveBeenCalledExactlyOnceWith('enabled', true);
});

test('turned on but not saved, it says so and has the name and password it was turned off with', async () => {
  const kept: MloForm = { ...on, enabled: false };
  const { ui } = card({ mlo: { ...kept, enabled: true }, saved: kept });
  const screen = await render(ui);

  await expect.element(screen.getByText('On when saved')).toBeVisible();
  await expect.element(screen.getByText('Off: it turns on when you save.')).toBeVisible();
  await expect.element(screen.getByLabelText('Network name')).toHaveValue('home-7');
  // nothing is on air yet, so there is nothing to join
  await expect.element(screen.getByRole('img', { name: 'QR code to join home-7' })).not.toBeInTheDocument();
});

test('picking bands reports the radios in band order', async () => {
  // the bands arrive out of order, and the network links one radio the page doesn't show
  const bands = [band('radio2', '6g'), band('radio0', '2g'), band('radio1', '5g')];
  const { ui, onChange } = card({ bands, mlo: { ...on, radios: ['radio2', 'radio9'] } });
  const screen = await render(ui);

  const rows = screen.getByRole('list', { name: 'Bands it links' }).getByRole('listitem');
  await expect.element(rows.nth(0).getByText('2.4 GHz', { exact: true })).toBeVisible();
  await expect.element(rows.nth(1).getByText('5 GHz', { exact: true })).toBeVisible();
  await expect.element(rows.nth(2).getByText('6 GHz', { exact: true })).toBeVisible();
  await expect.element(screen.getByRole('switch', { name: 'Link 6 GHz' })).toBeChecked();
  await expect.element(screen.getByRole('switch', { name: 'Link 5 GHz' })).not.toBeChecked();

  await screen.getByRole('switch', { name: 'Link 2.4 GHz' }).click();
  expect(onChange).toHaveBeenLastCalledWith('radios', ['radio0', 'radio2', 'radio9']);
  await screen.getByRole('switch', { name: 'Link 5 GHz' }).click();
  expect(onChange).toHaveBeenLastCalledWith('radios', ['radio1', 'radio2', 'radio9']);
  await screen.getByRole('switch', { name: 'Link 6 GHz' }).click();
  expect(onChange).toHaveBeenLastCalledWith('radios', ['radio9']);
});

test('each band shows its state, and that Multi-Link keeps a radio on whose own network is off', async () => {
  const bands = [band('radio0', '2g'), band('radio1', '5g'), band('radio2', '6g', { enabled: false })];
  const live = [liveBand('radio0', '2g', 'online'), liveBand('radio1', '5g', 'online'), liveBand('radio2', '6g', 'checking')];
  const { ui } = card({ bands, live });
  const screen = await render(ui);

  const rows = screen.getByRole('list', { name: 'Bands it links' }).getByRole('listitem');
  await expect.element(rows.nth(0).getByText('Channel 6 · its own network is on')).toBeVisible();
  await expect.element(rows.nth(0).getByText('Online', { exact: true })).toBeVisible();
  await expect.element(rows.nth(1).getByText('Online', { exact: true })).toBeVisible();
  await expect.element(rows.nth(2).getByText('Channel 37 · its own network is off; Multi-Link keeps the radio on')).toBeVisible();
  await expect.element(rows.nth(2).getByText('Starting…', { exact: true })).toBeVisible();
  await expect.element(screen.getByText('home-7 · one network across 5 GHz and 6 GHz')).toBeVisible();
  // the network as a whole is on air only once every linked band is: 6 GHz is still starting
  expect(screen.getByText('Online', { exact: true }).elements()).toHaveLength(2);
  expect(screen.getByText('Starting…', { exact: true }).elements()).toHaveLength(2);
});

test('errors show under their fields', async () => {
  const { ui } = card({
    mlo: { ...on, ssid: '', key: 'short', radios: ['radio1'] },
    errors: { ssid: 'Enter a name.', key: 'At least 8 characters.', radios: 'Pick at least 2 bands.' },
  });
  const screen = await render(ui);

  await expect.element(screen.getByText('Enter a name.')).toBeVisible();
  await expect.element(screen.getByText('At least 8 characters.')).toBeVisible();
  await expect.element(screen.getByRole('alert')).toHaveTextContent('Pick at least 2 bands.');
  await expect.element(screen.getByLabelText('Network name')).toHaveAttribute('aria-invalid', 'true');
  await expect.element(screen.getByLabelText('Password', { exact: true })).toHaveAttribute('aria-invalid', 'true');
});

test('a linked 5 or 6 GHz band on an automatic channel gets a warning, other bands do not', async () => {
  // 2.4 GHz on Auto isn't linked, 5 GHz on Auto is
  const bands = [band('radio0', '2g', { channel: 'auto' }), band('radio1', '5g', { channel: 'auto' }), band('radio2', '6g')];
  const screen = await render(card({ bands }).ui);

  await expect.element(screen.getByText('5 GHz picks its channel automatically')).toBeVisible();
  await expect.element(screen.getByText(/on 6 GHz, 37 is a good one/)).toBeVisible();
  await expect
    .element(
      screen
        .getByRole('list', { name: 'Bands it links' })
        .getByRole('listitem')
        .nth(1)
        .getByText(/^Channel: Auto/),
    )
    .toBeVisible();

  await screen.rerender(card({ bands: three() }).ui);
  await expect.element(screen.getByText(/channel automatically/)).not.toBeInTheDocument();

  // an unlinked band on Auto is nobody's problem
  await screen.rerender(card({ bands, mlo: { ...on, radios: ['radio0', 'radio2'] } }).ui);
  await expect.element(screen.getByText(/channel automatically/)).not.toBeInTheDocument();
});

test('the password can be shown, the network is WPA3 only, and a saved network has a code to join', async () => {
  const { ui, onChange } = card({ mlo: { ...on, key: 'a new password' } });
  const screen = await render(ui);

  const password = screen.getByLabelText('Password', { exact: true });
  await expect.element(password).toHaveAttribute('type', 'password');
  await screen.getByRole('button', { name: 'Show password' }).click();
  await expect.element(password).toHaveAttribute('type', 'text');
  await password.fill('another one');
  expect(onChange).toHaveBeenLastCalledWith('key', 'another one');

  await expect.element(screen.getByText('WPA3 only: a device that only knows WPA2 can’t join this network.')).toBeVisible();
  await expect.element(screen.getByText(/Multi-Link is still young in OpenWrt/)).toBeVisible();
  // the code joins what's on air, not what's being typed
  await expect.element(screen.getByRole('img', { name: 'QR code to join home-7' })).toBeVisible();
  await expect.element(screen.getByText('For the saved network, until you save.')).toBeVisible();
});

test('a name a band already uses is pointed out', async () => {
  const { ui } = card({ mlo: { ...on, ssid: 'home' } });
  const screen = await render(ui);
  await expect.element(screen.getByText(/2.4 GHz’s own network has this name too/)).toBeVisible();
});

/** The path QrCode draws for `text`: to tell which code a card shows. */
function qrPath(text: string): string {
  let d = '';
  qrModules(text)?.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) d += `M${String(x + 4)} ${String(y + 4)}h1v1h-1z`;
    });
  });
  return d;
}

test('a hand-made WPA2/WPA3 network says WPA2 devices join too, and its code says WPA', async () => {
  const mixed: MloForm = { ...on, iface: 'cfg1', encryption: 'sae-mixed' };
  const screen = await render(card({ mlo: mixed, saved: mixed }).ui);

  await expect
    .element(screen.getByText('WPA2/WPA3, as it was set up by hand: a device that only knows WPA2 can join this network too.'))
    .toBeVisible();
  await expect.element(screen.getByText(/WPA3 only/)).not.toBeInTheDocument();
  const code = screen.getByRole('img', { name: 'QR code to join home-7' }).element().querySelector('path');
  expect(code?.getAttribute('d')).toBe(qrPath(wifiQrText('home-7', 'sae-mixed', 'correct horse battery')));
  expect(code?.getAttribute('d')).not.toBe(qrPath(wifiQrText('home-7', 'sae', 'correct horse battery')));
});

test('a hand-made network without a password here (OWE) keeps its security and has no password field', async () => {
  const owe: MloForm = { ...on, iface: 'cfg1', key: '', encryption: 'owe' };
  const screen = await render(card({ mlo: owe, saved: owe }).ui);

  await expect.element(screen.getByText(/Set up outside this page \(owe\) and kept as it is/)).toBeVisible();
  await expect.element(screen.getByLabelText('Password', { exact: true })).not.toBeInTheDocument();
  await expect.element(screen.getByRole('img', { name: 'QR code to join home-7' })).not.toBeInTheDocument();
});

test('a link that didn’t start shows on the badge', async () => {
  const withLink = (radio: string, b: string, state: NonNullable<LiveBand['mlo']>['state']): LiveBand => ({
    ...liveBand(radio, b, 'online'),
    mlo: { state, clients: 0 },
  });
  const screen = await render(
    card({ live: [liveBand('radio0', '2g', 'online'), withLink('radio1', '5g', 'online'), withLink('radio2', '6g', 'failed')] })
      .ui,
  );
  await expect.element(screen.getByText('Didn’t start', { exact: true })).toBeVisible();
});

test('on with every band’s own network off, it warns that older devices can’t join any Wi-Fi', async () => {
  const bands = three().map((b) => ({ ...b, enabled: false }));
  const screen = await render(card({ bands }).ui);

  await expect.element(screen.getByText('Every band’s own network is off')).toBeVisible();
  await expect.element(screen.getByText(/one without WPA3 can’t join your Wi-Fi at all/)).toBeVisible();
  await expect.element(screen.getByText(/Older devices gain nothing from it/)).not.toBeInTheDocument();

  // one band's own network on: as before
  await screen.rerender(card({ bands: [band('radio0', '2g'), ...bands.slice(1)] }).ui);
  await expect.element(screen.getByText('Every band’s own network is off')).not.toBeInTheDocument();
  await expect.element(screen.getByText(/Older devices gain nothing from it/)).toBeVisible();
});
