// Check how the UI reads legacy WED settings and restores saved queues.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Change, Section } from '../src/lib/api/uci.ts';
import {
  hardwareOffloading,
  queuesTurnedOff,
  speedsText,
  type WedConfig,
  wedEffects,
  wedNeedsRestart,
  wedNow,
  wedOffChanges,
  wedOn,
  wedOnChanges,
  wedRestores,
} from '../src/features/tuning/wed.ts';

/** A pretend router's settings: config, then section, then option; a section's type is its ".type". */
type Options = Record<string, string>;
interface State {
  milkflint: Record<string, Options>;
  sqm: Record<string, Options>;
  firewall: Record<string, Options>;
}
type Config = keyof State;

/** a section's options; fails the test if it isn't there */
function sec(state: State, config: Config, name: string): Options {
  const s = state[config][name];
  assert.ok(s !== undefined, `no section ${config}.${name}`);
  return s;
}

/** the sections of a config without one of them */
function without(sections: Record<string, Options>, name: string): Record<string, Options> {
  return Object.fromEntries(Object.entries(sections).filter(([n]) => n !== name));
}

/** a section's options without one of them */
function unset(options: Options, option: string): Options {
  return Object.fromEntries(Object.entries(options).filter(([o]) => o !== option));
}

/** A household's: Smart Queue on the internet port, a guest speed limit, a VPN's queue, software offloading. */
function household(): State {
  return {
    milkflint: { wifi: { '.type': 'wifi', aql_be: '3000 8000' }, steering: { '.type': 'steering', rx_delay: '20' } },
    sqm: {
      eth1: { '.type': 'queue', enabled: '1', interface: 'eth1', download: '600000', upload: '60000' },
      guest: { '.type': 'queue', enabled: '1', interface: 'br-guest', download: '25000', upload: '0' },
      vpn: { '.type': 'queue', enabled: '1', interface: 'wg_out', download: '50000', upload: '20000' },
      spare: { '.type': 'queue', enabled: '0', interface: 'eth2', download: '1000', upload: '1000' },
    },
    firewall: { cfg01: { '.type': 'defaults', flow_offloading: '1', syn_flood: '1' }, lan: { '.type': 'zone', name: 'lan' } },
  };
}

function sections(state: State, config: Config): Section[] {
  return Object.entries(state[config]).map(([name, options]) => ({ ...options, '.name': name, '.type': options['.type'] ?? '' }));
}

function configOf(state: State): WedConfig {
  return { milkflint: sections(state, 'milkflint'), sqm: sections(state, 'sqm'), firewall: sections(state, 'firewall') };
}

/** The settings after a save's changes, as rpcd applies them. */
function applied(state: State, changes: readonly Change[]): State {
  const next = structuredClone(state);
  for (const c of changes) {
    assert.ok(c.config === 'milkflint' || c.config === 'sqm' || c.config === 'firewall', c.config);
    const config = c.config;
    switch (c.op) {
      case 'set':
        Object.assign(sec(next, config, c.section), c.values);
        break;
      case 'unset':
        next[config][c.section] = c.options.reduce(unset, sec(next, config, c.section));
        break;
      case 'add':
        next[config][c.name ?? 'cfg'] = { '.type': c.type, ...(c.values as Options) };
        break;
      case 'delete':
        next[config] = without(next[config], c.section);
        break;
      case 'order':
        break;
    }
  }
  return next;
}

// --- the page's model -------------------------------------------------------

test('turning WED on: Smart Queue and the guest limit off, the VPN’s queue left, flow offloading on, all remembered', () => {
  const before = household();
  const cfg = configOf(before);
  assert.equal(wedOn(cfg.milkflint), false);
  assert.deepEqual(
    queuesTurnedOff(cfg.sqm).map((q) => q['.name']),
    ['eth1', 'guest'],
  );
  assert.deepEqual(wedEffects(cfg), {
    queues: [
      { section: 'eth1', device: 'eth1', download: 600_000, upload: 60_000 },
      { section: 'guest', device: 'br-guest', download: 25_000, upload: 0 },
    ],
    offload: false,
    offloadHw: true,
  });
  const after = applied(before, wedOnChanges(cfg));
  assert.equal(after.milkflint['wifi']?.['wed'], '1');
  assert.equal(after.milkflint['wifi']['aql_be'], '3000 8000');
  assert.equal(after.sqm['eth1']?.['enabled'], '0');
  assert.equal(after.sqm['guest']?.['enabled'], '0');
  assert.equal(after.sqm['vpn']?.['enabled'], '1');
  assert.equal(after.sqm['spare']?.['enabled'], '0');
  // its speeds and the rest stay, for when it comes back
  assert.equal(after.sqm['eth1']['download'], '600000');
  assert.deepEqual(after.firewall['cfg01'], {
    '.type': 'defaults',
    flow_offloading: '1',
    syn_flood: '1',
    flow_offloading_hw: '1',
  });
  assert.deepEqual(after.milkflint['wed'], { '.type': 'wed', sqm: 'eth1 guest', offload: '1', offload_hw: '0' });
});

test('a save that changes nothing makes no changes: on when it’s on and in order, off when it’s off', () => {
  const on = applied(household(), wedOnChanges(configOf(household())));
  assert.deepEqual(wedOnChanges(configOf(on)), []);
  assert.deepEqual(wedOffChanges(configOf(household())), []);
});

test('turning WED off puts back exactly what it turned off, and forgets it', () => {
  const before = household();
  const on = applied(before, wedOnChanges(configOf(before)));
  assert.deepEqual(wedRestores(configOf(on)), {
    queues: [
      { section: 'eth1', device: 'eth1' },
      { section: 'guest', device: 'br-guest' },
    ],
    offload: undefined,
    offloadHw: false,
  });
  const off = applied(on, wedOffChanges(configOf(on)));
  // as before, but for hardware offloading set to "0" where it was unset: the firewall reads both as off
  assert.deepEqual(off, {
    ...before,
    firewall: { ...before.firewall, cfg01: { ...sec(before, 'firewall', 'cfg01'), flow_offloading_hw: '0' } },
  });
  assert.deepEqual(wedOffChanges(configOf(off)), []);
});

test('software offloading that was off before WED is off again after it', () => {
  const before = household();
  before.firewall['cfg01'] = unset(sec(before, 'firewall', 'cfg01'), 'flow_offloading');
  const on = applied(before, wedOnChanges(configOf(before)));
  assert.equal(on.firewall['cfg01']?.['flow_offloading'], '1');
  assert.deepEqual(on.milkflint['wed'], { '.type': 'wed', sqm: 'eth1 guest', offload: '0', offload_hw: '0' });
  const off = applied(on, wedOffChanges(configOf(on)));
  assert.equal(off.firewall['cfg01']?.['flow_offloading'], '0');
  assert.equal(off.firewall['cfg01']['flow_offloading_hw'], '0');
});

test('hardware offloading that was on before WED stays on after it', () => {
  const before = household();
  Object.assign(sec(before, 'firewall', 'cfg01'), { flow_offloading_hw: '1' });
  const on = applied(before, wedOnChanges(configOf(before)));
  // nothing of the firewall to remember: it was as WED needs it
  assert.deepEqual(on.milkflint['wed'], { '.type': 'wed', sqm: 'eth1 guest' });
  const off = applied(on, wedOffChanges(configOf(on)));
  assert.equal(off.firewall['cfg01']?.['flow_offloading_hw'], '1');
  assert.deepEqual(off, before);
});

test('with WED on, a queue turned on again elsewhere is turned off again, and remembered once', () => {
  const on = applied(household(), wedOnChanges(configOf(household())));
  Object.assign(sec(on, 'sqm', 'eth1'), { enabled: '1' });
  Object.assign(sec(on, 'firewall', 'cfg01'), { flow_offloading_hw: '0' });
  const again = applied(on, wedOnChanges(configOf(on)));
  assert.equal(again.sqm['eth1']?.['enabled'], '0');
  assert.equal(again.firewall['cfg01']?.['flow_offloading_hw'], '1');
  // what they were before WED, not what the edit made them
  assert.deepEqual(again.milkflint['wed'], { '.type': 'wed', sqm: 'eth1 guest', offload: '1', offload_hw: '0' });
});

test('turning WED off from a page that set the firewall itself leaves the firewall to it', () => {
  const on = applied(household(), wedOnChanges(configOf(household())));
  const changes = wedOffChanges(configOf(on), { keepFirewall: true });
  assert.ok(!changes.some((c) => c.config === 'firewall'));
  const off = applied(on, changes);
  assert.equal(off.sqm['eth1']?.['enabled'], '1');
  assert.equal(off.milkflint['wed'], undefined);
  assert.equal(off.milkflint['wifi']?.['wed'], undefined);
});

test('a queue removed while WED was on isn’t put back; one already on is left', () => {
  const on = applied(household(), wedOnChanges(configOf(household())));
  on.sqm = without(on.sqm, 'guest');
  Object.assign(sec(on, 'sqm', 'eth1'), { enabled: '1' });
  assert.deepEqual(wedRestores(configOf(on)).queues, []);
  const off = applied(on, wedOffChanges(configOf(on)));
  assert.equal(off.sqm['guest'], undefined);
});

test('a router without Smart Queue or a firewall defaults section: only the setting', () => {
  const bare: State = { milkflint: {}, sqm: {}, firewall: {} };
  const on = applied(bare, wedOnChanges(configOf(bare)));
  assert.deepEqual(on, { milkflint: { wifi: { '.type': 'wifi', wed: '1' } }, sqm: {}, firewall: {} });
  // the wifi section had only that: it goes with it
  assert.deepEqual(applied(on, wedOffChanges(configOf(on))), bare);
});

test('speeds in words', () => {
  assert.equal(speedsText(600_000, 60_000), '600 / 60 Mbit/s');
  assert.equal(speedsText(25_000, 0), '25 Mbit/s down');
  assert.equal(speedsText(0, 2500), '2.5 Mbit/s up');
  assert.equal(speedsText(0, 0), '');
});

test('what’s in effect now: the driver takes the setting at a restart', () => {
  assert.equal(wedNeedsRestart(true, undefined), false);
  assert.equal(wedNeedsRestart(true, { wanted: true, loaded: false, active: false }), true);
  assert.equal(wedNeedsRestart(false, { wanted: false, loaded: true, active: true }), true);
  assert.equal(wedNeedsRestart(true, { wanted: true, loaded: true, active: true }), false);
  assert.equal(wedNeedsRestart(true, { wanted: true, loaded: null, active: false }), false);
  assert.equal(wedNow(true, { wanted: true, loaded: true, active: true }), 'On');
  assert.equal(wedNow(false, { wanted: false, loaded: false, active: false }), 'Off');
  assert.match(wedNow(true, { wanted: true, loaded: false, active: false }), /once the router restarts/);
  assert.match(wedNow(false, { wanted: false, loaded: true, active: true }), /until the router restarts/);
  assert.match(wedNow(true, { wanted: true, loaded: true, active: false }), /no radio took it/);
});

test('enabling a speed limit cannot restore hardware offloading from an old WED backup', () => {
  const before = household();
  sec(before, 'firewall', 'cfg01')['flow_offloading_hw'] = '1';
  const legacy = applied(before, wedOnChanges(configOf(before)));
  const after = applied(legacy, wedOffChanges(configOf(legacy), { forShaping: true }));
  assert.equal(wedOn(configOf(after).milkflint), false);
  assert.equal(hardwareOffloading(configOf(after).firewall), false);
  assert.equal(sec(after, 'firewall', 'cfg01')['flow_offloading'], '1');
  assert.equal(sec(after, 'sqm', 'guest')['enabled'], '1');
  assert.equal(sec(after, 'sqm', 'vpn')['enabled'], '1');
});

test('a guest limit without a WED backup needs only the hardware flag switched off', () => {
  const before = household();
  sec(before, 'firewall', 'cfg01')['flow_offloading_hw'] = '1';
  const cfg = configOf(before);
  assert.equal(hardwareOffloading(cfg.firewall), true);
  assert.deepEqual(wedOffChanges(cfg, { forShaping: true }), [
    { op: 'set', config: 'firewall', section: 'cfg01', values: { flow_offloading_hw: '0' } },
  ]);
  assert.deepEqual(wedOffChanges(configOf(household()), { forShaping: true }), []);
});

test('enabling a guest limit leaves an inactive WED backup alone', () => {
  const before = household();
  before.milkflint['wed'] = { '.type': 'wed', sqm: 'guest', offload: '0' };
  sec(before, 'firewall', 'cfg01')['flow_offloading_hw'] = '1';
  sec(before, 'sqm', 'guest')['enabled'] = '0';
  assert.deepEqual(wedOffChanges(configOf(before), { forShaping: true }), [
    { op: 'set', config: 'firewall', section: 'cfg01', values: { flow_offloading_hw: '0' } },
  ]);
});
