import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleHistory, sampleTemperatures } from '@/dev/sample-sensors';
import { sensorLabel, sensorRadio } from '@/lib/temperature';
import { CHIP_LIMIT_C, HOT_C, WARM_C, temperatureLevel } from '@/features/dashboard/model';

test('temperatures are warm and hot by how close the chips are to protecting themselves', () => {
  assert.equal(CHIP_LIMIT_C, 120);
  assert.equal(WARM_C, 95);
  assert.equal(HOT_C, 110);
  // a router at work in a room: normal, including the 70s the old card called warm
  for (const c of [41, 48, 70, 85, 94.9]) assert.equal(temperatureLevel(c), 'normal', String(c));
  for (const c of [95, 109.9]) assert.equal(temperatureLevel(c), 'warm', String(c));
  for (const c of [110, 120, 125]) assert.equal(temperatureLevel(c), 'hot', String(c));
});

test('temperature sensors match both the phy and the configured radio index, even for a disabled radio', () => {
  const radios = [
    sensorRadio({ up: true, iwinfo: { phy: 'phy1' }, config: { radio: 1, band: '2g' } }),
    sensorRadio({ up: false, disabled: true, iwinfo: { phy: 'phy0' }, config: { radio: '1', band: '5g' } }),
    sensorRadio({ up: true, iwinfo: { phy: 'phy0' }, config: { radio: 2, band: '6g' } }),
    sensorRadio({ up: true, iwinfo: { phy: 'phy0' }, config: { radio: 0, band: '2g' } }),
  ];
  const label = (name: string): string => sensorLabel({ name, celsius: 50, wiphy: 'phy0' }, undefined, radios);
  assert.equal(label('mt7996_phy0.0'), 'Wi-Fi 2.4 GHz');
  assert.equal(label('mt7996_phy0.1'), 'Wi-Fi 5 GHz');
  assert.equal(label('mt7996_phy0.2'), 'Wi-Fi 6 GHz');
  assert.equal(label('mt7996_phy0.3'), 'Wi-Fi (phy0.3)');
  assert.equal(label('unknown-phy0'), 'Wi-Fi (unknown-phy0)');
});

test('the per-radio interface can supply a missing index, even next to a shared Multi-Link network', () => {
  const radio = sensorRadio({ up: true, config: { band: '6g' }, interfaces: [{ ifname: 'ap-mld0' }, { ifname: 'phy0.2-ap0' }] });
  assert.equal(sensorLabel({ name: 'mt7996_phy0.2', wiphy: 'phy0', celsius: 61 }, undefined, [radio]), 'Wi-Fi 6 GHz');
});

test('older radios still match by phy and missing indexed radios never take another band', () => {
  const radios = [sensorRadio({ up: true, iwinfo: { phy: 'phy1' }, config: { band: '5g' } })];
  const label = (name: string): string => sensorLabel({ name, celsius: 50, wiphy: 'phy1' }, undefined, radios);
  assert.equal(label('mt7915-phy1'), 'Wi-Fi 5 GHz');
  assert.equal(label('mt7996_phy1.2'), 'Wi-Fi (phy1.2)');
});

test('sample temperature histories keep all three bands of one phy separate', () => {
  const sensors = sampleTemperatures(['phy0.2', 'phy0.0', 'phy0.1'], undefined);
  const names = sensors.filter((s) => s.wiphy === 'phy0').map((s) => s.name);
  assert.equal(new Set(names).size, 3);
  const last = sampleHistory(sensors).samples.at(-1);
  assert.ok(last);
  for (const name of names) assert.ok(Number.isFinite(last.c[name]));
});
