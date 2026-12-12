// The Multi-Link (MLO) network on Networks & radios: where it's read from,
// that a band's own network never picks it up, what saving it writes (and
// keeps on), what's checked before, and what a save does to devices.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { airtimeBandDefaults } from '../src/features/wifi/airtime.ts';
import { mloLinkState, mloSectionsOf } from '../src/features/wifi/live.ts';
import { wirelessForms } from '../src/features/wifi/load.ts';
import {
  MLO_SECTION,
  mloChanges,
  type MloForm,
  mloHasKey,
  mloImpacts,
  mloOf,
  mloRadiosNeeded,
  mloSaveErrors,
  mloSecurity,
  validateMlo,
} from '../src/features/wifi/mlo.ts';
import {
  impactLines,
  modesFor,
  networkChanges,
  networkImpacts,
  type RadioForm,
  validateNetwork,
} from '../src/features/wifi/model.ts';
import { MURU_DEFAULTS } from '../src/features/wifi/muru.ts';
import { securityFor } from '../src/features/wifi/security.ts';
import { twtOf } from '../src/features/wifi/twt.ts';
import type { Change, Section } from '../src/lib/api/uci.ts';
import type { RadioStatus } from '../src/lib/api/wireless.ts';

function band(radio: string, b: string, more: Partial<RadioForm> = {}): RadioForm {
  return {
    radio,
    band: b,
    enabled: true,
    channel: b === '2g' ? 'auto' : b === '5g' ? '36' : '37',
    modePrefix: 'EHT',
    width: b === '2g' ? '20' : '160',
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

/** The Flint 4's three bands, in config order. */
const three = (): RadioForm[] => [band('radio0', '2g'), band('radio1', '5g'), band('radio2', '6g')];
const options = {
  radio0: { dfs: [], cacMs: {} },
  radio1: { dfs: [5260, 5280, 5300, 5320], cacMs: {} },
  radio2: { dfs: [], cacMs: {} },
};

const device = (name: string, b: string, values: Record<string, string> = {}): Section => ({
  '.type': 'wifi-device',
  '.name': name,
  band: b,
  ...values,
});
const iface = (name: string, values: Record<string, string | string[]>): Section => ({
  '.type': 'wifi-iface',
  '.name': name,
  mode: 'ap',
  network: 'lan',
  ...values,
});
const radios = (): Section[] => [device('radio0', '2g'), device('radio1', '5g'), device('radio2', '6g')];
const bandIfaces = (): Section[] => [
  iface('default_radio0', { device: 'radio0', ssid: 'home', encryption: 'sae-mixed', key: 'correct horse' }),
  iface('default_radio1', { device: 'radio1', ssid: 'home', encryption: 'sae-mixed', key: 'correct horse' }),
  iface('default_radio2', { device: 'radio2', ssid: 'home', encryption: 'sae', key: 'correct horse' }),
];

const saved = (more: Partial<MloForm> = {}): MloForm => ({
  iface: MLO_SECTION,
  enabled: true,
  ssid: 'home-7',
  key: 'seven links',
  hidden: false,
  radios: ['radio1', 'radio2'],
  ...more,
});

/** The values a list of changes sets on one section */
function setOn(changes: readonly Change[], section: string): Record<string, string | string[]> {
  return Object.fromEntries(changes.flatMap((c) => (c.op === 'set' && c.section === section ? Object.entries(c.values) : [])));
}

test('mloOf: none yet is a new one, off, on 5 and 6 GHz', () => {
  const m = mloOf([...radios(), ...bandIfaces()], three());
  assert.deepEqual(m, { iface: undefined, enabled: false, ssid: '', key: '', hidden: false, radios: ['radio1', 'radio2'] });
  // only the default bands the router has
  assert.deepEqual(mloOf([], [band('radio0', '2g'), band('radio1', '5g')]).radios, ['radio1']);
});

test('mloOf: MilkFlint’s own section comes first, its radios in band order', () => {
  const sections = [
    ...bandIfaces(),
    iface('cfg_hand', { device: ['radio0', 'radio1'], mlo: '1', ssid: 'by hand' }),
    iface(MLO_SECTION, {
      device: ['radio2', 'radio1'],
      mlo: '1',
      ssid: 'home-7',
      key: 'seven links',
      hidden: '1',
      disabled: '1',
    }),
  ];
  assert.deepEqual(mloOf(sections, three()), {
    iface: MLO_SECTION,
    enabled: false,
    ssid: 'home-7',
    key: 'seven links',
    hidden: true,
    radios: ['radio1', 'radio2'],
    // none set: OpenWrt's default, an open network
    encryption: 'none',
  });
});

test('mloOf: one set up by hand, with device as a string or a list, a radio not here kept last', () => {
  const asString = mloOf([iface('cfg1', { device: 'radio2 radio0', mlo: '1', ssid: 'x', key: 'k' })], three());
  assert.equal(asString.iface, 'cfg1');
  assert.equal(asString.enabled, true);
  assert.deepEqual(asString.radios, ['radio0', 'radio2']);
  const asList = mloOf([iface('cfg1', { device: ['radio1', 'radio9', 'radio2'], mlo: '1' })], three());
  assert.deepEqual(asList.radios, ['radio1', 'radio2', 'radio9']);
  // a client (sta) with mlo isn't the network
  assert.equal(mloOf([iface('cfg1', { device: ['radio1', 'radio2'], mlo: '1', mode: 'sta' })], three()).iface, undefined);
});

test('a band’s own network never picks up the MLO network', () => {
  // the MLO section comes first in the file, as one set up by hand may
  const sections = [
    ...radios(),
    iface(MLO_SECTION, { device: ['radio1', 'radio2'], mlo: '1', ssid: 'home-7', key: 'seven links' }),
    ...bandIfaces(),
  ];
  const { forms, mlo } = wirelessForms(sections, []);
  assert.deepEqual(
    forms.map((f) => [f.radio, f.iface]),
    [
      ['radio0', 'default_radio0'],
      ['radio1', 'default_radio1'],
      ['radio2', 'default_radio2'],
    ],
  );
  assert.equal(mlo.iface, MLO_SECTION);
  // device as a one-item list is still the band's own
  const listed = wirelessForms([...radios(), iface('own', { device: ['radio1'], ssid: 'x' })], []).forms;
  assert.equal(listed.find((f) => f.radio === 'radio1')?.iface, 'own');
});

test('a radio only the MLO network uses is a band, with its own network off', () => {
  const sections = [
    device('radio0', '2g'),
    device('radio1', '5g'),
    // off, its own network gone: before MLO, not a band here at all
    device('radio2', '6g', { disabled: '1' }),
    iface('default_radio0', { device: 'radio0', ssid: 'home' }),
    iface('default_radio1', { device: 'radio1', ssid: 'home' }),
    iface(MLO_SECTION, { device: ['radio1', 'radio2'], mlo: '1', ssid: 'home-7' }),
  ];
  const { forms } = wirelessForms(sections, []);
  const six = forms.find((f) => f.radio === 'radio2');
  assert.ok(six !== undefined);
  assert.equal(six.iface, undefined);
  assert.equal(six.enabled, false);
  // on with the MLO network alone: its own network is still off
  sections[2] = device('radio2', '6g');
  assert.equal(wirelessForms(sections, []).forms.find((f) => f.radio === 'radio2')?.enabled, false);
});

test('keep-radio-on: a band’s own network off keeps the radio the MLO network needs', () => {
  const [, before] = three();
  assert.ok(before !== undefined);
  const off = { ...before, enabled: false };
  assert.equal(setOn(networkChanges(off, before, true), 'radio1')['disabled'], '0');
  assert.equal(setOn(networkChanges(off, before, true), 'default_radio1')['disabled'], '1');
  // without it, as before: the radio goes off with its network
  assert.equal(setOn(networkChanges(off, before), 'radio1')['disabled'], '1');
  assert.equal(setOn(networkChanges(off, before), 'default_radio1')['disabled'], '1');
  // only the MLO network as saved on needs them
  assert.deepEqual(mloRadiosNeeded(saved(), three()), ['radio1', 'radio2']);
  assert.deepEqual(mloRadiosNeeded(saved({ enabled: false }), three()), []);
});

test('mloChanges: a new one turned on adds MilkFlint’s section, WPA3 only', () => {
  const before = mloOf([], three());
  const m = { ...before, enabled: true, ssid: 'home-7', key: 'seven links' };
  assert.deepEqual(mloChanges(m, before, three()), [
    {
      op: 'add',
      config: 'wireless',
      type: 'wifi-iface',
      name: MLO_SECTION,
      values: {
        device: ['radio1', 'radio2'],
        mode: 'ap',
        network: 'lan',
        mlo: '1',
        encryption: 'sae',
        key: 'seven links',
        ssid: 'home-7',
        hidden: '0',
        dtim_period: '1',
        disabled: '0',
      },
    },
  ]);
  // a new one that stays off writes nothing
  assert.deepEqual(mloChanges({ ...before, ssid: 'typed' }, before, three()), []);
});

test('mloChanges: one set up by hand gets only what changed', () => {
  const sections = [
    iface('cfg1', {
      device: 'radio1 radio2',
      mlo: '1',
      ssid: 'home-7',
      key: 'seven links',
      encryption: 'sae+gcmp256',
      ifname: 'mld7',
    }),
  ];
  const before = mloOf(sections, three());
  assert.deepEqual(mloChanges(before, before, three()), []);
  assert.deepEqual(mloChanges({ ...before, ssid: 'new' }, before, three()), [
    { op: 'set', config: 'wireless', section: 'cfg1', values: { ssid: 'new' } },
  ]);
  assert.deepEqual(setOn(mloChanges({ ...before, key: 'another one', hidden: true }, before, three()), 'cfg1'), {
    key: 'another one',
    hidden: '1',
  });
  assert.deepEqual(setOn(mloChanges({ ...before, radios: ['radio0', 'radio1', 'radio2'] }, before, three()), 'cfg1'), {
    device: ['radio0', 'radio1', 'radio2'],
  });
});

test('mloChanges: a hand-made one without SAE becomes WPA3 when saved', () => {
  const before = mloOf(
    [iface('cfg1', { device: ['radio1', 'radio2'], mlo: '1', ssid: 'x', key: 'old', encryption: 'psk2' })],
    three(),
  );
  assert.deepEqual(setOn(mloChanges({ ...before, key: 'seven links' }, before, three()), 'cfg1'), {
    key: 'seven links',
    encryption: 'sae',
  });
  const mixed = mloOf([iface('cfg1', { device: ['radio1', 'radio2'], mlo: '1', encryption: 'sae-mixed' })], three());
  assert.equal(setOn(mloChanges({ ...mixed, ssid: 'y' }, mixed, three()), 'cfg1')['encryption'], 'sae');
});

test('mloChanges: turned off keeps the section', () => {
  assert.deepEqual(mloChanges(saved({ enabled: false }), saved(), three()), [
    { op: 'set', config: 'wireless', section: MLO_SECTION, values: { disabled: '1' } },
  ]);
});

test('mloChanges: a radio that’s off is turned on for its link, its own network kept off', () => {
  const forms = three().map((f) => (f.radio === 'radio2' ? { ...f, enabled: false } : f));
  const changes = mloChanges(saved(), saved({ enabled: false }), forms);
  assert.deepEqual(setOn(changes, MLO_SECTION), { disabled: '0' });
  assert.deepEqual(setOn(changes, 'radio2'), { disabled: '0' });
  // a band that's on already has its radio on
  assert.deepEqual(setOn(changes, 'radio1'), {});
  // its own network, perhaps still on in the config from before the radio went off, stays off
  assert.deepEqual(setOn(changes, 'default_radio2'), { disabled: '1' });
});

test('mloChanges: old state, radio off and its own network not disabled, never goes on air with the link', () => {
  const sections = [
    device('radio0', '2g'),
    device('radio1', '5g'),
    device('radio2', '6g', { disabled: '1' }),
    ...bandIfaces(),
    iface(MLO_SECTION, { device: ['radio1', 'radio2'], mlo: '1', ssid: 'home-7', key: 'seven links', disabled: '1' }),
  ];
  const { forms, mlo } = wirelessForms(sections, []);
  assert.equal(forms.find((f) => f.radio === 'radio2')?.enabled, false);
  const changes = mloChanges({ ...mlo, enabled: true }, mlo, forms);
  assert.deepEqual(setOn(changes, 'radio2'), { disabled: '0' });
  assert.deepEqual(setOn(changes, 'default_radio2'), { disabled: '1' });
});

test('mloChanges: a radio it no longer needs goes off where its band’s own network is off (M2)', () => {
  // MLO on 5 and 6 GHz, both bands' own networks off: their radios were kept on for it
  const forms = three().map((f) => (f.band === '2g' ? f : { ...f, enabled: false }));
  // turned off: both radios go off
  const off = mloChanges(saved({ enabled: false }), saved(), forms);
  assert.deepEqual(setOn(off, 'radio1'), { disabled: '1' });
  assert.deepEqual(setOn(off, 'radio2'), { disabled: '1' });
  assert.deepEqual(
    mloImpacts(saved({ enabled: false }), saved(), forms, forms, false, options, []).map((im) => [im.band, im.kind]),
    [
      ['5g', 'off'],
      ['6g', 'off'],
      ['mlo', 'off'],
    ],
  );
  // 6 GHz unpicked (2.4 GHz linked instead): only 6 GHz goes off, 5 GHz stays on for its link
  const moved = saved({ radios: ['radio0', 'radio1'] });
  const changes = mloChanges(moved, saved(), forms);
  assert.deepEqual(setOn(changes, 'radio2'), { disabled: '1' });
  assert.deepEqual(setOn(changes, 'radio1'), { disabled: '0' });
  assert.deepEqual(
    mloImpacts(moved, saved(), forms, forms, false, options, [])
      .filter((im) => im.kind === 'off')
      .map((im) => im.band),
    ['6g'],
  );
  // a band whose own network is on keeps its radio
  assert.deepEqual(setOn(mloChanges(saved({ enabled: false }), saved(), three()), 'radio2'), {});
});

test('mloChanges: a radio the page doesn’t show stays in device when the bands change', () => {
  const before = mloOf([iface('cfg1', { device: ['radio1', 'radio9', 'radio2'], mlo: '1', encryption: 'sae' })], three());
  assert.deepEqual(setOn(mloChanges({ ...before, radios: ['radio0', ...before.radios] }, before, three()), 'cfg1'), {
    device: ['radio0', 'radio1', 'radio2', 'radio9'],
  });
  // unchanged bands: device isn't written
  assert.deepEqual(setOn(mloChanges({ ...before, ssid: 'x' }, before, three()), 'cfg1'), { ssid: 'x' });
});

test('mloChanges: hand-made security is kept unless a WPA3 password is needed', () => {
  const psk2 = mloOf(
    [iface('cfg1', { device: ['radio1', 'radio2'], mlo: '1', ssid: 'x', key: 'old password', encryption: 'psk2' })],
    three(),
  );
  // An explicit edit upgrades the personal network, including a rename.
  assert.deepEqual(setOn(mloChanges({ ...psk2, ssid: 'y' }, psk2, three()), 'cfg1'), { ssid: 'y', encryption: 'sae' });
  // turned on, it must be WPA3 to carry MLO
  const offPsk2 = { ...psk2, enabled: false };
  assert.equal(setOn(mloChanges(psk2, offPsk2, three()), 'cfg1')['encryption'], 'sae');
  // security without a password here is never touched, nor is a key written
  for (const encryption of ['owe', 'wpa3', 'wpa2', 'none']) {
    const other = mloOf([iface('cfg1', { device: ['radio1', 'radio2'], mlo: '1', ssid: 'x', encryption })], three());
    const written = setOn(
      mloChanges({ ...other, ssid: 'y', key: 'typed anyway', enabled: true }, { ...other, enabled: false }, three()),
      'cfg1',
    );
    assert.deepEqual(written, { ssid: 'y', disabled: '0' }, encryption);
    // and no password is asked for
    const errors = validateMlo({ ...other, key: '' }, three());
    assert.equal(errors.key, undefined, encryption);
    assert.equal(errors.security !== undefined, encryption === 'wpa2' || encryption === 'none');
  }
});

test('mloSaveErrors: an untouched hand-made MLO network never blocks saving (M5)', () => {
  // one link, a radio the page doesn't show: OpenWrt runs it as it is
  const hand = mloOf([iface('cfg1', { device: ['radio1', 'radio9'], mlo: '1', ssid: 'x', encryption: 'sae' })], three());
  assert.notDeepEqual(validateMlo(hand, three()), {});
  assert.deepEqual(mloSaveErrors(hand, hand, three()), {});
  // edited, it's checked
  assert.equal(mloSaveErrors({ ...hand, ssid: 'y' }, hand, three()).radios, 'Pick at least 2 bands.');
});

test('mloSecurity: what the card says and the QR code use', () => {
  assert.equal(mloSecurity({}), 'wpa3');
  assert.equal(mloSecurity({ encryption: 'sae+gcmp256' }), 'wpa3');
  assert.equal(mloSecurity({ encryption: 'sae-mixed' }), 'mixed');
  assert.equal(mloSecurity({ encryption: 'psk3-mixed' }), 'mixed');
  assert.equal(mloSecurity({ encryption: 'sae-compat' }), 'mixed');
  assert.equal(mloSecurity({ encryption: 'psk2+ccmp' }), 'wpa2');
  assert.equal(mloSecurity({ encryption: 'owe' }), 'other');
  assert.equal(mloHasKey({ encryption: 'wpa3' }), false);
});

test('live: a Multi-Link link that never comes up didn’t start', () => {
  assert.equal(mloLinkState(true, undefined, false, 0), 'off');
  assert.equal(mloLinkState(false, { up: true, carrier: true }, false, 0), 'online');
  assert.equal(mloLinkState(false, { up: false }, false, 10_000), 'starting');
  assert.equal(mloLinkState(false, undefined, false, 31_000), 'failed');
  assert.equal(mloLinkState(false, { up: false }, true, 0), 'failed');
  // up without carrier: choosing a channel or checking for radar, not failed
  assert.equal(mloLinkState(false, { up: true, carrier: false }, false, 60_000), 'starting');
});

test('validateMlo: name, WPA3 password and two bands, only while on', () => {
  const forms = three();
  assert.deepEqual(validateMlo(saved(), forms), {});
  assert.deepEqual(validateMlo(saved({ enabled: false, ssid: '', key: '', radios: [] }), forms), {});
  assert.deepEqual(validateMlo(saved({ ssid: '', key: 'short', radios: ['radio1'] }), forms), {
    ssid: 'Enter a network name of 1 to 32 bytes.',
    key: 'Use 8 to 63 characters.',
    radios: 'Pick at least 2 bands.',
  });
  assert.equal(validateMlo(saved({ ssid: 'ü'.repeat(17) }), forms).ssid, 'Enter a network name of 1 to 32 bytes.');
  assert.match(validateMlo(saved({ key: 'a'.repeat(64) }), forms).key ?? '', /WPA3/);
  // a radio that isn't here doesn't count
  assert.equal(validateMlo(saved({ radios: ['radio1', 'radio9'] }), forms).radios, 'Pick at least 2 bands.');
});

test('impacts: turning the MLO network off, and Wi-Fi off with it', () => {
  const forms = three();
  const off = mloImpacts(saved({ enabled: false }), saved(), forms, forms, false, options, []);
  assert.deepEqual(
    off.map((im) => [im.band, im.kind]),
    [
      ['5g', 'restart'],
      ['6g', 'restart'],
      ['mlo', 'off'],
    ],
  );
  assert.ok(
    impactLines(off).includes(
      'Multi-Link (MLO) will turn off. Devices on Multi-Link (MLO) will disconnect, including this device if it uses that network.',
    ),
  );
});

test('impacts: a new name or password, and the bands it restarts', () => {
  const forms = three();
  const renamed = mloImpacts(saved({ ssid: 'new', key: 'new password' }), saved(), forms, forms, false, options, []);
  assert.deepEqual(impactLines(renamed), [
    // 160 MHz from channel 36 takes in radar channels
    'Devices on 5 GHz and 6 GHz will disconnect, including this device if it uses one of these networks. They should reconnect automatically after the radio restarts. The radar check on 5 GHz takes about a minute.',
    'Devices on Multi-Link (MLO) will disconnect, including this device if it uses that network. Reconnect with the new name and password.',
  ]);
  // a band that restarts for its own changes isn't said twice, and takes the MLO link with it
  const moved = forms.map((f) => (f.radio === 'radio2' ? { ...f, channel: '5' } : f));
  const bandImpacts = networkImpacts(moved, forms, false, options);
  const linkOnly = mloImpacts(saved(), saved(), moved, forms, false, options, bandImpacts);
  assert.deepEqual(
    linkOnly.map((im) => [im.band, im.kind]),
    [['mlo', 'restart']],
  );
  // a band it doesn't link doesn't touch it
  const twoG = forms.map((f) => (f.radio === 'radio0' ? { ...f, channel: '6' } : f));
  assert.deepEqual(mloImpacts(saved(), saved(), twoG, forms, false, options, networkImpacts(twoG, forms, false, options)), []);
  // turned on for the first time: only the bands it restarts
  const fresh = mloOf([], forms);
  const on = mloImpacts({ ...fresh, enabled: true, ssid: 'x', key: 'seven links' }, fresh, forms, forms, false, options, []);
  assert.deepEqual(
    on.map((im) => [im.band, im.kind]),
    [
      ['5g', 'restart'],
      ['6g', 'restart'],
    ],
  );
});

test('live: the MLO interface is told apart from a band’s own network', () => {
  const radio = (interfaces: { section: string; ifname: string }[]): RadioStatus => ({ up: true, interfaces });
  const status = {
    radio0: radio([{ section: 'default_radio0', ifname: 'phy0.0-ap0' }]),
    radio1: radio([
      { section: 'default_radio1', ifname: 'phy0.1-ap0' },
      { section: MLO_SECTION, ifname: 'ap-mld0' },
    ]),
    radio2: radio([
      { section: MLO_SECTION, ifname: 'ap-mld0' },
      { section: 'default_radio2', ifname: 'phy0.2-ap0' },
    ]),
  };
  assert.deepEqual([...mloSectionsOf(status)], [MLO_SECTION]);
  // one link left (the other radio off): known by its name
  assert.deepEqual([...mloSectionsOf({ radio1: radio([{ section: 'cfg1', ifname: 'ap-mld0' }]) })], ['cfg1']);
  assert.deepEqual([...mloSectionsOf({ radio1: radio([{ section: 'own', ifname: 'phy0.1-ap0' }]) })], []);
});

test('6 GHz offers SAE and OWE while legacy security remains available on the lower bands', () => {
  assert.deepEqual(
    securityFor(true).map((s) => s.value),
    ['sae', 'owe'],
  );
  for (const encryption of ['psk-mixed', 'psk2', 'sae-mixed', 'none']) {
    assert.ok(securityFor(false).some((o) => o.value === encryption));
    for (const b of ['2g', '5g']) assert.equal(validateNetwork(band('radio0', b, { encryption })).security, undefined);
    assert.ok(validateNetwork(band('radio2', '6g', { encryption })).security !== undefined);
  }
  const old = band('radio2', '6g', { encryption: 'sae' });
  assert.ok(validateNetwork({ ...old, cipher: 'tkip+ccmp' }).security !== undefined);
  const enterprise = { ...old, encryption: 'wpa3', key: '' };
  assert.deepEqual(validateNetwork(enterprise), {});
  assert.equal(setOn(networkChanges({ ...enterprise, ssid: 'renamed' }, enterprise), 'default_radio2')['key'], undefined);
  const owe = { ...old, encryption: 'owe', key: '' };
  assert.deepEqual(validateNetwork(owe), {});
  const changes = networkChanges(owe, old);
  assert.equal(setOn(changes, 'default_radio2')['key'], undefined);
  assert.ok(changes.some((c) => c.op === 'unset' && c.options.includes('key')));
});

test('Multi-Link requires Wi-Fi 7 even when only a linked radio changed', () => {
  const links = saved();
  const forms = three().map((f) => (f.band === '6g' ? { ...f, modePrefix: 'HE' } : f));
  assert.match(validateMlo(links, forms).radios ?? '', /Wi-Fi 7/);
  assert.match(mloSaveErrors(links, links, forms, three()).radios ?? '', /Wi-Fi 7/);
  assert.deepEqual(mloSaveErrors({ ...links, enabled: false }, links, forms, three()), {});
  assert.deepEqual(mloSaveErrors(links, links, forms, forms), {});
  assert.deepEqual(validateMlo({ ...links, radios: ['radio0', 'radio1'] }, forms), {});
});

test('320 MHz is offered only for 6 GHz EHT radios with driver support', () => {
  const caps = ['EHT320', 'HE320', 'HE160', 'EHT160'];
  assert.deepEqual(
    modesFor('6g', caps)
      .filter((m) => m.widths.includes('320'))
      .map((m) => m.prefix),
    ['EHT'],
  );
  for (const modes of [modesFor('6g', undefined), modesFor('2g', caps), modesFor('5g', caps)])
    assert.ok(!modes.some((mode) => mode.widths.includes('320')));
});
