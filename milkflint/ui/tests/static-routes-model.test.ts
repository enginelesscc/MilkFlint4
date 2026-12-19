import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  deleteRouteChanges,
  newRouteDraft,
  parseRoutes,
  routeToChanges,
  toggleRouteChanges,
  validateRoute,
} from '../src/features/static-routes/model.ts';
import { section } from './uci-fixture.ts';

test('parseRoutes extracts route and route6 sections with available interfaces', () => {
  const sections = [
    section('interface', 'lan', { proto: 'static' }),
    section('interface', 'wan', { proto: 'dhcp' }),
    section('route', 'r1', { interface: 'lan', target: '10.20.0.0/16', gateway: '192.168.1.254', metric: '10' }),
    section('route6', 'r2', { interface: 'lan', target: 'fd00:20::/64', gateway: 'fd00:1::2' }),
  ];
  const parsed = parseRoutes(sections);
  assert.deepEqual(parsed.interfaces, ['lan', 'wan']);
  assert.equal(parsed.routes.length, 2);
  assert.equal(parsed.routes[0]?.family, 'ipv4');
  assert.equal(parsed.routes[1]?.family, 'ipv6');
});

test('validateRoute and routeToChanges support adding, editing, toggling, and deleting routes', () => {
  const bad = newRouteDraft('ipv4', 'lan');
  bad.target = 'not-an-ip';
  assert.ok(validateRoute(bad).target !== undefined);

  const ok = newRouteDraft('ipv4', 'lan');
  ok.target = '10.20.0.0/16';
  ok.gateway = '192.168.1.254';
  ok.metric = '20';
  assert.deepEqual(validateRoute(ok), {});
  assert.deepEqual(routeToChanges(ok), [
    {
      op: 'add',
      config: 'network',
      type: 'route',
      values: {
        interface: 'lan',
        target: '10.20.0.0/16',
        gateway: '192.168.1.254',
        metric: '20',
        disabled: '0',
      },
    },
  ]);

  assert.deepEqual(
    toggleRouteChanges(
      {
        family: 'ipv4',
        section: 'r1',
        interface: 'lan',
        target: '10.20.0.0/16',
        netmask: '',
        gateway: '192.168.1.254',
        metric: '',
        mtu: '',
        table: '',
        type: 'unicast',
        source: '',
        onlink: false,
        disabled: false,
      },
      false,
    ),
    [{ op: 'set', config: 'network', section: 'r1', values: { disabled: '1' } }],
  );

  assert.deepEqual(deleteRouteChanges('r1'), [{ op: 'delete', config: 'network', section: 'r1' }]);
});

test('a route accepts one prefix length or a separate netmask', () => {
  const route = { ...newRouteDraft('ipv4', 'lan'), target: '10.20.0.0/16', netmask: '255.255.0.0' };
  assert.notEqual(validateRoute(route).netmask, undefined);
  assert.deepEqual(validateRoute({ ...route, target: '10.20.0.0' }), {});
  assert.deepEqual(validateRoute({ ...route, netmask: '' }), {});
  assert.notEqual(validateRoute({ ...route, target: '10.20.0.0/16/8', netmask: '' }).target, undefined);
});
