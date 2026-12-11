// A wifi-iface's radios: one for a band's own network, several for a
// Multi-Link (MLO) network, as a list or as one string.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Section } from '../src/lib/api/uci.ts';
import { ifaceOnRadio, ifaceRadios, isMloIface } from '../src/lib/wifi-iface.ts';

const iface = (values: Record<string, string | string[]>): Section => ({
  '.type': 'wifi-iface',
  '.name': 'x',
  ...values,
});

test('wifi-iface: the radios of a band network and of an MLO network', () => {
  assert.deepEqual(ifaceRadios(iface({ device: 'radio1' })), ['radio1']);
  assert.deepEqual(ifaceRadios(iface({ device: ['radio1', 'radio2'] })), ['radio1', 'radio2']);
  assert.deepEqual(ifaceRadios(iface({ device: 'radio1 radio2' })), ['radio1', 'radio2']);
  assert.deepEqual(ifaceRadios(iface({})), []);
  assert.deepEqual(ifaceRadios(undefined), []);
});

test('wifi-iface: MLO and which radio it is on', () => {
  assert.equal(isMloIface(iface({ device: ['radio1', 'radio2'], mlo: '1' })), true);
  assert.equal(isMloIface(iface({ device: 'radio1' })), false);
  assert.equal(ifaceOnRadio(iface({ device: ['radio1', 'radio2'], mlo: '1' }), 'radio2'), true);
  assert.equal(ifaceOnRadio(iface({ device: 'radio1' }), 'radio2'), false);
});
