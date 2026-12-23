import assert from 'node:assert/strict';
import { test } from 'node:test';
import { displayTime, supportedTimeZone } from '../src/features/time/clock.ts';

test('clock display holds steady when a rounded poll is behind it', () => {
  assert.equal(displayTime(130_000, 129_000), 130_000);
});

test('the clock display follows forward router time corrections immediately', () => {
  assert.equal(displayTime(100_000, 140_000), 140_000);
});

test('router timezone uses valid IANA zones and safely falls back to UTC', () => {
  assert.equal(supportedTimeZone('Europe/Copenhagen'), 'Europe/Copenhagen');
  assert.equal(supportedTimeZone(''), 'UTC');
  assert.equal(supportedTimeZone('CET0CEST,M3.5.0,M10.5.0/3'), 'UTC');
});

test('the clock keeps ticking after a large backward time correction', () => {
  const fixed = displayTime(180_000, 120_000);
  assert.equal(fixed, 120_000);
  assert.equal(displayTime(fixed, 121_000), 121_000);
});
