import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectionIssue } from '../src/features/burrow-vpn/connect.ts';

const first = { instance: 'work', state: 'not_configured', enabled: false, configured: false };

test('a new tunnel can connect before Burrow registers its first key', () => {
  assert.equal(connectionIssue({ ...first, runnable: true, action_required: null }), undefined);
  assert.equal(connectionIssue(first), undefined);
  assert.equal(connectionIssue({ ...first, state: 'disconnected', configured: true, action_required: '' }), undefined);
});

test('the account and provider must be ready even if the tunnel already has a key', () => {
  for (const action of [
    'login',
    'second_factor',
    'set_account',
    'account_unavailable',
    'account_change',
    'renew_key',
    'custom',
  ]) {
    const message = connectionIssue({ ...first, configured: true, runnable: true, action_required: action });
    assert.ok(message !== undefined && message !== '', action);
    assert.ok(!message.includes('_'));
  }
  assert.notEqual(connectionIssue({ ...first, runnable: false }), undefined);
});
