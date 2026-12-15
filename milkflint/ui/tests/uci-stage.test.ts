// Saving: what a page's save sends rpcd, against a fake /ubus. rpcd applies
// every change a session has staged, and a rollback stages again what it
// undid, so a save starts by dropping all of them.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { z } from 'zod';
import { syncServices } from '../src/lib/api/services.ts';
import { stage } from '../src/lib/api/uci.ts';

const request = z.object({
  id: z.number(),
  params: z.tuple([z.string(), z.string(), z.string(), z.record(z.string(), z.unknown())]),
});
const realFetch = globalThis.fetch;

// rpcd as far as stage() sees it: `staged` is what this session has staged
function fakeRpcd(staged: Record<string, unknown[]>, serviceOk = true): string[] {
  const calls: string[] = [];
  globalThis.fetch = (_input, init) => {
    const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : 'null');
    const replies = (Array.isArray(body) ? body : [body]).map((item) => {
      const { id, params } = request.parse(item);
      const [, object, method, args] = params;
      calls.push(`${object}.${method} ${JSON.stringify(args)}`);
      const result =
        object === 'uci' && method === 'changes' ? [0, { changes: staged }] : method === 'sync' ? [0, { ok: serviceOk }] : [0];
      return { jsonrpc: '2.0', id, result };
    });
    return Promise.resolve(Response.json(replies));
  };
  return calls;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

test('a save drops what this session has staged for other configs too (a rolled-back change)', async () => {
  const calls = fakeRpcd({ firewall: [['set', 'r', 'log_prefix', 'x'.repeat(40)]] });
  await stage([{ op: 'set', config: 'network', section: 'lan', values: { ipaddr: '192.168.2.1' } }]);
  assert.deepEqual(calls.filter((c) => c.startsWith('uci.revert')).sort(), [
    'uci.revert {"config":"firewall"}',
    'uci.revert {"config":"network"}',
  ]);
  assert.equal(calls.at(-1), 'uci.set {"config":"network","section":"lan","values":{"ipaddr":"192.168.2.1"}}');
});

test('with nothing staged, it reverts only the configs it changes', async () => {
  const calls = fakeRpcd({});
  await stage([
    { op: 'set', config: 'dhcp', section: 'lan', values: { start: '100' } },
    { op: 'delete', config: 'firewall', section: 'old' },
  ]);
  assert.deepEqual(calls.filter((c) => c.startsWith('uci.revert')).sort(), [
    'uci.revert {"config":"dhcp"}',
    'uci.revert {"config":"firewall"}',
  ]);
  assert.deepEqual(calls.slice(-2), [
    'uci.set {"config":"dhcp","section":"lan","values":{"start":"100"}}',
    'uci.delete {"config":"firewall","section":"old"}',
  ]);
});

test('the reverts come before the first change', async () => {
  const calls = fakeRpcd({ wireless: [] });
  await stage([{ op: 'set', config: 'system', section: 'ntp', values: { enabled: '1' } }]);
  const firstChange = calls.findIndex((c) => !c.startsWith('uci.revert') && !c.startsWith('uci.changes'));
  const lastRevert = calls.findLastIndex((c) => c.startsWith('uci.revert'));
  assert.ok(lastRevert < firstChange, calls.join('\n'));
});

test('apply each changed service once, including guest and VPN queue changes', async () => {
  const calls = fakeRpcd({});
  assert.equal(
    await syncServices([
      { op: 'set', config: 'network', section: 'wan', values: {} },
      { op: 'delete', config: 'sqm', section: 'guest' },
      { op: 'set', config: 'sqm', section: 'wg_out', values: { enabled: '1' } },
      { op: 'set', config: 'upnpd', section: 'config', values: { enabled: '0' } },
    ]),
    undefined,
  );
  assert.deepEqual(calls, ['milkflint.sqm.sync {}', 'milkflint.upnp.sync {}']);
});

test('a service failure is visible after the configuration was saved', async () => {
  fakeRpcd({}, false);
  assert.equal(await syncServices([{ op: 'delete', config: 'sqm', section: 'wan' }]), 'Smart Queue');
});
