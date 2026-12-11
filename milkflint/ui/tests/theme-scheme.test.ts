import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveSchemeChoice, SCHEME_MIGRATION_KEY } from '@/lib/theme-scheme';

test('scheme: explicit light/dark/system are kept', () => {
  for (const s of ['light', 'dark', 'system'] as const) {
    const r = resolveSchemeChoice(s, [], false);
    assert.equal(r.scheme, s);
    assert.equal(r.persist, null);
    assert.equal(r.markMigrated, true);
  }
});

test('scheme: brand-new browser (no milkflint keys) defaults to dark and persists it', () => {
  const r = resolveSchemeChoice(null, [], false);
  assert.equal(r.scheme, 'dark');
  assert.equal(r.persist, 'dark');
  assert.equal(r.markMigrated, true);
});

test('scheme: pre-1.7 Follow system (null + other milkflint keys) stays system', () => {
  const r = resolveSchemeChoice(null, ['milkflint.theme-id', 'milkflint.theme-css'], false);
  assert.equal(r.scheme, 'system');
  assert.equal(r.persist, 'system');
  assert.equal(r.markMigrated, true);
});

test('scheme: after migration, missing key means dark', () => {
  const r = resolveSchemeChoice(null, [SCHEME_MIGRATION_KEY], true);
  assert.equal(r.scheme, 'dark');
  assert.equal(r.persist, 'dark');
  assert.equal(r.markMigrated, false);
});
