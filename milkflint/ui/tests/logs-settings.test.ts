// The Logs page's settings as uci changes: the memory error checker
// (KFENCE) is written with the rest, and leaves dnsmasq alone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type LogSettings, logSettingsChanges } from '../src/features/logs/api.ts';

const before: LogSettings = {
  persist: false,
  size: '3',
  wifi: true,
  interval: '10',
  channel: true,
  mu: true,
  rrm: true,
  net: true,
  radar: true,
  counters: false,
  snapshot: false,
  dns: false,
  kfence: false,
  dnsmasq: 'cfg01411c',
};

function logs(f: LogSettings): Record<string, string | string[]> | undefined {
  const c = logSettingsChanges(f, before).find((x) => x.op === 'set' && x.config === 'milkflint' && x.section === 'logs');
  return c?.op === 'set' ? c.values : undefined;
}

test('leave the checker alone when unchanged or unavailable', () => {
  assert.equal(logs(before)?.['kfence'], undefined);
  const c = logSettingsChanges({ ...before, kfence: true }, before, false)[0];
  assert.ok(c?.op === 'set' && !('kfence' in c.values));
  const off = logSettingsChanges(before, { ...before, kfence: true })[0];
  assert.ok(off?.op === 'set' && off.values['kfence'] === '0');
});

test('turning the checker on writes it, and only milkflint changes', () => {
  const f = { ...before, kfence: true };
  assert.equal(logs(f)?.['kfence'], '1');
  assert.deepEqual(
    logSettingsChanges(f, before).map((c) => c.config),
    ['milkflint'],
  );
});
