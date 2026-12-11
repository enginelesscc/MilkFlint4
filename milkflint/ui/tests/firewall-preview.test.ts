import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFirewall } from '../src/features/firewall/model.ts';
import { buildForwardPreview, buildRulePreview, type RulePreviewInput } from '../src/features/firewall/preview.ts';
import { section } from './uci-fixture.ts';

const cfg = parseFirewall([
  section('defaults', 'defaults', { input: 'REJECT', output: 'ACCEPT', forward: 'DROP' }),
  section('zone', 'lan', { name: 'lan', network: ['lan'], input: 'ACCEPT', output: 'ACCEPT', forward: 'ACCEPT' }),
  section('zone', 'wan', { name: 'wan', network: ['wan', 'wan6'], input: 'DROP', output: 'ACCEPT', forward: 'DROP', masq: '1' }),
]);

const baseRule: RulePreviewInput = {
  name: 'Test',
  src: 'wan',
  dest: '@router',
  proto: [],
  family: 'any',
  target: 'ACCEPT',
  enabled: true,
  limit: '',
  scheduled: false,
  destPort: [],
  destPortExclude: [],
  srcPort: [],
  srcPortExclude: [],
  srcIp: [],
  srcIpExclude: [],
  destIp: [],
  destIpExclude: [],
  srcMac: [],
  icmpType: [],
};

test('buildRulePreview highlights internet exposure when every port is open', () => {
  const p = buildRulePreview(baseRule, cfg);
  assert.equal(p.exposure, 'high');
  assert.match(p.sentence, /Allows TCP and UDP traffic/);
  assert.ok(p.warnings.some((w) => w.title.includes('Exposes every port')));
});

test('buildRulePreview flags sensitive management ports from internet', () => {
  const p = buildRulePreview({ ...baseRule, proto: ['tcp'], destPort: ['22', '443'] }, cfg);
  assert.equal(p.exposure, 'high');
  assert.ok(p.warnings.some((w) => w.title.includes('SSH (22)') && w.title.includes('HTTPS (443)')));
});

test('buildRulePreview marks scoped WireGuard port as scoped exposure without unsafe warnings', () => {
  const p = buildRulePreview({ ...baseRule, proto: ['udp'], destPort: ['51820'] }, cfg);
  assert.equal(p.exposure, 'scoped');
  assert.equal(p.warnings.length, 0);
});

test('buildRulePreview explains block rules and disabled rules clearly', () => {
  const dropped = buildRulePreview({ ...baseRule, src: 'lan', dest: 'wan', target: 'DROP', proto: ['all'] }, cfg);
  assert.equal(dropped.exposure, 'none');
  assert.equal(dropped.actionTone, 'block');
  assert.match(dropped.sentence, /Silently drops all protocols/);

  const off = buildRulePreview({ ...baseRule, enabled: false, destPort: ['51820'] }, cfg);
  assert.equal(off.exposure, 'none');
  assert.match(off.sentence, /Rule is off/);
});

test('buildForwardPreview warns on DMZ and sensitive router forwards', () => {
  const dmz = buildForwardPreview(
    {
      name: 'DMZ',
      src: 'wan',
      proto: 'tcp udp',
      extPort: '',
      intPort: '',
      ip: '192.168.1.50',
      srcIp: '',
      dmz: true,
      reflection: true,
    },
    cfg,
  );
  assert.equal(dmz.exposure, 'high');
  assert.ok(dmz.warnings.some((w) => w.title.includes('DMZ')));

  const ssh = buildForwardPreview(
    {
      name: 'RouterSSH',
      src: 'wan',
      proto: 'tcp',
      extPort: '22',
      intPort: '22',
      ip: '@router',
      srcIp: '',
      dmz: false,
      reflection: false,
    },
    cfg,
  );
  assert.equal(ssh.exposure, 'high');
  assert.ok(ssh.warnings.some((w) => w.title.includes('SSH (22)')));
});
