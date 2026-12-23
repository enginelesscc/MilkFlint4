import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ipv6Data, toChanges, wanIpv6Enabled } from '../src/features/ipv6/model.ts';
import { applied, section } from './uci-fixture.ts';

const wan6 = section('interface', 'wan6', { device: 'wan', proto: 'dhcpv6' });
const dhcp = [section('dhcp', 'lan', { interface: 'lan' })];

test('the PPP link can block IPv6 even when wan6 is enabled', () => {
  const network = [section('interface', 'wan', { proto: 'pppoe', ipv6: '0' }), wan6];
  const data = ipv6Data(network, dhcp);
  assert.equal(data.form.mode, 'off');
  const next = applied({ network, dhcp }, toChanges({ ...data.form, mode: 'native' }, data));
  assert.equal(next['network']?.[0]?.['ipv6'], '1');
  assert.equal(next['network'][1]?.['device'], '@wan');
  assert.equal(next['network'][1]['disabled'], '0');
});

test('automatic PPPoE uses wan_6 until the user configures wan6', () => {
  const wan = section('interface', 'wan', { proto: 'pppoe' });
  assert.equal(wanIpv6Enabled(wan, undefined), true);
  assert.equal(
    wanIpv6Enabled(
      section('interface', 'wan', { proto: 'pppoe', ipv6: 'auto' }),
      section('interface', 'wan6', { disabled: '1' }),
    ),
    true,
  );
  assert.equal(
    wanIpv6Enabled(section('interface', 'wan', { proto: 'pppoe', ipv6: '1' }), section('interface', 'wan6', { disabled: '1' })),
    false,
  );
  assert.equal(wanIpv6Enabled(section('interface', 'wan', { proto: 'dhcp' }), undefined), false);
  const data = ipv6Data([wan], dhcp);
  const next = applied({ network: [wan], dhcp }, toChanges({ ...data.form, mode: 'off' }, data));
  assert.equal(next['network']?.[0]?.['ipv6'], '0');
  assert.equal(next['network'][1]?.['disabled'], '1');
});

test('editing native IPv6 preserves custom router advertisements unless explicitly changed', () => {
  const network = [wan6];
  const dhcp = [section('dhcp', 'lan', { interface: 'lan', ra: 'server', ra_default: '2', ra_mininterval: '45' })];
  const data = ipv6Data(network, dhcp);
  assert.equal(data.form.interval, 'custom');
  assert.equal(data.form.gateway, '2');
  const saved = applied({ network, dhcp }, toChanges({ ...data.form, addressing: 'slaac' }, data))['dhcp']?.[0];
  assert.equal(saved?.['ra_mininterval'], '45');
  assert.equal(saved['ra_maxinterval'], undefined);
  assert.equal(saved['ra_default'], '2');
  const fast = applied({ network, dhcp }, toChanges({ ...data.form, interval: 'fast', gateway: '0' }, data))['dhcp']?.[0];
  assert.equal(fast?.['ra_mininterval'], '20');
  assert.equal(fast['ra_maxinterval'], '60');
  assert.equal(fast['ra_default'], '0');
});

test('pass-through and disabled IPv6 leave server advertisement options alone', () => {
  const data = ipv6Data([wan6], dhcp);
  for (const mode of ['relay', 'off'] as const) {
    const next = applied({ network: [wan6], dhcp }, toChanges({ ...data.form, mode, gateway: '1', interval: 'fast' }, data));
    assert.equal(next['dhcp']?.[0]?.['ra_default'], undefined);
    assert.equal(next['dhcp']?.[0]?.['ra_maxinterval'], undefined);
  }
});
