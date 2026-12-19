// Parse the same mesh11sd status for the Mesh and Wi-Fi health pages.
'use strict';

import { popen } from 'fs';

export function mesh_status(bus) {
	let st = null;
	try {
		st = bus?.call('mesh11sd', 'status', {});
	}
	catch (e) {
		st = null;
	}
	if (st != null)
		return st;
	const p = popen('mesh11sd status 2>/dev/null || true', 'r');
	if (!p)
		return null;
	const text = trim(p.read('all') ?? '');
	p.close();
	if (text == '')
		return null;
	try {
		return json(text);
	}
	catch (e) {
		return null;
	}
}

// mesh11sd 7.x emits its path metrics as JSON strings. A malformed
// optional measurement must not invalidate the entire service status.
function measurement(value) {
	return value != null && match('' + value, /^-?[0-9]+$/) ? +value : null;
}

export function mesh_peers(st) {
	const out = [];
	if (st == null)
		return out;
	// Prefer an explicit peers/nodes array when present.
	for (let list in [ st.peers, st.nodes, st.mesh_nodes ]) {
		if (type(list) != 'array')
			continue;
		for (let n in list) {
			if (type(n) != 'object')
				continue;
			push(out, {
				id: sprintf('%s', n.id ?? n.node_id ?? n.mac ?? n.hostname ?? '?'),
				hostname: n.hostname ?? n.name ?? null,
				role: n.role ?? n.node_type ?? n.portal_type ?? null,
				mac: n.mac ?? n.node_mac ?? null,
				signal: measurement(n.signal ?? n.rssi),
				metric: measurement(n.metric ?? n.airtime_metric ?? n.mpath_metric)
			});
		}
		if (length(out) > 0)
			return out;
	}
	// Fall back to mpath / interfaces maps from mesh11sd status.
	const ifaces = st.interfaces ?? st.mesh_interfaces ?? {};
	for (let ifname, info in ifaces) {
		const paths = info?.mesh_paths ?? info?.stations ?? info?.peers ?? {};
		if (type(paths) == 'array') {
			for (let n in paths) {
				if (type(n) != 'object')
					continue;
				push(out, {
					id: sprintf('%s', n.mac ?? n.dst ?? `${ifname}-${length(out)}`),
					hostname: n.hostname ?? null,
					role: n.mp_flags != null ? `flags ${n.mp_flags}` : null,
					mac: n.mac ?? n.dst ?? null,
					signal: measurement(n.signal),
					metric: measurement(n.metric ?? n.airtime_metric ?? n.mpath_metric)
				});
			}
			continue;
		}
		for (let mac, n in paths) {
			if (type(n) != 'object')
				continue;
			push(out, {
				id: mac,
				hostname: n.hostname ?? null,
				role: n.mp_flags != null ? `flags ${n.mp_flags}` : null,
				mac,
				signal: measurement(n.signal),
				metric: measurement(n.metric ?? n.airtime_metric ?? n.mpath_metric)
			});
		}
	}
	return out;
}
