import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  deleteMwan3SectionChanges,
  interfaceDraftFrom,
  memberDraftFrom,
  mwan3InterfaceToChanges,
  mwan3MemberToChanges,
  mwan3PolicyToChanges,
  mwan3RuleToChanges,
  parseMwan3Config,
  policyDraftFrom,
  ruleDraftFrom,
  validateMwan3Interface,
  validateMwan3Member,
  validateMwan3Policy,
  validateMwan3Rule,
} from '../src/features/mwan3/model.ts';
import { section } from './uci-fixture.ts';

test('parseMwan3Config separates interfaces, members, policies, and rules', () => {
  const sections = [
    section('globals', 'globals', { mmx_mask: '0x3F00' }),
    section('interface', 'wan', { enabled: '1', family: 'ipv4', track_ip: ['1.1.1.1', '1.0.0.1'], reliability: '1' }),
    section('member', 'wan_m1_w3', { interface: 'wan', metric: '1', weight: '3' }),
    section('policy', 'wan_only', { use_member: ['wan_m1_w3'], last_resort: 'unreachable' }),
    section('rule', 'https', { proto: 'tcp', dest_port: '443', sticky: '1', timeout: '600', use_policy: 'wan_only' }),
  ];
  const parsed = parseMwan3Config(sections);
  assert.equal(parsed.interfaces.length, 1);
  assert.ok(parsed.interfaces[0] !== undefined);
  assert.ok(parsed.members[0] !== undefined);
  assert.ok(parsed.policies[0] !== undefined);
  assert.ok(parsed.rules[0] !== undefined);
  assert.equal(parsed.interfaces[0].name, 'wan');
  assert.deepEqual(parsed.interfaces[0].trackIps, ['1.1.1.1', '1.0.0.1']);
  assert.equal(parsed.members[0].metric, '1');
  assert.deepEqual(parsed.policies[0].useMembers, ['wan_m1_w3']);
  assert.equal(parsed.rules[0].sticky, true);
});

test('mwan3 interface, member, policy, and rule validators and UCI builders', () => {
  const ifDraft = interfaceDraftFrom();
  ifDraft.name = 'wanb';
  ifDraft.trackIpsText = '9.9.9.9, 8.8.8.8';
  ifDraft.reliability = '3';
  assert.ok(validateMwan3Interface(ifDraft, new Set()).reliability !== undefined);
  ifDraft.reliability = '1';
  assert.deepEqual(validateMwan3Interface(ifDraft, new Set()), {});
  assert.equal(mwan3InterfaceToChanges(ifDraft, false)[0]?.op, 'add');

  const memDraft = memberDraftFrom();
  memDraft.name = 'wanb_m2_w2';
  memDraft.iface = 'wanb';
  memDraft.metric = '2';
  memDraft.weight = '2';
  assert.deepEqual(validateMwan3Member(memDraft, new Set()), {});
  assert.equal(mwan3MemberToChanges(memDraft, true)[0]?.op, 'set');

  const polDraft = policyDraftFrom();
  polDraft.name = 'failover';
  assert.ok(validateMwan3Policy(polDraft, new Set()).useMembers !== undefined);
  polDraft.useMembers = ['wan_m1_w3', 'wanb_m2_w2'];
  assert.deepEqual(validateMwan3Policy(polDraft, new Set()), {});
  assert.equal(mwan3PolicyToChanges(polDraft, false)[0]?.op, 'add');

  const ruleDraft = ruleDraftFrom();
  ruleDraft.name = 'https';
  ruleDraft.destPort = 'bad-port';
  assert.ok(validateMwan3Rule(ruleDraft, new Set()).destPort !== undefined);
  ruleDraft.destPort = '443,8443';
  ruleDraft.sticky = true;
  ruleDraft.timeout = '600';
  assert.deepEqual(validateMwan3Rule(ruleDraft, new Set()), {});
  assert.equal(mwan3RuleToChanges(ruleDraft, true)[0]?.op, 'set');
  assert.deepEqual(deleteMwan3SectionChanges('https'), [{ op: 'delete', config: 'mwan3', section: 'https' }]);
});
