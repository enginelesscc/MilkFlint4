// Stations usteer sees on another mesh node, joined onto that node's AP.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { meshLinks, nodeLabel, signedDbm } from '@/features/clients/mesh';

const remote = {
  '10.232.85.2#hostapd.phy1-ap0': { ssid: 'MilkFlint', freq: 5180, noise: -95 },
  '10.232.85.2#hostapd.phy0-ap0': { ssid: 'MilkFlint', freq: 2412, noise: 0 },
};

test('a negative dBm that ubus sent as a uint32', () => {
  assert.equal(signedDbm(-54), -54);
  assert.equal(signedDbm(2 ** 32 - 54), -54);
  assert.equal(signedDbm(0), undefined);
  assert.equal(signedDbm(undefined), undefined);
});

test('remote usteer stations become Wi-Fi links; this router’s stations stay out', () => {
  const links = meshLinks(
    {
      'AA:00:00:00:00:01': {
        '192.168.1.1#hostapd.phy1-ap0': { connected: true, signal: -40 },
        '10.232.85.2#hostapd.phy1-ap0': { connected: false, signal: -70 },
      },
      'aa:00:00:00:00:02': {
        '10.232.85.2#hostapd.phy1-ap0': { connected: true, signal: 2 ** 32 - 62 },
        '10.232.85.2#hostapd.phy0-ap0': { connected: 1, signal: -80 },
      },
      'not-a-mac': { '10.232.85.2#hostapd.phy1-ap0': { connected: true, signal: -50 } },
    },
    remote,
  );
  assert.deepEqual(links, [
    {
      mac: 'aa:00:00:00:00:02',
      ssid: 'MilkFlint',
      band: '5 GHz',
      signal: -62,
      noise: -95,
      node: '10.232.85.2',
    },
  ]);
});

test('a mesh node is the address usteer put before the interface', () => {
  assert.equal(nodeLabel('10.232.85.2#hostapd.phy1-ap0'), '10.232.85.2');
  assert.equal(nodeLabel('living-room'), 'living-room');
  assert.equal(nodeLabel('#hostapd.phy0-ap0'), '#hostapd.phy0-ap0');
});
