import assert from 'node:assert/strict';
import { test } from 'node:test';
import { section } from './uci-fixture.ts';
import {
  firstBootScript,
  portalDetectFor,
  readForm,
  toChanges,
  type MeshForm,
  validateForm,
} from '../src/features/mesh/model.ts';

const base: MeshForm = {
  enabled: true,
  autoConfig: false,
  role: 'peer',
  autoMeshId: 'MilkFlint',
  autoMeshKey: '',
  band: '2g',
  gateSsid: 'MilkFlint',
  gateEncryption: '1',
  gateKey: 'secretkey',
  ssidSuffix: true,
};

test('ordinary peer and main-auto both use portal_detect=1', () => {
  assert.equal(portalDetectFor('peer'), '1');
  assert.equal(portalDetectFor('main-auto'), '1');
  assert.equal(portalDetectFor('main-fixed'), '0');
});

test('mesh daemon defaults off and requires a configured mesh or auto-config', () => {
  assert.equal(readForm([]).enabled, false);
  const invalid = validateForm(base);
  assert.notEqual(invalid, undefined);
  assert.match(invalid ?? '', /mesh mode or turn on Auto-config/);
  assert.equal(validateForm(base, true), undefined);
  assert.equal(validateForm({ ...base, autoConfig: true }), undefined);
});

test('encrypted gate requires a key', () => {
  assert.equal(validateForm({ ...base, gateKey: '' }, true), 'Gate key is required for this encryption mode.');
  assert.equal(validateForm({ ...base, gateKey: 'short' }, true), 'Gate key must be at least 8 characters.');
  assert.equal(validateForm(base, true), undefined);
  assert.equal(validateForm({ ...base, gateEncryption: '4', gateKey: '' }, true), undefined);
});

test('first-boot script stays in confidence-test mode', () => {
  const script = firstBootScript(base);
  assert.ok(script.includes('/etc/init.d/mesh11sd disable'));
  assert.ok(script.includes('/etc/init.d/mesh11sd stop'));
  assert.ok(script.includes('/etc/init.d/mesh11sd enable && /etc/init.d/mesh11sd start'));
  assert.match(script, /^uci set mesh11sd\.setup\.enabled='0'$/m);
  assert.match(script, /^uci set mesh11sd\.setup\.auto_config='0'$/m);
  assert.match(script, /daemon stays stopped until this node has a mesh interface or auto-config is enabled/);
  assert.match(script, /uci set mesh11sd\.setup\.auto_config='1'.*uci set mesh11sd\.setup\.enabled='1'/);
  assert.match(script, /^uci set mesh11sd\.setup\.portal_detect='1'$/m);
  assert.doesNotMatch(script, /portal_detect='5'/);
  assert.match(script, /^uci set milkflint\.mesh\.role='peer'$/m);
});

test('switching off preserves manual mesh and gate settings', () => {
  const mesh = [section('mesh11sd', 'setup', { enabled: '1', portal_detect: '5', mesh_gate_enable: '0' })];
  assert.deepEqual(toChanges({ ...readForm(mesh), enabled: false }, mesh), [
    { op: 'set', config: 'mesh11sd', section: 'setup', values: { enabled: '0' } },
  ]);
});
