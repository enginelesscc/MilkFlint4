import assert from 'node:assert/strict';
import { test } from 'node:test';
import { uploadError } from '../src/features/upgrade/api.ts';
import { erasedText, imageKind, keepChoice } from '../src/features/upgrade/keep.ts';

const SUFFIX = 'mediatek-filogic-glinet_gl-be14000-squashfs-sysupgrade.bin';
const MILKFLINT = `milkflint4-2.2.2-r12345-abcdef-${SUFFIX}`;
const OPENWRT = `openwrt-25.12.0-${SUFFIX}`;
const GLINET = 'openwrt-be14000-4.7.0-0925-1727266862.bin';

test('recognise Flint 4 sysupgrade names with or without a revision', () => {
  assert.equal(imageKind(MILKFLINT), 'milkflint');
  assert.equal(imageKind(`MilkFlint4-2.0.0-${SUFFIX}`), 'milkflint');
  assert.equal(imageKind(OPENWRT), 'openwrt');
  assert.equal(imageKind(`openwrt-${SUFFIX}`), 'openwrt');
  assert.equal(imageKind(GLINET), 'glinet');
  assert.equal(imageKind('gl-be14000-4.7.0.bin'), 'glinet');
  for (const name of [
    'firmware.bin',
    'my-milkflint-copy.bin',
    'milkflint4-2.0.0-sysupgrade.bin',
    MILKFLINT.replace('be14000', 'mt6000'),
  ]) {
    assert.equal(imageKind(name), 'unknown');
  }
});

test('keep the existing defaults for 2.x images', () => {
  for (const allowBackup of [true, undefined]) {
    const choice = keepChoice({ running: 'MilkFlint4', version: '2.1.0', image: MILKFLINT, allowBackup });
    assert.equal(choice.keep, true);
    assert.equal(choice.allowed, true);
    assert.match(choice.reason, /keeps your settings/);
  }
  for (const version of ['1.14.1', 'SNAPSHOT', '2.', '2.unknown', undefined]) {
    assert.equal(keepChoice({ running: 'MilkFlint4', version, image: MILKFLINT, allowBackup: true }).keep, false);
  }
  const old = keepChoice({ running: 'MilkFlint4', version: '2.2.0', image: `milkflint4-1.14.1-${SUFFIX}`, allowBackup: true });
  assert.equal(old.keep, false);
  assert.equal(old.allowed, true);
});

test('keep settings by default for recognised 3.x images within MilkFlint4 3.x', () => {
  const running = 'MilkFlint4';
  const image = `milkflint4-3.2.2-r12345-abcdef-${SUFFIX}`;
  assert.equal(imageKind(image), 'milkflint');
  for (const version of ['3.0', '3.0.1', '3.0.1-r12345', '3.2.2', '3.2.2-r12345']) {
    assert.equal(keepChoice({ running, version, image, allowBackup: true }).keep, true);
  }
  assert.equal(keepChoice({ running, version: '3.0.1', image: `milkflint4-3.2.2-${SUFFIX}`, allowBackup: undefined }).keep, true);
  for (const version of ['2.3', '2.2.7', '3.', '3.x', '4.0.0', undefined]) {
    const choice = keepChoice({ running, version, image, allowBackup: true });
    assert.equal(choice.keep, false);
    assert.equal(choice.allowed, true);
  }
  assert.equal(keepChoice({ running, version: '3.2.2', image: MILKFLINT, allowBackup: true }).keep, false);
  const blocked = keepChoice({ running, version: '3.2.2', image, allowBackup: false });
  assert.equal(blocked.keep, false);
  assert.equal(blocked.allowed, false);
});

test('stock OpenWrt and GL.iNet images start with factory settings, and say why', () => {
  const openwrt = keepChoice({ running: 'MilkFlint', image: OPENWRT, allowBackup: true });
  assert.equal(openwrt.keep, false);
  assert.equal(openwrt.allowed, true);
  assert.match(openwrt.reason, /OpenWrt/);
  const gl = keepChoice({ running: 'MilkFlint', image: GLINET, allowBackup: true });
  assert.equal(gl.keep, false);
  assert.match(gl.reason, /GL\.iNet/);
});

test('a name that says nothing keeps nothing unless the user turns it on', () => {
  const c = keepChoice({ running: 'MilkFlint', image: 'firmware.bin', allowBackup: true });
  assert.equal(c.keep, false);
  assert.equal(c.allowed, true);
  assert.equal(c.kind, 'unknown');
  assert.match(c.reason, /filename does not identify/);
});

test('an image that can’t keep settings can’t, whatever its name', () => {
  const c = keepChoice({ running: 'MilkFlint4', version: '2.2.1', image: MILKFLINT, allowBackup: false });
  assert.equal(c.keep, false);
  assert.equal(c.allowed, false);
});

test('a router not on MilkFlint, or one not known yet, starts afresh', () => {
  assert.equal(keepChoice({ running: 'OpenWrt', image: MILKFLINT, allowBackup: true }).keep, false);
  assert.match(keepChoice({ running: 'OpenWrt', image: MILKFLINT, allowBackup: true }).reason, /runs OpenWrt/);
  const unknown = keepChoice({ running: undefined, image: MILKFLINT, allowBackup: true });
  assert.equal(unknown.keep, false);
  assert.match(unknown.reason, /Current firmware unknown/);
});

test('reset instructions use the defaults for the identified firmware only', () => {
  assert.match(erasedText('milkflint'), /over Ethernet.*Wi-Fi will be off/);
  assert.match(erasedText('openwrt'), /192\.168\.1\.1/);
  assert.match(erasedText('unknown'), /firmware documentation/);
  assert.doesNotMatch(erasedText('unknown'), /192\.168\.1\.1/);
  assert.doesNotMatch(erasedText('glinet'), /192\.168\.1\.1/);
});

test('only a complete image confirmed by cgi-io can be validated', () => {
  assert.equal(uploadError(200, '{"size":4096}', 4096), undefined);
  assert.match(uploadError(413, '{"size":4096}', 4096) ?? '', /413/);
  assert.match(uploadError(200, '{"failure":[28,"No space"], "size":4096}', 4096) ?? '', /save/);
  for (const body of ['', '<html>', '{}', 'null', '{"size":null}', '{"size":"4096"}', '{"size":3000}']) {
    assert.notEqual(uploadError(200, body, 4096), undefined);
  }
  assert.notEqual(uploadError(200, '{"size":0}', 0), undefined);
});
