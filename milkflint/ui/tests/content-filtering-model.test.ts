import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyPresetToGlobal,
  applyPresetToProfile,
  DEFAULT_GLOBAL_CONFIG,
  defaultProfileConfig,
  describeFilterReason,
  expandCategoryServices,
  formatAllowSchedule,
  globalConfigChanges,
  normalizeDomain,
  parseGlobalConfig,
  parseProfiles,
  profileChanges,
  setBlocklist,
  summarizeContentFilter,
  validateAllowSchedule,
  validateDomain,
} from '@/features/content-filtering/model';
import { personChanges } from '@/features/device-control/model';
import { parseFirewall } from '@/features/firewall/model';
import type { Section } from '@/lib/api/uci';
import { section } from './uci-fixture.ts';

test('presets configure safety, categories, lists and enforcement as expected', () => {
  const family = applyPresetToGlobal(DEFAULT_GLOBAL_CONFIG, 'family');
  assert.equal(family.enabled, true);
  assert.equal(family.adult, true);
  assert.equal(family.safeSearch, true);
  assert.equal(family.blockDot, true);
  assert.equal(family.blockPrivateRelay, true);
  assert.ok(family.categories.includes('gambling'));
  assert.ok(family.lists.includes('adult'));

  const strict = applyPresetToGlobal(DEFAULT_GLOBAL_CONFIG, 'strict');
  assert.equal(strict.blockDoh, true);
  assert.ok(strict.categories.includes('social'));
  assert.ok(strict.lists.includes('doh_bypass'));

  const off = applyPresetToGlobal(strict, 'off');
  assert.equal(off.enabled, false);
  assert.equal(off.preset, 'off');

  const profStrict = applyPresetToProfile(defaultProfileConfig('devctl_ab12'), 'strict');
  assert.equal(profStrict.enabled, true);
  assert.ok(profStrict.categories.includes('games'));
});

test('normalizeDomain and validateDomain reject malformed input', () => {
  assert.equal(normalizeDomain('HTTPS://TikTok.COM/some/path '), 'tiktok.com');
  assert.equal(validateDomain('example.com'), undefined);
  assert.notEqual(validateDomain('localhost'), undefined);
  assert.notEqual(validateDomain('-bad.com'), undefined);
  assert.notEqual(validateDomain('bad space.com'), undefined);
});

test('expandCategoryServices deduplicates overlapping categories and services', () => {
  const expanded = expandCategoryServices(['gambling'], ['tiktok', 'bet365']);
  assert.ok(expanded.includes('bet365'));
  assert.ok(expanded.includes('tiktok'));
  assert.equal(new Set(expanded).size, expanded.length);
});

test('allow schedule validates times and formats summary cleanly', () => {
  assert.equal(validateAllowSchedule({ enabled: true, days: ['Mon', 'Wed'], start: '16:00', stop: '19:00' }), undefined);
  assert.notEqual(validateAllowSchedule({ enabled: true, days: [], start: '16:00', stop: '19:00' }), undefined);
  assert.notEqual(validateAllowSchedule({ enabled: true, days: ['Mon'], start: '19:00', stop: '16:00' }), undefined);
  assert.match(formatAllowSchedule({ enabled: true, days: ['Mon', 'Tue'], start: '16:00', stop: '18:00' }), /16:00–18:00/);
  assert.match(formatAllowSchedule({ enabled: false, days: ['Mon'], start: '16:00', stop: '18:00' }), /all day/);
});

test('UCI config parsing and serialization round-trip', () => {
  const globalNext = applyPresetToGlobal(DEFAULT_GLOBAL_CONFIG, 'family');
  globalNext.blockDomains = ['tiktok.com'];
  globalNext.allowDomains = ['scratch.mit.edu'];
  globalNext.enforceScope = 'profiles';

  const gChanges = globalConfigChanges(globalNext, []);
  const gFirst = gChanges[0];
  assert.equal(gFirst?.op, 'add');
  const gSection: Section = {
    '.type': 'contentfilter',
    '.name': 'contentfilter',
    ...gFirst.values,
  };
  const parsedG = parseGlobalConfig([gSection]);
  assert.equal(parsedG.enabled, true);
  assert.equal(parsedG.preset, 'family');
  assert.equal(parsedG.enforceScope, 'profiles');
  assert.deepEqual(parsedG.blockDomains, ['tiktok.com']);
  assert.deepEqual(parsedG.allowDomains, ['scratch.mit.edu']);

  const profNext = applyPresetToProfile(defaultProfileConfig('devctl_ab12'), 'strict');
  profNext.blockDomains = ['roblox.com'];
  const pChanges = profileChanges(profNext, []);
  const pFirst = pChanges[0];
  assert.equal(pFirst?.op, 'add');
  const pSection: Section = {
    '.type': 'cf_profile',
    '.name': 'cf_devctl_ab12',
    ...pFirst.values,
  };
  const parsedP = parseProfiles([pSection]);
  assert.equal(parsedP.get('devctl_ab12')?.enabled, true);
  assert.deepEqual(parsedP.get('devctl_ab12')?.blockDomains, ['roblox.com']);

  const sum = summarizeContentFilter(parsedG, parsedP);
  assert.equal(sum.activeProfiles, 1);
  assert.ok(sum.enforcementCount >= 2);
});

test('describeFilterReason maps AdGuard reasons cleanly', () => {
  assert.equal(describeFilterReason('FilteredBlockedService').label, 'Blocked app');
  assert.equal(describeFilterReason('FilteredParental').tone, 'destructive');
  assert.equal(describeFilterReason('FilteredSafeBrowsing').label, 'Malware / phishing');
  assert.equal(describeFilterReason('NotFilteredAllowList').label, 'Allowed by override');
});

test('deleting a Device control person also removes any linked cf_<id> content filtering profile', () => {
  const cfg = parseFirewall([
    section('zone', 'z_wan', { name: 'wan', network: ['wan'], input: 'REJECT', output: 'ACCEPT', forward: 'REJECT', masq: '1' }),
  ]);
  const milkflint: Section[] = [
    { '.type': 'person', '.name': 'devctl_ab12', name: 'Kids', device: ['aa:bb:cc:dd:ee:ff'] },
    { '.type': 'cf_profile', '.name': 'cf_devctl_ab12', enabled: '1', preset: 'family' },
  ];
  const changes = personChanges('devctl_ab12', undefined, {
    cfg,
    firewall: [],
    milkflint,
    deviceName: () => undefined,
  });
  assert.ok(changes.some((c) => c.op === 'delete' && c.config === 'milkflint' && c.section === 'devctl_ab12'));
  assert.ok(changes.some((c) => c.op === 'delete' && c.config === 'milkflint' && c.section === 'cf_devctl_ab12'));
});

test('the ads shortcut and the list picker change the same setting', () => {
  const family = applyPresetToGlobal(DEFAULT_GLOBAL_CONFIG, 'family');
  const off = setBlocklist(family, 'ads', false);
  assert.equal(off.ads, false);
  assert.ok(!off.lists.includes('ads'));
  assert.ok(off.lists.includes('adult'));
  const on = setBlocklist(setBlocklist(off, 'ads', true), 'ads', true);
  assert.equal(on.ads, true);
  assert.equal(on.lists.filter((id) => id === 'ads').length, 1);
});

test('old ads switches and list entries stay in sync after a save', () => {
  for (const saved of [{ ads: '1' }, { ads: '1', list: ['ads'] }, { ads: '0', list: ['ads'] }]) {
    const cfg = parseGlobalConfig([section('contentfilter', 'contentfilter', saved)]);
    assert.equal(cfg.ads, true);
    assert.deepEqual(cfg.lists, ['ads']);
    const [change] = globalConfigChanges(setBlocklist(cfg, 'ads', false), []);
    assert.equal(change?.op, 'add');
    assert.equal(change.values['ads'], '0');
    assert.equal(change.values['list'], undefined);
  }
  assert.equal(parseGlobalConfig([]).ads, false);
});
