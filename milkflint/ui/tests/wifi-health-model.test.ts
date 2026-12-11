import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyClientLink, explainWifiEvent, summarizeWifiHealth } from '@/features/wifi-health/model';

test('classifyClientLink separates strong, good, weak, and poor links', () => {
  const strong = classifyClientLink(-52, -92, 1200_000, 1200_000);
  assert.equal(strong.grade, 'strong');
  assert.equal(strong.snr, 40);

  const good = classifyClientLink(-66, -90, 400_000, 300_000);
  assert.equal(good.grade, 'good');

  const weak = classifyClientLink(-75, -90, 48_000, 36_000);
  assert.equal(weak.grade, 'weak');

  const poor = classifyClientLink(-84, -90, 12_000, 6_000);
  assert.equal(poor.grade, 'poor');
});

test('explainWifiEvent translates roaming, steering, disconnect, and radar lines', () => {
  const roam = explainWifiEvent('hostapd: phy1-ap0: STA aa:bb:cc:dd:ee:ff FT-AUTH complete');
  assert.equal(roam.kind, 'roaming');
  assert.equal(roam.mac, 'aa:bb:cc:dd:ee:ff');

  const steer = explainWifiEvent('usteer: BSS-TM request sent to 11:22:33:44:55:66');
  assert.equal(steer.kind, 'steering');

  const disc = explainWifiEvent('hostapd: phy1-ap0: AP-STA-DISCONNECTED aa:bb:cc:dd:ee:ff reason=4');
  assert.equal(disc.kind, 'disconnect');
  assert.match(disc.title, /idle timeout/);

  const radar = explainWifiEvent('hostapd: phy1-ap0: DFS-RADAR-DETECTED freq=5260');
  assert.equal(radar.kind, 'radar');
});

test('summarizeWifiHealth flags weak clients, failed radios, and missing 11k/v under usteer', () => {
  const summary = summarizeWifiHealth({
    radios: [{ radio: 'radio1', band: '5g', up: false, retryFailed: true }],
    assessments: [classifyClientLink(-83, -90, 12_000, 6_000)],
    ifaces: [
      { name: 'default_radio1', ssid: 'Milk', disabled: false, ieee80211r: true, ieee80211k: false, bss_transition: true },
    ],
    usteerRunning: true,
    wpadFull: true,
    events: [explainWifiEvent('hostapd: phy1-ap0: AP-STA-DISCONNECTED aa:bb:cc:dd:ee:ff')],
  });
  assert.equal(summary.status, 'degraded');
  assert.equal(summary.weakCount, 1);
  assert.equal(summary.disconnectCount, 1);
  assert.ok(summary.findings.some((f) => f.title.includes('failed to start')));
  assert.ok(summary.findings.some((f) => f.title.includes('802.11k and 802.11v')));
});
