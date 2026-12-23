// The network and driver pages share a form. Only the MU-MIMO switch needs
// matching updates to the wireless and driver settings.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { airtimeBandDefaults } from '../src/features/wifi/airtime.ts';
import { MURU_DEFAULTS } from '../src/features/wifi/muru.ts';
import {
  driverChanged,
  driverChanges,
  driverImpacts,
  driverSection,
  impactLines,
  networkChanged,
  networkChanges,
  networkDriverSection,
  networkImpacts,
  type RadioForm,
  radarNote,
  radarCheckSeconds,
  validateDriver,
  validateNetwork,
} from '../src/features/wifi/model.ts';
import { radioChoices } from '../src/features/wifi/radio-limits.ts';
import { twtOf } from '../src/features/wifi/twt.ts';
import { type Change, sectionChanges } from '../src/lib/api/uci.ts';
import { section } from './uci-fixture.ts';

function band(radio: string, b: string, more: Partial<RadioForm> = {}): RadioForm {
  return {
    radio,
    band: b,
    enabled: true,
    channel: b === '2g' ? 'auto' : '36',
    modePrefix: 'HE',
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

const two = (): RadioForm[] => [band('radio0', '2g'), band('radio1', '5g')];
/** 5 GHz's radar channels and how long each one's check takes */
const options = { radio0: { dfs: [], cacMs: {} }, radio1: { dfs: [5260, 5280, 5300, 5320], cacMs: {} } };

/** Every option a list of changes sets or unsets, as section.option */
function touched(changes: readonly Change[]): string[] {
  return changes.flatMap((c) =>
    c.op === 'set'
      ? Object.keys(c.values).map((o) => `${c.section}.${o}`)
      : c.op === 'unset'
        ? c.options.map((o) => `${c.section}.${o}`)
        : [],
  );
}

const DRIVER_OPTIONS = /he_spr_|he_mu_edca_|he_twt_responder|multicast_to_unicast|qos_map_set/;

test('network changes leave unrelated wireless driver options alone', () => {
  const [before] = two();
  assert.ok(before !== undefined);
  const after = {
    ...before,
    ssid: 'new',
    key: 'another password',
    channel: '6',
    hidden: true,
    customBssid: '02:22:33:44:55:66',
    beamforming: false,
    muMimo: false,
  };
  const options = touched(networkChanges(after, before));
  assert.ok(options.includes('radio0.channel'));
  assert.ok(options.includes('default_radio0.ssid'));
  assert.ok(options.includes('default_radio0.key'));
  assert.ok(options.includes('default_radio0.macaddr'));
  assert.ok(options.includes('radio0.mu_beamformee'));
  for (const field of ['eht_su_beamformer', 'eht_mu_beamformer']) {
    assert.ok(networkChanges(after, before).some((c) => c.op === 'set' && c.values[field] === '0'));
    assert.ok(networkChanges(before, after).some((c) => c.op === 'unset' && c.options.includes(field)));
  }
  assert.deepEqual(
    options.filter((o) => DRIVER_OPTIONS.test(o)),
    [],
  );
});

test('a driver save writes only what changed of the driver’s options', () => {
  const [, before] = two();
  assert.ok(before !== undefined);
  const after: RadioForm = {
    ...before,
    spr: { mode: 'devices', threshold: -67 },
    holdBack: 'openwrt',
    twt: { ...before.twt, on: false },
    multicastToUnicast: true,
    qosMap: '0,0,2,16,1,1,255,255,18,22,24,38,40,40,44,46,48,56',
  };
  const options = touched(driverChanges(after, before));
  assert.deepEqual(options.sort(), [
    'default_radio1.multicast_to_unicast',
    'default_radio1.qos_map_set',
    'radio1.he_mu_edca_ac_be_timer',
    'radio1.he_mu_edca_ac_bk_timer',
    'radio1.he_mu_edca_ac_vi_timer',
    'radio1.he_mu_edca_ac_vo_timer',
    'radio1.he_spr_non_srg_obss_pd_max_offset',
    'radio1.he_spr_sr_control',
    'radio1.he_twt_responder',
  ]);
  // nothing of the network: its name, password, channel and on/off stay as LuCI or the other page left them
  assert.deepEqual(touched(driverChanges(before, before)), []);
});

test('each page sees only its own edits as unsaved', () => {
  const [before] = two();
  assert.ok(before !== undefined);
  assert.equal(networkChanged({ ...before, airtime: false, twt: { ...before.twt, maxIntervalMs: 1000 } }, before), false);
  assert.equal(driverChanged({ ...before, airtime: false }, before), true);
  assert.equal(driverChanged({ ...before, key: 'another password' }, before), false);
  assert.equal(networkChanged({ ...before, key: 'another password' }, before), true);
});

test('validation is split the same way', () => {
  const f = band('radio0', '2g', { key: 'short', airtimeBands: { ...airtimeBandDefaults('2g'), full: 'x', auto: 'manual' } });
  assert.deepEqual(Object.keys(validateNetwork(f)), ['key']);
  assert.ok(Object.keys(validateDriver(f)).includes('full'));
  // with the policy off its settings aren't saved, so they can't block a save
  assert.deepEqual(validateDriver({ ...f, airtime: false }), {});
});

test('the driver’s own options for every band go to milkflint.wifi', () => {
  const forms = two().map((f) => ({
    ...f,
    spr: { mode: 'off' as const, threshold: -72 },
    airtime: false,
    twt: { ...f.twt, maxIntervalMs: 120000 },
    muru: f.band === '5g' ? { mimoDl: false, ofdmaDl: true, mimoUl: true, ofdmaUl: false } : f.muru,
  }));
  const caps = {
    twtLimits: true,
    spr: { running: true, mode: 'auto' as const, control: null, offset: null },
    muru: { supported: true, running: true, mimo_dl: true, mimo_ul: false, ofdma_dl: true, ofdma_ul: false },
  };
  const supported = { radio0: caps, radio1: caps };
  const section = driverSection(forms, two(), supported);
  assert.deepEqual(driverSection(forms, forms, supported), {});
  assert.deepEqual(Object.keys(driverSection(forms, two(), {})), ['airtime_2g', 'airtime_5g']);
  const only5g = driverSection(forms, two(), { radio1: caps });
  assert.ok(!('spr_2g' in only5g) && !('twt_2g_max_interval' in only5g));
  assert.equal(only5g['twt_5g_max_interval'], '120000');
  assert.equal(section['spr_2g'], 'off');
  assert.equal(section['spr_5g'], 'off');
  assert.equal(section['airtime_5g'], undefined);
  assert.equal(section['muru_5g_mimo_dl'], '0');
  assert.equal(section['muru_5g_ofdma_dl'], undefined);
  assert.equal(section['muru_5g_mimo_ul'], '1');
  assert.equal(section['muru_5g_ofdma_ul'], undefined);
  assert.ok('twt_5g_max_interval' in section);
});

test('a new password: that band’s devices must join again, this one too if it’s there', () => {
  const saved = two();
  const forms = saved.map((f) => (f.band === '5g' ? { ...f, key: 'another password' } : f));
  const impacts = networkImpacts(forms, saved, false, options);
  assert.deepEqual(impacts, [{ band: '5g', kind: 'rejoin', changed: ['password'], radarS: 0 }]);
  assert.deepEqual(impactLines(impacts), [
    'Devices on 5 GHz will disconnect, including this device if it uses that network. Reconnect with the new password.',
  ]);
});

test('a new name and password on both bands are said once for both', () => {
  const saved = two();
  const forms = saved.map((f) => ({ ...f, ssid: 'other', key: 'another password' }));
  assert.deepEqual(impactLines(networkImpacts(forms, saved, false, options)), [
    'Devices on 2.4 GHz and 5 GHz will disconnect, including this device if it uses one of these networks. Reconnect with the new name and password.',
  ]);
  // on Auto with radar channels allowed, 5 GHz may pick one: only it waits for a radar check
  const auto = saved.map((f) => (f.band === '5g' ? { ...f, channel: 'auto' } : f));
  assert.deepEqual(
    impactLines(
      networkImpacts(
        auto.map((f) => ({ ...f, ssid: 'other' })),
        auto,
        false,
        options,
      ),
    ),
    [
      'Devices on 2.4 GHz and 5 GHz will disconnect, including this device if it uses one of these networks. Reconnect with the new name. The radar check on 5 GHz takes about a minute.',
    ],
  );
});

test('a radio change restarts its band, with the radar check a radar channel needs', () => {
  const saved = two();
  const forms = saved.map((f) => (f.band === '5g' ? { ...f, channel: '52' } : f));
  const impacts = networkImpacts(forms, saved, false, options);
  assert.deepEqual(impacts, [{ band: '5g', kind: 'restart', changed: [], radarS: 60 }]);
  assert.deepEqual(impactLines(impacts), [
    'Devices on 5 GHz will disconnect, including this device if it uses that network. They should reconnect automatically after the radio restarts. The radar check on 5 GHz takes about a minute.',
  ]);
  assert.match(radarNote(60) ?? '', /about a minute/);
  assert.equal(radarNote(0), undefined);
});

test('a new country restarts every band that is on; a band that was off drops nobody', () => {
  const saved = [band('radio0', '2g'), band('radio1', '5g', { enabled: false })];
  const impacts = networkImpacts(saved, saved, true, options);
  assert.deepEqual(
    impacts.map((i) => [i.band, i.kind]),
    [['2g', 'restart']],
  );
  // turning a band on drops nobody either
  const on = saved.map((f) => ({ ...f, enabled: true }));
  assert.deepEqual(networkImpacts(on, saved, false, options), []);
});

test('turning a band off, or every band', () => {
  const saved = two();
  const off5 = saved.map((f) => (f.band === '5g' ? { ...f, enabled: false } : f));
  assert.deepEqual(impactLines(networkImpacts(off5, saved, false, options)), [
    '5 GHz will turn off. Devices on 5 GHz will disconnect, including this device if it uses that network.',
  ]);
  const allOff = saved.map((f) => ({ ...f, enabled: false }));
  assert.deepEqual(impactLines(networkImpacts(allOff, saved, false, options), true), [
    'All Wi-Fi networks will turn off. Connect by Ethernet to keep access to the router.',
  ]);
});

test('a driver save restarts only bands whose wireless config it changes', () => {
  const saved = two();
  // the driver's own spatial reuse mode, live MURU flags and airtime policy apply at once, without a restart
  const atOnce = saved.map((f) => ({
    ...f,
    spr: { mode: 'off' as const, threshold: -72 },
    airtime: false,
    muru: { mimoDl: false, ofdmaDl: false, mimoUl: false, ofdmaUl: false },
  }));
  assert.deepEqual(driverImpacts(atOnce, saved, options), []);
  const restart = saved.map((f) => (f.band === '2g' ? { ...f, holdBack: 'openwrt' as const } : f));
  assert.deepEqual(driverImpacts(restart, saved, options), [{ band: '2g', kind: 'restart', changed: [], radarS: 0 }]);
});

test('saving a network clears a legacy random BSSID or replaces it with a validated address', () => {
  const [first] = two();
  assert.ok(first !== undefined);
  const before = { ...first, randomBssid: true };
  const changes = networkChanges({ ...before, ssid: 'Renamed' }, before);
  assert.ok(changes.some((c) => c.op === 'unset' && c.section === before.iface && c.options.includes('macaddr')));
  assert.notEqual(validateNetwork({ ...before, customBssid: 'random' }).customBssid, undefined);
  const custom = networkChanges({ ...before, customBssid: '02:22:33:44:55:66' }, before);
  assert.ok(custom.some((c) => c.op === 'set' && c.values['macaddr'] === '02:22:33:44:55:66'));
});

test('custom BSSID validates unicast MACs and writes wireless.<iface>.macaddr', () => {
  const [before] = two();
  assert.ok(before !== undefined);
  assert.ok(validateNetwork({ ...before, customBssid: '01:22:33:44:55:66' }).customBssid !== undefined);
  assert.ok(validateNetwork({ ...before, customBssid: '02:22:33:44:55:66' }).customBssid === undefined);
  const set = networkChanges({ ...before, customBssid: '02-22-33-44-55-66' }, before);
  assert.ok(set.some((c) => c.op === 'set' && c.section === before.iface && c.values['macaddr'] === '02:22:33:44:55:66'));
  const cleared = networkChanges({ ...before, customBssid: '' }, { ...before, customBssid: '02:22:33:44:55:66' });
  assert.ok(cleared.some((c) => c.op === 'unset' && c.section === before.iface && c.options.includes('macaddr')));
});

const limits = {
  channels: [36, 40, 44, 48, 52, 56, 60, 64].map((channel) => ({ channel, mhz: 5000 + 5 * channel })),
  htmodes: ['HE20', 'HE40', 'HE80', 'HE160'],
  dfs: [5260, 5280, 5300, 5320],
  txpowers: [5, 10, 15, 20, 25],
};
const lower = { start: 5150, end: 5250, max_bw: 80, eirp: 17, dfs: false, no_ir: false, indoor_only: true, auto_bw: true };
const upper = { ...lower, start: 5250, end: 5350, eirp: 23, dfs: true };
test('DFS auto exclusion leaves manual channels and their mandatory radar check intact', () => {
  const form = band('radio1', '5g', { channel: '52', allowDfs: false });
  const manual = radioChoices(form, limits, [lower, upper]);
  assert.deepEqual(manual.errors, {});
  assert.equal(manual.channels.length, 8);
  assert.deepEqual(manual.powers, [5, 10, 15, 20]);
  assert.equal(manual.limitFor('auto'), 17);
  assert.equal(manual.limitFor('52'), 23);
  const auto = radioChoices({ ...form, channel: 'auto', allowDfs: true }, limits, [lower, upper]);
  assert.equal(auto.limit, 17);
  assert.deepEqual(auto.powers, [5, 10, 15]);
  assert.equal(radarCheckSeconds(form, { dfs: limits.dfs, cacMs: {} }), 60);
  assert.equal(radioChoices({ ...form, channel: 'auto' }, limits, [upper]).errors.channel !== undefined, true);
  assert.ok(networkChanges({ ...form, allowDfs: true }, form).some((c) => c.op === 'set' && c.values['acs_exclude_dfs'] === '0'));
});

test('reject a forbidden channel, unsupported width and power after a country change', () => {
  const f = band('radio1', '5g', { width: '160', txpower: '20' });
  assert.deepEqual(radioChoices({ ...f, txpower: '' }, limits, [lower, upper]).errors, {});
  const restricted = radioChoices(f, limits, [lower]);
  assert.notEqual(restricted.errors.width, undefined);
  assert.notEqual(restricted.errors.txpower, undefined);
  assert.deepEqual(restricted.powers, [5, 10, 15]);
  assert.notEqual(radioChoices({ ...f, channel: '52' }, limits, [lower]).errors.channel, undefined);
  assert.notEqual(radioChoices(f, limits, [{ ...lower, no_ir: true }]).errors.channel, undefined);
  assert.notEqual(radioChoices(f, limits, [{ ...lower, no_ofdm: true }]).errors.channel, undefined);
  assert.notEqual(radioChoices({ ...f, modePrefix: 'EHT' }, limits, [lower, upper]).errors.mode, undefined);
  assert.deepEqual(radioChoices(f, undefined, undefined).errors, {});
  const off = radioChoices({ ...f, band: '6g', channel: 'auto' }, undefined, [lower]);
  assert.notEqual(off.errors.channel, undefined);
  assert.deepEqual(off.channels, []);
});

test('MU-MIMO changes only the matching downlink setting and respects driver defaults', () => {
  const saved = two();
  const off = saved.map((f) => ({ ...f, muMimo: false }));
  const muru = { supported: true, running: true, mimo_dl: true, mimo_ul: false, ofdma_dl: true, ofdma_ul: false };
  const caps = { radio0: { muru: { ...muru, supported: false } }, radio1: { muru } };
  const disabled = networkDriverSection(off, saved, caps);
  assert.deepEqual(disabled, { muru_5g_mimo_dl: '0' });
  assert.deepEqual(sectionChanges('milkflint', [], 'wifi', disabled), [
    { op: 'add', config: 'milkflint', type: 'wifi', name: 'wifi', values: { muru_5g_mimo_dl: '0' } },
  ]);
  const enabled = networkDriverSection(saved, off, caps);
  const old = section('wifi', 'wifi', { muru_5g_mimo_dl: '0', muru_5g_ofdma_dl: '0' });
  assert.deepEqual(sectionChanges('milkflint', [old], 'wifi', enabled), [
    { op: 'unset', config: 'milkflint', section: 'wifi', options: ['muru_5g_mimo_dl'] },
  ]);
  assert.deepEqual(
    networkDriverSection(
      saved.map((f) => ({ ...f, ssid: 'New' })),
      saved,
      caps,
    ),
    {},
  );
  assert.deepEqual(networkDriverSection(off, saved, {}), {});
});
