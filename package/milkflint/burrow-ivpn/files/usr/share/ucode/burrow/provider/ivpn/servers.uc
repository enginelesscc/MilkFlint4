// SPDX-License-Identifier: MIT
// IVPN v5 WireGuard server list normalization for burrow.

'use strict';

const C = require('burrow.contract');

const SERVERS_URL = 'https://api.ivpn.net/v5/servers.json';
const LIST_MAX = 8 * 1024 * 1024;
const DEFAULT_PORT = 2049;

function plain(v) {
	return type(v) == 'string' && index(v, '\n') < 0 && index(v, '\r') < 0 && index(v, chr(0)) < 0;
}

function text(v) {
	return (type(v) == 'string') ? substr(replace(v, /[\r\n\t]+/g, ' '), 0, C.MAX_TEXT) : '';
}

function city_slug(city) {
	let s = lc(text(city));
	s = replace(s, /[^a-z0-9]+/g, '-');
	s = replace(s, /^-+|-+$/g, '');
	return length(s) ? substr(s, 0, 48) : 'main';
}

function normalize_gateway(gw, out) {
	if (type(gw) != 'object' || type(gw.hosts) != 'array')
		return;
	if (!plain(gw.country_code))
		return;
	let country = lc(trim(gw.country_code));
	if (!match(country, /^[a-z]{2}$/))
		return;

	let city = text(gw.city);
	if (!length(city))
		city = uc(country);
	let city_code = country + '-' + city_slug(city);
	if (!match(city_code, /^[a-z]{2}-[a-z0-9]+(-[a-z0-9]+)*$/))
		return;

	let has_coords = index([ 'int', 'double' ], type(gw.latitude)) >= 0 &&
		gw.latitude >= -90 && gw.latitude <= 90 &&
		index([ 'int', 'double' ], type(gw.longitude)) >= 0 &&
		gw.longitude >= -180 && gw.longitude <= 180;

	for (let h in gw.hosts) {
		if (type(h) != 'object')
			continue;
		let id = h.hostname;
		if (!plain(id) || !match(id, /^[A-Za-z0-9][A-Za-z0-9#._:+-]{0,63}$/))
			continue;
		if (!C.is_ip(h.host) || index(h.host, ':') >= 0 || !C.is_wg_key(h.public_key))
			continue;

		let ep = {
			host: h.host,
			port: DEFAULT_PORT,
			public_key: h.public_key
		};
		let modes = [ 'standard' ];
		if (type(h.multihop_port) == 'int' && h.multihop_port > 0 && h.multihop_port < 65536) {
			ep.hop_port = h.multihop_port;
			push(modes, 'multihop');
		}

		let load = null;
		if (index([ 'int', 'double' ], type(h.load)) >= 0) {
			let l = int(h.load + 0.5);
			if (l < 0) l = 0;
			if (l > 100) l = 100;
			load = l;
		}

		let s = {
			id: id,
			name: id,
			country: country,
			city: city,
			city_code: city_code,
			load: load,
			hop_modes: modes,
			ipv6: false,
			endpoints: [ ep ]
		};
		if (has_coords) {
			s.latitude = gw.latitude;
			s.longitude = gw.longitude;
		}
		push(out, s);
	}
}

function fetch(ctx) {
	let res = ctx.http({
		method: 'GET',
		url: SERVERS_URL,
		headers: { 'Accept': 'application/json' },
		max_bytes: LIST_MAX,
		timeout: 30
	});
	if (res.status == 0)
		return { ok: false, error: { code: 'network', message: 'IVPN server list fetch failed: connection error' } };
	if (res.status != 200 || type(res.json) != 'object' || type(res.json.wireguard) != 'array')
		return { ok: false, error: { code: 'provider', message: sprintf('IVPN server list returned HTTP %d', res.status) } };

	let servers = [];
	for (let gw in res.json.wireguard)
		normalize_gateway(gw, servers);

	if (!length(servers))
		return { ok: false, error: { code: 'provider', message: 'IVPN returned no usable WireGuard servers' } };

	return { ok: true, servers: servers };
}

return { DEFAULT_PORT, fetch };
