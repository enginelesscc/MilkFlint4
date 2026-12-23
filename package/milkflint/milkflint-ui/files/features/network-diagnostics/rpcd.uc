// Bounded network diagnostics: ping, traceroute, DNS lookup, route lookup,
// WAN/DNS health probes, active routes, and IPv4/IPv6 neighbour table.
'use strict';

import { popen, readfile } from 'fs';
import { cursor } from 'uci';
import { connect } from 'ubus';

let resolv = null;
try {
	resolv = require('resolv');
}
catch (e) {
	// falls back to nslookup when ucode-mod-resolv is absent
}

let rtnl = null;
try {
	rtnl = require('rtnl');
}
catch (e) {
	// falls back to `ip neigh show` when ucode-mod-rtnl is absent
}

const MAX_OUTPUT = 12000;

function now_ms() {
	const t = clock(true);
	return t[0] * 1000 + t[1] / 1000000.0;
}

function quote(s) {
	return "'" + replace(s, "'", "'\\''") + "'";
}

function is_ipv4(s) {
	const parts = split(s, '.');
	if (length(parts) != 4)
		return false;
	for (let p in parts) {
		if (!match(p, /^[0-9]{1,3}$/))
			return false;
		if (length(p) > 1 && substr(p, 0, 1) == '0')
			return false;
		if (+p > 255)
			return false;
	}
	return true;
}

function is_ipv6(s) {
	if (index(s, ':') < 0 || length(s) > 45)
		return false;
	if (!match(s, /^[0-9A-Fa-f:]+$/))
		return false;
	if (match(s, /:::/))
		return false;
	// At most one '::'
	const dcolon = split(s, '::');
	if (length(dcolon) > 2)
		return false;
	return true;
}

function is_hostname(s) {
	if (length(s) < 1 || length(s) > 253)
		return false;
	if (substr(s, 0, 1) == '-' || substr(s, 0, 1) == '.' || index(s, '..') >= 0)
		return false;
	const trimmed = substr(s, -1) == '.' ? substr(s, 0, -1) : s;
	if (length(trimmed) == 0)
		return false;
	const labels = split(trimmed, '.');
	const tld = labels[length(labels) - 1] ?? '';
	if (match(tld, /^[0-9]+$/))
		return false;
	for (let l in labels) {
		if (length(l) < 1 || length(l) > 63)
			return false;
		if (!match(l, /^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?$/))
			return false;
	}
	return true;
}

function validate_target(raw) {
	if (type(raw) != 'string')
		return { error: 'Enter a host name or IP address.' };
	const target = trim(raw);
	if (length(target) < 1 || length(target) > 253)
		return { error: 'Enter a host name or IP address (1–253 characters).' };
	if (substr(target, 0, 1) == '-')
		return { error: 'Host names and addresses cannot start with a dash.' };
	if (is_ipv4(target))
		return { target, kind: 'ipv4' };
	if (is_ipv6(target))
		return { target, kind: 'ipv6' };
	if (is_hostname(target))
		return { target, kind: 'host' };
	return { error: 'Enter a valid host name, IPv4 address, or IPv6 address.' };
}

function run_bounded(cmd, timeout_s) {
	const started = now_ms();
	// BusyBox runs the tool directly and stops its timer when the tool exits.
	const fd = popen(`exec /bin/busybox timeout -s KILL ${timeout_s} ${cmd}`, 'r');
	if (!fd)
		return { error: 'Could not start the diagnostic tool.' };
	const raw = fd.read('all') ?? '';
	const rc = fd.close();
	const duration_ms = int(now_ms() - started);
	const timed_out = rc == -9 || rc == 137 || duration_ms >= timeout_s * 1000 - 150;
	const truncated = length(raw) > MAX_OUTPUT;
	const output = truncated ? substr(raw, 0, MAX_OUTPUT) : raw;
	return { output, truncated, timed_out, exit_code: rc, duration_ms };
}

function resolve_records(host) {
	if (!resolv)
		return null;
	try {
		const res = resolv.query([ host ], {
			type: [ 'A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS' ],
			timeout: 3000
		});
		const entry = res?.[host];
		if (type(entry) != 'object')
			return {};
		const out = {};
		for (let rtype in [ 'A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS' ]) {
			if (type(entry[rtype]) == 'array' && length(entry[rtype]) > 0)
				out[rtype] = map(slice(entry[rtype], 0, 16), (r) => type(r) == 'array' ? join(' ', r) : `${r}`);
		}
		return out;
	}
	catch (e) {
		return null;
	}
}

// BusyBox prints the resolver's address before the first answer.
function lookup_addresses(output) {
	const result = {};
	let answer = false;
	for (let line in split(output ?? '', '\n')) {
		if (match(line, /^Name:[ \t]/))
			answer = true;
		if (!answer)
			continue;
		const m = match(line, /^Address( [0-9]+)?:[ \t]+([^ \t\r]+)/);
		if (!m)
			continue;
		if (!result.ipv4 && is_ipv4(m[2]))
			result.ipv4 = m[2];
		if (!result.ipv6 && is_ipv6(m[2]))
			result.ipv6 = m[2];
	}
	return result;
}

function run_tool(tool, raw_target, raw_family) {
	const v = validate_target(raw_target);
	if (v.error)
		return { error: v.error };
	const target = v.target;
	const kind = v.kind;
	const family = (raw_family == 'ipv4' || raw_family == 'ipv6') ? raw_family : 'auto';

	if (family == 'ipv4' && kind == 'ipv6')
		return { error: 'This address is IPv6, while IPv4 only is selected.' };
	if (family == 'ipv6' && kind == 'ipv4')
		return { error: 'This address is IPv4, while IPv6 only is selected.' };

	const use_v6 = (family == 'ipv6') || (family == 'auto' && kind == 'ipv6');

	switch (tool) {
	case 'ping': {
		const bin = use_v6 ? 'ping6' : 'ping';
		const res = run_bounded(`${bin} -c 4 -W 2 ${quote(target)} 2>&1`, 12);
		return res.error ? res : { ...res, tool, target, family: use_v6 ? 'ipv6' : 'ipv4' };
	}
	case 'trace': {
		const bin = use_v6 ? 'traceroute6' : 'traceroute';
		const res = run_bounded(`${bin} -m 15 -w 1 -q 1 ${quote(target)} 2>&1`, 16);
		return res.error ? res : { ...res, tool, target, family: use_v6 ? 'ipv6' : 'ipv4' };
	}
	case 'dns': {
		const records = (kind == 'host') ? resolve_records(target) : null;
		const res = run_bounded(`nslookup ${quote(target)} 2>&1`, 8);
		return res.error ? res : { ...res, tool, target, family, records };
	}
	case 'route': {
		const targets = [];
		const resolved = [];
		if (kind == 'ipv4') {
			push(targets, { flag: '-4', addr: target });
		}
		else if (kind == 'ipv6') {
			push(targets, { flag: '-6', addr: target });
		}
		else {
			const recs = resolve_records(target);
			if (family != 'ipv6' && length(recs?.A ?? []) > 0) {
				push(targets, { flag: '-4', addr: recs.A[0] });
				push(resolved, recs.A[0]);
			}
			if (family != 'ipv4' && length(recs?.AAAA ?? []) > 0) {
				push(targets, { flag: '-6', addr: recs.AAAA[0] });
				push(resolved, recs.AAAA[0]);
			}
			if (length(targets) == 0) {
				const ns = run_bounded(`nslookup ${quote(target)} 2>&1`, 6);
				if (ns.exit_code == 0) {
					const answer = lookup_addresses(ns.output);
					if (family != 'ipv6' && answer.ipv4) {
						push(targets, { flag: '-4', addr: answer.ipv4 });
						push(resolved, answer.ipv4);
					}
					if (family != 'ipv4' && answer.ipv6) {
						push(targets, { flag: '-6', addr: answer.ipv6 });
						push(resolved, answer.ipv6);
					}
				}
			}
		}
		if (length(targets) == 0)
			return { error: `Could not resolve an address for ${target} to look up its route.` };

		const chunks = [];
		let timed_out = false;
		let total_ms = 0;
		for (let t in targets) {
			const r = run_bounded(`ip ${t.flag} route get ${quote(t.addr)} 2>&1`, 5);
			if (r.error)
				return r;
			if (r.timed_out)
				timed_out = true;
			total_ms += r.duration_ms;
			push(chunks, trim(r.output));
		}
		const output = substr(join('\n', chunks), 0, MAX_OUTPUT);
		return { output, truncated: false, timed_out, exit_code: 0, duration_ms: total_ms, tool, target, family, resolved };
	}
	default:
		return { error: 'Choose ping, traceroute, DNS lookup, or route lookup.' };
	}
}

function quick_ping(target, v6) {
	if (!target)
		return null;
	const bin = v6 ? 'ping6' : 'ping';
	const started = now_ms();
	const r = run_bounded(`${bin} -c 1 -W 2 ${quote(target)} 2>/dev/null`, 3);
	const m = match(r.output ?? '', /time=([0-9.]+) ?ms/);
	return {
		target,
		ok: !r.error && r.exit_code == 0,
		rtt_ms: m ? +m[1] : (r.exit_code == 0 ? int(now_ms() - started) : null)
	};
}

function quick_dns(host) {
	const started = now_ms();
	if (resolv) {
		try {
			const r = resolv.query([ host ], { type: [ 'A', 'AAAA' ], timeout: 2000 });
			const a = r?.[host]?.A ?? [];
			const aaaa = r?.[host]?.AAAA ?? [];
			const addrs = [ ...slice(a, 0, 3), ...slice(aaaa, 0, 3) ];
			return {
				host,
				ok: length(addrs) > 0,
				rtt_ms: int(now_ms() - started),
				addresses: addrs
			};
		}
		catch (e) {
			// fall through to nslookup
		}
	}
	const r = run_bounded(`nslookup ${quote(host)} 2>/dev/null`, 4);
	const ok = !r.error && r.exit_code == 0 && length(keys(lookup_addresses(r.output))) > 0;
	return { host, ok, rtt_ms: r.duration_ms ?? null, addresses: [] };
}

function read_dns_servers(ifaces) {
	const seen = {};
	const out = [];
	const add = (s) => {
		if (type(s) != 'string' || s == '' || seen[s])
			return;
		seen[s] = true;
		push(out, s);
	};
	for (let iface in ifaces) {
		if (iface.interface == 'wan' || iface.interface == 'wan6' || iface.interface == 'lan') {
			for (let s in iface['dns-server'] ?? [])
				add(s);
		}
	}
	for (let line in split(readfile('/tmp/resolv.conf.d/resolv.conf.auto') ?? readfile('/etc/resolv.conf') ?? '', '\n')) {
		const m = match(trim(line), /^nameserver[ \t]+([^ \t#]+)/);
		if (m)
			add(m[1]);
	}
	return slice(out, 0, 8);
}

const NUD_NAMES = {
	'1': 'Incomplete',
	'2': 'Reachable',
	'4': 'Stale',
	'8': 'Delay',
	'16': 'Probe',
	'32': 'Failed',
	'64': 'No ARP',
	'128': 'Permanent'
};

function nud_label(state) {
	if (type(state) == 'string')
		return state;
	for (let bit in [ 2, 8, 16, 4, 128, 32, 1, 64 ]) {
		if ((state & bit) != 0)
			return NUD_NAMES[`${bit}`];
	}
	return 'Unknown';
}

function read_neighbors() {
	const out = [];
	if (rtnl) {
		for (let fam in [ { id: rtnl.const.AF_INET, name: 'ipv4' }, { id: rtnl.const.AF_INET6, name: 'ipv6' } ]) {
			const entries = rtnl.request(rtnl.const.RTM_GETNEIGH, rtnl.const.NLM_F_DUMP, { family: fam.id }) ?? [];
			for (let n in entries) {
				if (!n.dst || n.dev == 'lo')
					continue;
				if (substr(n.dst, 0, 5) == 'ff02:' || substr(n.dst, 0, 4) == '224.')
					continue;
				push(out, {
					ip: n.dst,
					mac: n.lladdr ?? null,
					dev: n.dev ?? '',
					family: fam.name,
					state: nud_label(n.state ?? 0)
				});
				if (length(out) >= 256)
					return out;
			}
		}
		return out;
	}
	const r = run_bounded('ip neigh show 2>/dev/null', 3);
	for (let line in split(r.output ?? '', '\n')) {
		const f = split(trim(line), /[ \t]+/);
		if (length(f) < 4)
			continue;
		const dev_i = index(f, 'dev');
		const ll_i = index(f, 'lladdr');
		const dev = (dev_i >= 0) ? (f[dev_i + 1] ?? '') : '';
		if (dev == 'lo')
			continue;
		const ip = f[0];
		if (substr(ip, 0, 5) == 'ff02:' || substr(ip, 0, 4) == '224.')
			continue;
		push(out, {
			ip,
			mac: (ll_i >= 0) ? (f[ll_i + 1] ?? null) : null,
			dev,
			family: index(ip, ':') >= 0 ? 'ipv6' : 'ipv4',
			state: f[length(f) - 1] ?? 'Unknown'
		});
		if (length(out) >= 256)
			break;
	}
	return out;
}

function read_routes(flag) {
	const r = run_bounded(`ip ${flag} route show 2>/dev/null`, 3);
	const lines = [];
	for (let line in split(r.output ?? '', '\n')) {
		const t = trim(line);
		if (t != '')
			push(lines, t);
		if (length(lines) >= 64)
			break;
	}
	return lines;
}

function overview() {
	const bus = connect();
	const dump = bus?.call('network.interface', 'dump', {});
	bus?.disconnect();
	const ifaces = dump?.interface ?? [];
	const mode = cursor().get('milkflint', 'mode', 'mode') ?? 'router';
	const primary_name = (mode == 'ap') ? 'lan' : 'wan';
	const wan = filter(ifaces, (i) => i.interface == primary_name)[0];
	const wan6 = filter(ifaces, (i) => i.interface == (mode == 'ap' ? 'lan6' : 'wan6'))[0];

	let gw4 = null;
	for (let r in wan?.route ?? []) {
		if (r.target == '0.0.0.0' && r.nexthop) {
			gw4 = r.nexthop;
			break;
		}
	}
	let gw6 = null;
	for (let r in wan6?.route ?? []) {
		if (r.target == '::' && r.nexthop) {
			gw6 = r.nexthop;
			break;
		}
	}

	const wan_ipv4 = wan?.['ipv4-address']?.[0]?.address ?? null;
	const wan_ipv6 = wan6?.['ipv6-address']?.[0]?.address ?? wan6?.['ipv6-prefix']?.[0]?.address ?? null;

	return {
		mode,
		wan: {
			iface: primary_name,
			up: wan?.up == true,
			proto: wan?.proto ?? null,
			device: wan?.l3_device ?? wan?.device ?? null,
			ipv4: wan_ipv4,
			ipv6: wan_ipv6,
			gateway4: gw4,
			gateway6: gw6,
			uptime: wan?.uptime ?? null
		},
		dns_servers: read_dns_servers(ifaces),
		checks: {
			gateway: quick_ping(gw4, false),
			internet: quick_ping('1.1.1.1', false),
			dns: quick_dns('openwrt.org')
		},
		neighbors: read_neighbors(),
		routes: {
			ipv4: read_routes('-4'),
			ipv6: read_routes('-6')
		}
	};
}

return {
	'milkflint.diagnostics': {
		run: {
			args: { tool: 'string', target: 'string', family: 'string' },
			call: function(req) {
				return run_tool(req.args.tool, req.args.target, req.args.family);
			}
		},
		overview: {
			call: function() {
				return overview();
			}
		}
	}
};
