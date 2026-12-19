// The mode switch runs in the background because it can interrupt the connection.
// The worker and its watchdog record the outcome in /tmp/milkflint/mode.json.
'use strict';

import { glob, mkdir, readfile, rename, writefile } from 'fs';
import { connect } from 'ubus';
import { cursor } from 'uci';
import { wan_port } from '/usr/libexec/milkflint/mode-ports.uc';

const DIR = '/tmp/milkflint';
const STATE = DIR + '/mode.json';
const REQUEST = DIR + '/mode-request.json';
// how long the switch may take to prove the new mode works, as mode-switch has it
const WAIT_S = { ap: 120, router: 45 };

function state() {
	try {
		return json(readfile(STATE) ?? 'null');
	}
	catch (e) {
		return null;
	}
}

function alive(pid) {
	return type(pid) == 'int' && index(readfile(`/proc/${pid}/cmdline`) ?? '', 'mode-switch') >= 0;
}

function switching(s) {
	if (s?.state != 'switching')
		return false;
	if (s.pid != null) {
		if (alive(s.pid))
			return true;
		// The watchdog may still be restoring the settings.
		const watchdog = split(trim(readfile(DIR + '/mode-watchdog') ?? ''), ' ');
		return +watchdog[0] == s.pid && alive(+watchdog[1]);
	}
	// The RPC writes the request just before the worker records its PID.
	const age = time() - s.started;
	return type(s.started) == 'int' && age >= 0 && age < 10;
}

const enabled = (svc) => length(glob(`/etc/rc.d/S*${svc}`) ?? []) > 0;

// An access point set up by hand (OpenWrt's "dumb AP" recipe, or in LuCI)
// rather than on this page: the LAN takes its address from another router
// (DHCP, or a fixed one with a gateway) and doesn't hand out addresses (its
// DHCP pool ignored, gone, or dnsmasq off). A router's LAN does neither.
function handmade_ap(c) {
	const proto = c.get('network', 'lan', 'proto');
	const upstream = proto == 'dhcp' || (proto == 'static' && c.get('network', 'lan', 'gateway') != null);
	const no_dhcp = c.get('dhcp', 'lan') == null || c.get('dhcp', 'lan', 'ignore') == '1' || !enabled('dnsmasq');
	return upstream && no_dhcp;
}

// access point mode as this page switched to it, or as set up by hand
function mode(c) {
	return (c.get('milkflint', 'mode', 'mode') == 'ap' || handmade_ap(c)) ? 'ap' : 'router';
}

// an interface's IPv4 address and prefix, default gateway and DNS servers, as netifd has them now
function addressing(bus, iface) {
	const st = bus?.call(`network.interface.${iface}`, 'status', {});
	if (st == null)
		return null;
	const a = st['ipv4-address']?.[0];
	let gateway = null;
	for (let r in st.route ?? [])
		if (r.target == '0.0.0.0' && r.mask == 0)
			gateway = r.nexthop;
	return { up: st.up == true, ipaddr: a?.address, prefix: a?.mask, gateway, dns: st['dns-server'] ?? [] };
}

// an option that may be a list (OpenWrt 25.12 has `list ipaddr '192.168.1.1/24'`): its first value
function first(v) {
	return (type(v) == 'array') ? v[0] : v;
}

function ip4(s) {
	const a = (type(s) == 'string') ? iptoarr(s) : null;
	return (a != null && length(a) == 4) ? ((a[0] << 24) | (a[1] << 16) | (a[2] << 8) | a[3]) : null;
}

// a netmask's prefix length, or null if it isn't one
function prefix_of(mask) {
	const m = ip4(mask);
	if (m == null)
		return null;
	for (let p = 0; p <= 32; p++)
		if (m == ((p == 0) ? 0 : ((0xffffffff << (32 - p)) & 0xffffffff)))
			return p;
	return null;
}

// a fixed address for access point mode: an error, or null if it's fine
function static_error(a) {
	const ip = ip4(a.ipaddr), p = prefix_of(a.netmask);
	if (ip == null)
		return 'invalid ipaddr';
	if (p == null || p < 8 || p > 30)
		return 'invalid netmask';
	const mask = (0xffffffff << (32 - p)) & 0xffffffff;
	const host = ip & ~mask & 0xffffffff;
	if (host == 0 || host == (~mask & 0xffffffff))
		return 'invalid ipaddr';
	const gw = ip4(a.gateway);
	if (gw == null || (gw & mask) != (ip & mask) || gw == ip)
		return 'invalid gateway';
	if (type(a.dns) != 'array' || length(a.dns) > 3 || length(filter(a.dns, (d) => ip4(d) == null)))
		return 'invalid dns';
	return null;
}

return {
	'milkflint.mode': {
		// the mode, the switch under way or the last one, the LAN's addressing
		// (configured and now), the WAN's in router mode (the network an
		// access point would join), the bridge fast path, and the router's
		// clock (switches are timed by it)
		status: {
			call: function() {
				const c = cursor();
				const bus = connect();
				const m = mode(c);
				const s = state();
				const busy = switching(s);
				const interrupted = !busy && s?.state == 'switching';
				let defaults = null;
				c.foreach('firewall', 'defaults', (d) => { defaults ??= d; });
				const dns = c.get('network', 'lan', 'dns');
				const res = {
					now: time(),
					mode: m,
					// access point mode that this page didn't set up: switching
					// back gives OpenWrt's router defaults
					handmade: m == 'ap' && c.get('milkflint', 'mode', 'mode') != 'ap',
					switching: busy,
					last: interrupted ? { ...s, state: 'failed', mode: m, finished: s.started ?? time(), error: 'interrupted' } : s,
					wan_port: wan_port(c),
					lan: {
						proto: c.get('network', 'lan', 'proto') ?? 'static',
						ipaddr: first(c.get('network', 'lan', 'ipaddr')),
						netmask: c.get('network', 'lan', 'netmask'),
						gateway: c.get('network', 'lan', 'gateway'),
						dns: (type(dns) == 'array') ? dns : ((dns != null) ? split(dns, /\s+/) : []),
					},
					lan_now: addressing(bus, 'lan'),
					uplink: (m == 'router') ? addressing(bus, 'wan') : null,
					// where router mode puts the LAN back (as access point mode kept it)
					router_address: (m == 'ap') ?
						split(first(c.get('milkflint_router', 'network_lan', 'ipaddr')) ?? '192.168.1.1', '/')[0] : null,
					firewall_defaults: defaults?.['.name'],
					bridge_offload: defaults?.flow_offloading_bridge == '1',
					bridge_offload_available: length(glob('/lib/modules/*/nf_flow_table_bridge.ko') ?? []) > 0,
				};
				bus?.disconnect();
				return res;
			}
		},
		// to mode 'ap' (proto 'dhcp', or 'static' with ipaddr, netmask,
		// gateway and up to 3 dns; bridge_offload for the bridge fast path)
		// or 'router' (as it was before access point mode)
		switch: {
			args: { mode: 'mode', proto: 'proto', ipaddr: 'ipaddr', netmask: 'netmask', gateway: 'gateway', dns: [], bridge_offload: false },
			call: function(req) {
				const a = req.args;
				const c = cursor();
				if (!(a.mode in [ 'ap', 'router' ]))
					return { error: 'invalid mode' };
				if (a.mode == mode(c))
					return { error: 'already in that mode' };
				const request = { mode: a.mode };
				if (a.mode == 'ap') {
					if (!(a.proto in [ 'dhcp', 'static' ]))
						return { error: 'invalid proto' };
					if (wan_port(c) == null)
						return { error: 'no WAN port' };
					request.proto = a.proto;
					request.bridge_offload = a.bridge_offload == true;
					if (a.proto == 'static') {
						const err = static_error(a);
						if (err != null)
							return { error: err };
						request.ipaddr = a.ipaddr;
						request.netmask = a.netmask;
						request.gateway = a.gateway;
						request.dns = a.dns;
					}
				}
				if (switching(state()))
					return { error: 'busy' };
				mkdir(DIR);
				const at = time();
				const pending = { state: 'switching', target: a.mode, started: at };
				const args = sprintf('%J', { ...request, started: at });
				const status = sprintf('%J', pending);
				if (writefile(REQUEST, args) != length(args) ||
				    writefile(`${STATE}.tmp`, status) != length(status) ||
				    !rename(`${STATE}.tmp`, STATE))
					return { error: 'request failed' };
				if (system([ 'start-stop-daemon', '-S', '-b', '-x', '/usr/libexec/milkflint/mode-switch' ]) != 0) {
					const error = 'start failed';
					writefile(STATE, sprintf('%J', { ...pending, state: 'failed', mode: mode(c), finished: time(), error }));
					return { error };
				}
				return { started: true, at, seconds: WAIT_S[a.mode] };
			}
		},
	}
};
