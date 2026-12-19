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
