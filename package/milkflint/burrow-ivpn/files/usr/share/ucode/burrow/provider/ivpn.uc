// SPDX-License-Identifier: MIT
// IVPN provider plugin for burrow (contract_version 2).

'use strict';

const API = require('burrow.provider.ivpn.api');
const SERVERS = require('burrow.provider.ivpn.servers');
const C = require('burrow.contract');

const fail = API.fail;
const KEEPALIVE = 25;
const ACCOUNT_CHECK_EVERY = 6 * 3600;

const HOP_MODES = [
	{ id: 'standard', entry: 'none', ipv6: false },
	{ id: 'multihop', entry: 'select', ipv6: false }
];

const capabilities = {
	login: 'account_number',
	hop_modes: HOP_MODES,
	ipv6: 'none',
	dns: [
		{ id: 'standard', v4: [ '172.16.0.1' ] },
		{ id: 'antitracker', v4: [ '10.0.254.2' ] },
		{ id: 'antitracker_hardcore', v4: [ '10.0.254.3' ] }
	],
	device_limit: null,
	key_source: 'core',
	servers_need_login: false,
	features: [],
	options: [
		{ name: 'port', scope: 'instance', type: 'int', min: 53, max: 65000, default: SERVERS.DEFAULT_PORT }
	]
};

function stored_token(ctx) {
	let t = ctx.secrets.get('session_token');
	return (API.plain(t) && length(t)) ? t : null;
}

function clear_session(ctx) {
	ctx.secrets.delete('session_token');
	ctx.secrets.delete('account_id');
	ctx.secrets.delete('pending_account');
	ctx.secrets.delete('account_expires_at');
	ctx.secrets.delete('account_checked_at');
}

function session_status(ctx) {
	let tok = stored_token(ctx);
	if (tok) {
		let st = { logged_in: true };
		let acct = ctx.secrets.get('account_id');
		if (API.plain(acct) && length(acct))
			st.account = acct;
		let exp = ctx.secrets.get('account_expires_at');
		if (type(exp) == 'int' && exp > 0)
			st.expires_at = exp;
		return st;
	}
	if (API.plain(ctx.secrets.get('pending_account')))
		return { logged_in: false, action: 'second_factor' };
	return { logged_in: false, action: 'login' };
}

function login(ctx, payload) {
	if (type(payload) != 'object')
		return fail('invalid_input', 'login payload must be an object');

	let code = API.plain(payload.code) ? trim(payload.code) : '';
	let account_id = null;

	if (length(code)) {
		account_id = API.account_id_of(ctx.secrets.get('pending_account'));
		if (!account_id)
			return fail('not_logged_in', 'enter your IVPN account ID first');
	} else {
		account_id = API.account_id_of(payload.account_number);
		if (!account_id)
			return fail('bad_credentials', 'enter a valid IVPN account ID (i-XXXX-XXXX-XXXX or ivpnXXXXXXXX)');
	}

	let r = API.session_new(ctx, account_id, length(code) ? code : null);
	if (!r.ok) {
		if (r.next && r.next.step == 'second_factor') {
			ctx.secrets.set('pending_account', account_id);
			return r;
		}
		return r;
	}

	ctx.secrets.delete('pending_account');
	if (!ctx.secrets.set('session_token', r.token) || !ctx.secrets.set('account_id', account_id))
		return fail('provider', 'IVPN session could not be saved to the secret store');

	if (type(r.active_until) == 'int' && r.active_until > 0)
		ctx.secrets.set('account_expires_at', r.active_until);
	ctx.secrets.set('account_checked_at', ctx.now());

	if (!r.is_active)
		return fail('account_inactive', 'IVPN account is inactive or expired');

	return { ok: true };
}

function logout(ctx) {
	let tok = stored_token(ctx);
	if (tok)
		API.session_delete(ctx, tok);
	clear_session(ctx);
	return { ok: true };
}

function fetch_servers(ctx) {
	return SERVERS.fetch(ctx);
}

function register_key(ctx, key, prev) {
	if (ctx.instance == null)
		return fail('invalid_input', 'register_key() needs an instance context');
	if (type(key) != 'object' || !C.is_wg_key(key.public_key))
		return fail('invalid_input', 'register_key() requires a valid WireGuard public key');

	let tok = stored_token(ctx);
	if (!tok)
		return fail('not_logged_in', 'sign in to IVPN first');

	let prev_pub = (type(prev) == 'object' && type(prev.raw) == 'object' && API.plain(prev.raw.public_key))
		? prev.raw.public_key
		: '';

	let r = API.wg_set(ctx, tok, key.public_key, prev_pub);
	if (!r.ok) {
		if (r.error && r.error.code == 'session_expired')
			clear_session(ctx);
		return r;
	}

	let addr = index(r.ip_address, '/') >= 0 ? r.ip_address : (r.ip_address + '/32');
	return {
		ok: true,
		registration: {
			addresses: [ addr ],
			raw: { public_key: key.public_key }
		}
	};
}

function unregister_key(ctx, registration) {
	return { ok: true };
}

function peer(ctx, server, hop_mode, entry) {
	let mode = null;
	for (let m in HOP_MODES)
		if (m.id == hop_mode)
			mode = m;
	if (!mode)
		return fail('invalid_input', sprintf('hop mode %J is not supported by IVPN', hop_mode));
	if (type(server) != 'object' || type(server.hop_modes) != 'array' || index(server.hop_modes, hop_mode) < 0)
		return fail('invalid_input', 'this IVPN server does not support the selected hop mode');

	let e = (type(server.endpoints) == 'array') ? server.endpoints[0] : null;
	if (type(e) != 'object' || !e.host || !e.public_key)
		return fail('invalid_input', 'the IVPN server record has no endpoint');

	let host = e.host;
	let port = (type(ctx.options) == 'object' && type(ctx.options.port) == 'int' && ctx.options.port >= 53 && ctx.options.port <= 65000)
		? ctx.options.port
		: (e.port || SERVERS.DEFAULT_PORT);

	if (hop_mode == 'multihop') {
		if (type(entry) != 'object' || type(entry.endpoints) != 'array' || type(entry.endpoints[0]) != 'object' || !entry.endpoints[0].host)
			return fail('invalid_input', 'IVPN multihop requires a valid entry server');
		if (type(e.hop_port) != 'int' || e.hop_port <= 0)
			return fail('invalid_input', 'the exit server has no multihop port');
		host = entry.endpoints[0].host;
		port = e.hop_port;
	} else if (entry != null) {
		return fail('invalid_input', 'standard IVPN connections take no entry server');
	}

	return {
		ok: true,
		peer: {
			endpoint_host: host,
			endpoint_port: port,
			public_key: e.public_key,
			allowed_ips: [ '0.0.0.0/0', '::/0' ],
			persistent_keepalive: KEEPALIVE
		}
	};
}

function maintain(ctx) {
	let tok = stored_token(ctx);
	if (!tok)
		return { ok: true };
	let last = ctx.secrets.get('account_checked_at');
	if (type(last) == 'int' && ctx.now() - last < ACCOUNT_CHECK_EVERY)
		return { ok: true };

	let r = API.session_status_api(ctx, tok);
	if (!r.ok) {
		if (r.error && r.error.code == 'session_expired')
			clear_session(ctx);
		return r;
	}
	if (type(r.active_until) == 'int' && r.active_until > 0)
		ctx.secrets.set('account_expires_at', r.active_until);
	ctx.secrets.set('account_checked_at', ctx.now());
	return { ok: true };
}

return {
	contract_version: 2,
	id: 'ivpn',
	name: 'IVPN',
	capabilities: capabilities,
	session_status,
	login,
	logout,
	fetch_servers,
	register_key,
	unregister_key,
	peer,
	maintain
};
