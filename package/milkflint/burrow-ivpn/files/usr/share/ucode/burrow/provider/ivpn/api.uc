// SPDX-License-Identifier: MIT
// IVPN v4 session and WireGuard key API helpers for burrow.

'use strict';

const BASE = 'https://api.ivpn.net';
const SESSION_NEW_URL = BASE + '/v4/session/new';
const SESSION_STATUS_URL = BASE + '/v4/session/status';
const SESSION_DELETE_URL = BASE + '/v4/session/delete';
const WG_SET_URL = BASE + '/v4/session/wg/set';

const ACCOUNT_RE = /^(i-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}|ivpn[A-Za-z0-9]{8})$/;

function fail(code, message, retry_after) {
	let e = { code: code, message: message };
	if (type(retry_after) == 'int' && retry_after > 0)
		e.retry_after = retry_after;
	return { ok: false, error: e };
}

function plain(v) {
	return type(v) == 'string' && index(v, '\n') < 0 && index(v, '\r') < 0 && index(v, chr(0)) < 0;
}

function clean_msg(v, fallback) {
	if (type(v) != 'string' || !length(v))
		return fallback;
	let s = substr(replace(v, /[\r\n\t]+/g, ' '), 0, 256);
	return length(s) ? s : fallback;
}

function retry_after(res) {
	let v = (type(res.headers) == 'object') ? res.headers['retry-after'] : null;
	return (plain(v) && match(v, /^[0-9]+$/)) ? int(v) : null;
}

function account_id_of(v) {
	if (!plain(v))
		return null;
	let s = trim(v);
	return match(s, ACCOUNT_RE) ? s : null;
}

function post_json(ctx, url, body) {
	return ctx.http({
		method: 'POST',
		url: url,
		headers: {
			'Accept': 'application/json',
			'Content-Type': 'application/json'
		},
		body: sprintf('%J', body),
		timeout: 30
	});
}

function map_http_failure(res, context_label) {
	if (res.status == 0)
		return fail('network', context_label + ': connection failed');
	if (res.status == 429)
		return fail('rate_limited', 'IVPN rate limit reached; try again shortly', retry_after(res));
	if (res.status >= 500)
		return fail('network', sprintf('%s: IVPN server error (HTTP %d)', context_label, res.status));
	let j = (type(res.json) == 'object') ? res.json : null;
	let msg = clean_msg(j ? j.message : null, sprintf('%s failed (HTTP %d)', context_label, res.status));
	return fail('provider', msg);
}

function session_new(ctx, account_id, confirmation_2fa) {
	let body = {
		username: account_id,
		force: false
	};
	if (plain(confirmation_2fa) && length(trim(confirmation_2fa)))
		body.confirmation = trim(confirmation_2fa);

	let res = post_json(ctx, SESSION_NEW_URL, body);
	let j = (type(res.json) == 'object') ? res.json : null;
	let st = j && type(j.status) == 'int' ? j.status : res.status;

	if (st == 70011)
		return { ok: false, next: { step: 'second_factor' } };
	if (st == 70012)
		return fail('second_factor', clean_msg(j ? j.message : null, 'Invalid two-factor authentication code'));
	if (st == 70002)
		return fail('device_limit', clean_msg(j ? j.message : null, 'IVPN device limit reached; remove a session in your IVPN account area'));
	if (st == 70004)
		return fail('account_inactive', clean_msg(j ? j.message : null, 'IVPN account is inactive or expired'));
	if (st == 601 || st == 70001 || res.status == 401 || res.status == 403)
		return fail('bad_credentials', clean_msg(j ? j.message : null, 'IVPN did not accept this account ID'));

	if (res.status != 200 || !j || st != 200)
		return map_http_failure(res, 'IVPN sign-in');

	let tok = j.token;
	if (!plain(tok) || !length(tok) || length(tok) > 4096)
		return fail('provider', 'IVPN returned no usable session token');

	let svc = (type(j.service_status) == 'object') ? j.service_status : {};
	let active_until = (type(svc.active_until) == 'int' && svc.active_until > 0) ? svc.active_until : null;
	let is_active = (svc.is_active === false) ? false : true;
	return {
		ok: true,
		token: tok,
		active_until: active_until,
		is_active: is_active
	};
}

function session_status_api(ctx, token) {
	let res = post_json(ctx, SESSION_STATUS_URL, { session_token: token });
	let j = (type(res.json) == 'object') ? res.json : null;
	let st = j && type(j.status) == 'int' ? j.status : res.status;

	if (res.status == 401 || st == 601 || st == 70001)
		return fail('session_expired', 'IVPN session expired; sign in again');
	if (res.status != 200 || !j || st != 200)
		return map_http_failure(res, 'IVPN session check');

	let svc = (type(j.service_status) == 'object') ? j.service_status : {};
	return {
		ok: true,
		is_active: (svc.is_active === false) ? false : true,
		active_until: (type(svc.active_until) == 'int' && svc.active_until > 0) ? svc.active_until : null
	};
}

function session_delete(ctx, token) {
	let res = post_json(ctx, SESSION_DELETE_URL, { session_token: token });
	if (res.status == 200 || res.status == 401)
		return { ok: true };
	return map_http_failure(res, 'IVPN sign-out');
}

function wg_set(ctx, token, pubkey, prev_pubkey) {
	let body = {
		session_token: token,
		public_key: pubkey
	};
	if (plain(prev_pubkey) && length(prev_pubkey))
		body.connected_public_key = prev_pubkey;

	let res = post_json(ctx, WG_SET_URL, body);
	let j = (type(res.json) == 'object') ? res.json : null;
	let st = j && type(j.status) == 'int' ? j.status : res.status;

	if (res.status == 401 || st == 601 || st == 70001)
		return fail('session_expired', 'IVPN session expired; sign in again');
	if (st == 70002)
		return fail('device_limit', clean_msg(j ? j.message : null, 'IVPN device limit reached'));
	if (st == 70004)
		return fail('account_inactive', clean_msg(j ? j.message : null, 'IVPN account is inactive or expired'));
	if (res.status != 200 || !j || st != 200)
		return map_http_failure(res, 'IVPN WireGuard key registration');

	let ip = j.ip_address;
	if (!plain(ip) || !length(ip))
		return fail('provider', 'IVPN returned no WireGuard tunnel IP address');
	return { ok: true, ip_address: ip };
}

return {
	fail,
	plain,
	account_id_of,
	session_new,
	session_status_api,
	session_delete,
	wg_set
};
