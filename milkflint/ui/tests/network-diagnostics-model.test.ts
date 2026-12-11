import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  neighborStateTone,
  parsePingOutput,
  parseRouteGetOutput,
  parseTracerouteOutput,
  validateTarget,
} from '@/features/network-diagnostics/model';

test('validateTarget accepts hostnames, IPv4, IPv6 and rejects unsafe input', () => {
  assert.equal(validateTarget('1.1.1.1'), undefined);
  assert.equal(validateTarget('2606:4700:4700::1111'), undefined);
  assert.equal(validateTarget('openwrt.org'), undefined);
  assert.equal(validateTarget('my-router.lan.'), undefined);

  assert.ok(validateTarget('') !== undefined);
  assert.ok(validateTarget('-c 1 1.1.1.1') !== undefined);
  assert.ok(validateTarget('1.1.1.1; rm -rf /') !== undefined);
  assert.ok(validateTarget('1.1.1.1 && id') !== undefined);
  assert.ok(validateTarget('999.1.1.1') !== undefined);
  assert.ok(validateTarget('bad..host') !== undefined);
  assert.ok(validateTarget('2606:4700:4700::1111', 'ipv4') !== undefined);
  assert.ok(validateTarget('1.1.1.1', 'ipv6') !== undefined);
});

test('parsePingOutput extracts packet loss and latency stats', () => {
  const sample = [
    'PING 1.1.1.1 (1.1.1.1): 56 data bytes',
    '64 bytes from 1.1.1.1: seq=0 ttl=57 time=4.120 ms',
    '64 bytes from 1.1.1.1: seq=1 ttl=57 time=4.450 ms',
    '--- 1.1.1.1 ping statistics ---',
    '4 packets transmitted, 3 packets received, 25% packet loss',
    'round-trip min/avg/max = 4.120/4.285/4.450 ms',
  ].join('\n');
  assert.deepEqual(parsePingOutput(sample), {
    sent: 4,
    received: 3,
    lossPercent: 25,
    minMs: 4.12,
    avgMs: 4.285,
    maxMs: 4.45,
  });
});

test('parseTracerouteOutput parses responsive and timed-out hops', () => {
  const sample = [
    'traceroute to 1.1.1.1 (1.1.1.1), 15 hops max, 46 byte packets',
    ' 1  192.168.1.1 (192.168.1.1)  0.412 ms',
    ' 2  *',
    ' 3  one.one.one.one (1.1.1.1)  4.210 ms',
  ].join('\n');
  const hops = parseTracerouteOutput(sample);
  assert.equal(hops.length, 3);
  assert.equal(hops[0]?.ip, '192.168.1.1');
  assert.equal(hops[0].rttMs, 0.412);
  assert.equal(hops[1]?.timedOut, true);
  assert.equal(hops[2]?.host, 'one.one.one.one');
  assert.equal(hops[2].ip, '1.1.1.1');
});

test('parseRouteGetOutput extracts nexthop, dev, and source IP', () => {
  const sample = '1.1.1.1 via 192.0.2.1 dev eth1 src 192.0.2.55 uid 0';
  const routes = parseRouteGetOutput(sample);
  assert.equal(routes.length, 1);
  assert.deepEqual(routes[0], {
    destination: '1.1.1.1',
    via: '192.0.2.1',
    dev: 'eth1',
    src: '192.0.2.55',
    raw: sample,
  });
});

test('neighborStateTone maps NUD states cleanly', () => {
  assert.equal(neighborStateTone('Reachable'), 'success');
  assert.equal(neighborStateTone('Stale'), 'warning');
  assert.equal(neighborStateTone('Failed'), 'destructive');
  assert.equal(neighborStateTone('Unknown'), 'secondary');
});
