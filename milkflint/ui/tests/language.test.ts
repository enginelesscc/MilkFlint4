import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import german from '../src/lib/de.json' with { type: 'json' };
import { resolveLanguage, setMessageLanguage, tr } from '../src/lib/i18n.ts';
import { formatNumber } from '../src/lib/format.ts';
import { formOf, toChanges } from '../src/features/ssh/model.ts';
import { wifiGlance } from '../src/features/dashboard/glance.ts';
import { howLong } from '../src/features/wifi-scan/model.ts';
import type { Section } from '../src/lib/api/uci.ts';

afterEach(() => {
  setMessageLanguage('en');
});

test('first supported browser language wins, including regional variants', () => {
  assert.equal(resolveLanguage(['fr-FR', 'de-AT', 'en-US']), 'de');
  assert.equal(resolveLanguage(['es', 'en-CA', 'de']), 'en');
  assert.equal(resolveLanguage(['DE-ch']), 'de');
  assert.equal(resolveLanguage(['fr', 'it']), 'en');
  assert.equal(resolveLanguage([]), 'en');
  assert.equal(resolveLanguage(['de'], 'en'), 'en');
  assert.equal(resolveLanguage(['en'], 'de'), 'de');
  assert.equal(resolveLanguage(['de'], 'invalid'), 'de');
});

test('German messages retain all substitutions, including inline links', () => {
  const slots = (text: string): string[] => (text.match(/\{\d+\}/g) ?? []).sort();
  for (const [source, translation] of Object.entries(german)) {
    assert.ok(translation.trim().length > 0, source);
    assert.deepEqual(slots(translation), slots(source), source);
  }
  setMessageLanguage('de');
  assert.equal(tr('{0} and {1}', 'Home', 'Wi-Fi {0}'), 'Home und Wi-Fi {0}');
});

test('changing languages updates numbers, counts and dashboard labels', () => {
  assert.equal(formatNumber(1.5, 1), '1.5');
  setMessageLanguage('de');
  assert.equal(formatNumber(1.5, 1), '1,5');
  assert.equal(howLong(3600), '1 Stunde');
  assert.equal(howLong(7200), '2 Stunden');
  assert.equal(wifiGlance({ radios: [] }).title, 'WLAN');
  assert.equal(wifiGlance({ radios: [] }).value, 'Aus');
  setMessageLanguage('en');
  assert.equal(formatNumber(1.5, 1), '1.5');
  assert.equal(wifiGlance({ radios: [] }).value, 'Off');
});

test('router options remain the same in both languages', () => {
  const section: Section = {
    '.name': 'cfg1',
    '.type': 'dropbear',
    PasswordAuth: '0',
    RootPasswordAuth: '0',
    GatewayPorts: '1',
    Interface: 'lan',
  };
  const form = formOf(section);
  const updated = { ...form, iface: '', gatewayPorts: false };
  const changes = toChanges(updated, section);
  setMessageLanguage('de');
  assert.deepEqual(formOf(section), form);
  assert.deepEqual(toChanges(updated, section), changes);
});
