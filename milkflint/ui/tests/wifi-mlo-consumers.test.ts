// The pages beside Networks & radios with a Multi-Link (MLO) network on the
// router: one wifi-iface with `mlo` set and `device` naming several radios
// (as a list, or one string of names), which netifd shows under each radio
// it links with the same ifname (ap-mld0). They read it without dropping it,
// count its devices once, and never write to it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ifaceSchema } from '../src/features/wifi-health/api.ts';
import { summarizeWifiHealth } from '../src/features/wifi-health/model.ts';
import { guestApsByRadio, guestRadioSections } from '../src/features/wifi-guest/guest.ts';
import { listApIfaces, mloApIfaces, readForm, toChanges } from '../src/features/wifi-roaming/model.ts';
import type { Section } from '../src/lib/api/uci.ts';
import {
  accessPointsOf,
  apBand,
  stationFrequencies,
  apsOnRadio,
  MLO_BAND,
  mloIfnames,
  ownApIfname,
  type RadioStatus,
} from '../src/lib/api/wireless.ts';
import { ifaceRadios } from '../src/lib/wifi-iface.ts';
import { section } from './uci-fixture.ts';

// three radios; each band its own network, a guest network on 2.4 and 5 GHz,
// and the MLO network on 5 + 6 GHz (device as a list)
const radios = [
  section('wifi-device', 'radio0', { band: '2g', radio: '0' }),
  section('wifi-device', 'radio1', { band: '5g', radio: '1' }),
  section('wifi-device', 'radio2', { band: '6g', radio: '2' }),
];
const bands = [
  section('wifi-iface', 'default_radio0', { device: 'radio0', mode: 'ap', network: 'lan', ssid: 'Home' }),
  section('wifi-iface', 'default_radio1', { device: 'radio1', mode: 'ap', network: 'lan', ssid: 'Home' }),
  section('wifi-iface', 'default_radio2', { device: 'radio2', mode: 'ap', network: 'lan', ssid: 'Home' }),
];
const guests = [
  section('wifi-iface', 'guest_radio0', { device: 'radio0', mode: 'ap', network: 'guest', ssid: 'Guest' }),
  section('wifi-iface', 'guest_radio1', { device: 'radio1', mode: 'ap', network: 'guest', ssid: 'Guest' }),
];
const mloList = section('wifi-iface', 'milkflint_mlo', {
  device: ['radio1', 'radio2'],
  mlo: '1',
  mode: 'ap',
  network: 'lan',
  ssid: 'Home MLO',
  encryption: 'sae',
  key: 'secret-pass',
});
// one set up by hand, with the radios as one string
const mloString = section('wifi-iface', 'wifinet9', {
  device: 'radio1 radio2',
  mlo: '1',
  mode: 'ap',
  network: 'lan',
  ssid: 'Hand MLO',
});
const wireless: Section[] = [...radios, ...bands, ...guests, mloList];

// netifd's status: the MLO access point under both radios it links
const iface = (section: string, ifname: string, ssid: string, network: string[], extra: Record<string, unknown> = {}) => ({
  section,
  ifname,
  config: { ssid, mode: 'ap', network, ...extra },
});
const status: Record<string, RadioStatus> = {
  radio0: {
    up: true,
    config: { band: '2g' },
    interfaces: [iface('default_radio0', 'phy0.0-ap0', 'Home', ['lan']), iface('guest_radio0', 'phy0.0-ap1', 'Guest', ['guest'])],
  },
  radio1: {
    up: true,
    config: { band: '5g' },
    interfaces: [
      iface('default_radio1', 'phy0.1-ap0', 'Home', ['lan']),
      iface('guest_radio1', 'phy0.1-ap1', 'Guest', ['guest']),
      iface('milkflint_mlo', 'ap-mld0', 'Home MLO', ['lan']),
    ],
  },
  radio2: {
    up: true,
    config: { band: '6g' },
    // the 6 GHz band's own network off: only the MLO link is on air there
    interfaces: [iface('milkflint_mlo', 'ap-mld0', 'Home MLO', ['lan'])],
  },
};

test('an MLO access point is told by its ifname under two radios, or by its config', () => {
  assert.deepEqual([...mloIfnames(status)], ['ap-mld0']);
  // one link only up (the other radio off): its config still says so
  const one: Record<string, RadioStatus> = {
    radio1: { up: true, interfaces: [iface('milkflint_mlo', 'ap-mld0', 'Home MLO', ['lan'], { mlo: true })] },
  };
  assert.deepEqual([...mloIfnames(one)], ['ap-mld0']);
  assert.deepEqual([...mloIfnames({ radio0: status['radio0'] ?? { up: true } })], []);
});

test('each access point once: the MLO one under its first radio, with every radio it links', () => {
  const aps = accessPointsOf(status);
  assert.deepEqual(
    aps.map((a) => [a.ifname, a.radio, a.radios, a.mlo]),
    [
      ['phy0.0-ap0', 'radio0', ['radio0'], false],
      ['phy0.0-ap1', 'radio0', ['radio0'], false],
      ['phy0.1-ap0', 'radio1', ['radio1'], false],
      ['phy0.1-ap1', 'radio1', ['radio1'], false],
      ['ap-mld0', 'radio1', ['radio1', 'radio2'], true],
    ],
  );
});

test('a radio’s own access points carry its channel; the MLO one is apart', () => {
  const aps = accessPointsOf(status);
  const five = apsOnRadio(aps, 'radio1');
  assert.deepEqual(
    five.own.map((a) => a.ifname),
    ['phy0.1-ap0', 'phy0.1-ap1'],
  );
  assert.deepEqual(
    five.mlo.map((a) => a.ifname),
    ['ap-mld0'],
  );
  const six = apsOnRadio(aps, 'radio2');
  assert.deepEqual(six.own, []);
  assert.deepEqual(
    six.mlo.map((a) => a.ifname),
    ['ap-mld0'],
  );

  const mlo = mloIfnames(status);
  assert.equal(ownApIfname(status['radio1'] ?? { up: true }, mlo), 'phy0.1-ap0');
  // nothing of its own to ask, so the radio's channel comes from its config, and it isn't scanned through ap-mld0
  assert.equal(ownApIfname(status['radio2'] ?? { up: true }, mlo), undefined);
});

test('an MLO client reads as Multi-Link, not as the band one of its links happens to report', () => {
  assert.equal(apBand({ mlo: true, info: { frequency: 5180 } }), MLO_BAND);
  assert.equal(apBand({ mlo: false, info: { frequency: 5180 } }), '5 GHz');
  assert.equal(apBand({ mlo: false, info: undefined }), undefined);
});

test('a device on the MLO network counts once, however many radios list it', () => {
  // as the dashboard and All devices count: every station of every access point, by MAC
  const stations: Record<string, string[]> = {
    'phy0.1-ap0': ['aa:aa:aa:aa:aa:01'],
    'ap-mld0': ['aa:aa:aa:aa:aa:02', 'aa:aa:aa:aa:aa:03'],
  };
  const aps = accessPointsOf(status);
  const listed = aps.flatMap((a) => stations[a.ifname] ?? []);
  assert.equal(listed.length, 3);
  assert.equal(new Set(listed).size, 3);
  // per band: the 5 GHz tile counts its own network's device, the MLO ones count under Clients
  const own = (radio: string): number => apsOnRadio(aps, radio).own.reduce((n, a) => n + (stations[a.ifname]?.length ?? 0), 0);
  assert.equal(own('radio1'), 1);
  assert.equal(own('radio2'), 0);
});

test('guest Wi-Fi: radios a list-device MLO network keeps on are offered; the MLO network is never a guest access point', () => {
  // 6 GHz off, its own network gone: the MLO link alone still uses it
  const off = [
    section('wifi-device', 'radio0', { band: '2g' }),
    section('wifi-device', 'radio1', { band: '5g' }),
    section('wifi-device', 'radio2', { band: '6g', disabled: '1' }),
    section('wifi-device', 'radio3', { band: '6g', disabled: '1' }),
    mloList,
  ];
  assert.deepEqual(
    guestRadioSections(off).map((s) => s['.name']),
    ['radio0', 'radio1', 'radio2'],
  );
  assert.deepEqual(
    guestRadioSections([...off.slice(0, 4), mloString]).map((s) => s['.name']),
    ['radio0', 'radio1', 'radio2'],
  );

  const { all, byRadio } = guestApsByRadio(wireless, 'guest');
  assert.deepEqual(
    all.map((s) => s['.name']),
    ['guest_radio0', 'guest_radio1'],
  );
  assert.deepEqual(Object.keys(byRadio), ['radio0', 'radio1']);

  // an MLO network put on the guest network by hand is left out, so Save, Off and Remove never touch it
  const handGuest = section('wifi-iface', 'wifinet9', { device: 'radio1 radio2', mlo: '1', mode: 'ap', network: 'guest' });
  const withHand = guestApsByRadio([...wireless, handGuest], 'guest');
  assert.ok(!withHand.all.includes(handGuest));
  assert.ok(!Object.values(withHand.byRadio).includes(handGuest));
});

test('roaming: the MLO network isn’t offered and no roaming option is written to it', () => {
  for (const mlo of [mloList, mloString]) {
    const w = [...bands, ...guests, mlo];
    assert.deepEqual(
      listApIfaces(w).map((a) => [a.name, a.device]),
      [
        ['default_radio0', 'radio0'],
        ['default_radio1', 'radio1'],
        ['default_radio2', 'radio2'],
      ],
    );
    assert.deepEqual(
      mloApIfaces(w).map((a) => [a.name, a.device]),
      [[mlo['.name'], 'radio1 radio2']],
    );

    // all networks
    const all = toChanges({ ...readForm(w, []), ieee80211r: true, ieee80211k: true, bssTransition: true }, w, []);
    assert.ok(all.every((c) => !('section' in c) || c.section !== mlo['.name']));
    // some networks, the MLO one had roaming set by hand: still left as it is
    const hand = section('wifi-iface', mlo['.name'], {
      device: ifaceRadios(mlo),
      mlo: '1',
      mode: 'ap',
      network: 'lan',
      ieee80211r: '1',
    });
    const some = toChanges(
      { ...readForm([...bands, hand], []), applyAll: false, selected: ['default_radio0'] },
      [...bands, hand],
      [],
    );
    assert.ok(some.every((c) => !('section' in c) || c.section !== mlo['.name']));
  }
});

test('Wi-Fi health: an MLO network with 802.11k/v off isn’t a steering problem, roaming leaves it alone', () => {
  const base = {
    radios: [{ radio: 'radio1', band: '5 GHz', up: true, retryFailed: false }],
    assessments: [],
    usteerRunning: true,
    wpadFull: true,
    events: [],
  };
  const own = { name: 'default_radio1', ssid: 'Home', disabled: false, ieee80211r: true, ieee80211k: true, bss_transition: true };
  const mlo = {
    name: 'milkflint_mlo',
    ssid: 'Home MLO',
    disabled: false,
    ieee80211r: false,
    ieee80211k: false,
    bss_transition: false,
  };
  assert.equal(summarizeWifiHealth({ ...base, ifaces: [own, { ...mlo, mlo: true }] }).status, 'healthy');
  assert.equal(summarizeWifiHealth({ ...base, ifaces: [own, mlo] }).status, 'attention');
});

test('Wi-Fi health reads an MLO network’s radios whether the router sends them as a list or a string', () => {
  const row = {
    name: 'milkflint_mlo',
    ssid: 'Home MLO',
    disabled: false,
    ieee80211r: false,
    ieee80211k: false,
    bss_transition: false,
    mobility_domain: null,
    ft_over_ds: false,
  };
  // a list used to fail the whole page's load
  assert.equal(ifaceSchema.parse({ ...row, device: ['radio1', 'radio2'], mlo: true }).device, 'radio1 radio2');
  assert.equal(ifaceSchema.parse({ ...row, device: 'radio1 radio2', mlo: true }).device, 'radio1 radio2');
  // an older backend: no mlo field
  assert.equal(ifaceSchema.parse({ ...row, device: 'radio1' }).mlo, undefined);
});

test('the association frequency comes first, with only the other links negotiated by that device', () => {
  const ap = { mlo: true, info: { frequency: 2412 } };
  const clients = {
    'AA:01': { freq: 6135, links: [{ freq: 5180, address: 'BB:01' }, { freq: 6135 }, { freq: 0 }] },
    'AA:02': { freq: 5180 },
    'AA:03': {},
    'AA:05': { freq: 0, links: [{ freq: 2412 }] },
  };
  const frequencies = stationFrequencies({ clients });
  const band = (mac: string) => apBand(ap, { mac, ...frequencies.get(mac) });
  assert.equal(frequencies.get('aa:01')?.associationFrequency, 6135);
  assert.deepEqual(frequencies.get('bb:01')?.linkFrequencies, [6135, 5180]);
  assert.equal(frequencies.get('aa:05')?.associationFrequency, undefined);
  assert.equal(band('aa:05'), 'Multi-Link · 2.4 GHz');
  assert.equal(band('aa:01'), 'Multi-Link · 6 GHz + 5 GHz');
  assert.equal(band('bb:01'), band('aa:01'));
  assert.equal(band('aa:02'), 'Multi-Link · 5 GHz');
  assert.equal(band('aa:03'), MLO_BAND);
  assert.equal(band('aa:04'), MLO_BAND);
});
