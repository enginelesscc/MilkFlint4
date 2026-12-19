import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  deviceDraftFromRow,
  deviceToChanges,
  interfaceDraftFromRow,
  interfaceToChanges,
  mergeDevices,
  mergeInterfaces,
  newDeviceDraft,
  newInterfaceDraft,
  validateDevice,
  validateInterface,
} from '../src/features/network-devices/model.ts';
import { section } from './uci-fixture.ts';

test('mergeDevices combines UCI devices with live devices and omits lo', () => {
  const sections = [section('device', 'br_lan_dev', { type: 'bridge', name: 'br-lan', ports: ['lan2', 'lan3'] })];
  const live = {
    lo: { up: true, macaddr: '00:00:00:00:00:00' },
    'br-lan': { up: true, macaddr: '94:83:c4:11:22:33', mtu: 1500, statistics: { rx_bytes: 100, tx_bytes: 200 } },
    wan: { up: true, macaddr: '94:83:c4:11:22:34', mtu: 1500, speed: '2500F', statistics: { rx_bytes: 50, tx_bytes: 60 } },
  };
  const rows = mergeDevices(sections, live);
  assert.deepEqual(
    rows.map((r) => r.name),
    ['br-lan', 'wan'],
  );
  const wan = rows.find((r) => r.name === 'wan');
  assert.ok(wan !== undefined);
  assert.equal(wan.uciSection, undefined);
  assert.equal(wan.liveMac, '94:83:c4:11:22:34');

  const draft = deviceDraftFromRow(wan);
  draft.macaddr = '02-11-22-33-44-55';
  draft.mtu = '1492';
  assert.deepEqual(validateDevice(draft, new Set(['br-lan', 'wan'])), {});
  assert.deepEqual(deviceToChanges(draft, undefined), [
    {
      op: 'add',
      config: 'network',
      type: 'device',
      values: { name: 'wan', macaddr: '02:11:22:33:44:55', mtu: '1492' },
    },
  ]);
});

test('validateDevice rejects invalid MAC, multicast MAC, or out-of-range MTU', () => {
  const d = newDeviceDraft();
  d.name = 'wan.100';
  d.macaddr = '01:00:5e:00:00:01';
  d.mtu = '100';
  const err = validateDevice(d, new Set());
  assert.ok(err.macaddr !== undefined);
  assert.ok(err.mtu !== undefined);
});

test('mergeInterfaces & interfaceToChanges validate and update interface properties cleanly', () => {
  const sections = [
    section('interface', 'loopback', { device: 'lo', proto: 'static', ipaddr: '127.0.0.1' }),
    section('interface', 'iot', { proto: 'static', device: 'br-lan.10', ipaddr: '10.10.0.1', netmask: '255.255.255.0' }),
  ];
  const rows = mergeInterfaces(sections, []);
  const iot = rows.find((r) => r.name === 'iot');
  assert.ok(iot !== undefined);
  assert.equal(iot.protected, false);
  const draft = interfaceDraftFromRow(iot);
  draft.mtu = '1450';
  const ch = interfaceToChanges(draft, sections[1]);
  const setChange = ch.find((c) => c.op === 'set');
  assert.ok(setChange !== undefined);
  assert.equal(setChange.section, 'iot');

  const fresh = newInterfaceDraft();
  fresh.name = 'invalid name!';
  assert.ok(validateInterface(fresh, new Set()).name !== undefined);
});

test('GRE and GREv6 tunnels validate endpoints/keys and serialize UCI options cleanly', () => {
  const gre = newInterfaceDraft();
  gre.name = 'gre0';
  gre.proto = 'gre';
  gre.peeraddr = '203.0.113.10';
  gre.ipaddr = '198.51.100.2';
  gre.tunlink = 'wan';
  gre.ikey = '0x64';
  gre.okey = '100';
  gre.ttl = '64';
  gre.df = false;
  assert.deepEqual(validateInterface(gre, new Set()), {});
  const ch = interfaceToChanges(gre, undefined);
  assert.deepEqual(ch, [
    {
      op: 'add',
      config: 'network',
      type: 'interface',
      name: 'gre0',
      values: {
        proto: 'gre',
        auto: '1',
        defaultroute: '1',
        peerdns: '1',
        peeraddr: '203.0.113.10',
        ipaddr: '198.51.100.2',
        df: '0',
        tunlink: 'wan',
        ikey: '0x64',
        okey: '100',
        ttl: '64',
      },
    },
  ]);

  const badGre6 = newInterfaceDraft();
  badGre6.name = 'gre6_0';
  badGre6.proto = 'grev6tap';
  badGre6.peeraddr = '192.0.2.1';
  badGre6.ttl = '300';
  badGre6.ikey = 'not-a-key';
  const err = validateInterface(badGre6, new Set());
  assert.ok(err.peeraddr !== undefined);
  assert.ok(err.ttl !== undefined);
  assert.ok(err.ikey !== undefined);
});

test('editing a device does not turn live values into permanent overrides', () => {
  const live = { wan: { mtu: 1500, mtu6: 1500, ipv6: true, promisc: true, txqueuelen: 1000 } };
  const existing = section('device', 'wan_dev', { name: 'wan' });
  const [row] = mergeDevices([existing], live);
  assert.ok(row);
  assert.equal(row.mtu, '1500');
  const draft = deviceDraftFromRow(row);
  assert.equal(draft.mtu, '');
  assert.equal(draft.mtu6, '');
  assert.equal(draft.ipv6, 'default');
  assert.equal(draft.promisc, false);
  assert.equal(draft.txqueuelen, '');

  const saved = section('device', 'wan_dev', {
    name: 'wan',
    mtu: '1492',
    mtu6: '1400',
    ipv6: '0',
    promisc: '1',
    txqueuelen: '50',
  });
  const [configured] = mergeDevices([saved], live);
  assert.ok(configured);
  const edit = deviceDraftFromRow(configured);
  assert.equal(edit.mtu, '1492');
  assert.equal(edit.mtu6, '1400');
  assert.equal(edit.ipv6, '0');
  assert.equal(edit.promisc, true);
  assert.equal(edit.txqueuelen, '50');
});
