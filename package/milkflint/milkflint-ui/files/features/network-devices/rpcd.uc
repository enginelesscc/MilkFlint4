// rpcd plugin for "network-devices": safe interface up / down / renew / restart actions via netifd ubus.
'use strict';

import { connect } from 'ubus';

const OPS = [ 'up', 'down', 'renew', 'restart' ];

function iface_ok(name) {
	return type(name) == 'string' && match(name, /^[a-zA-Z0-9_.-]{1,32}$/) != null;
}

function action(req) {
	const a = req.args ?? {};
	const name = a.name;
	const op = a.op;
	if (!iface_ok(name))
		return { ok: false, error: 'Invalid interface name.' };
	if (type(op) != 'string' || index(OPS, op) < 0)
		return { ok: false, error: 'Invalid interface action.' };
	if (name == 'loopback' && op == 'down')
		return { ok: false, error: 'Refusing to bring down loopback.' };
	const bus = connect();
	if (!bus)
		return { ok: false, error: 'Could not connect to ubus.' };
	const obj = `network.interface.${name}`;
	let ok = false;
	if (op == 'restart') {
		bus.call(obj, 'down', {});
		ok = bus.call(obj, 'up', {}) != null || bus.error() == null;
	}
	else {
		ok = bus.call(obj, op, {}) != null || bus.error() == null;
	}
	bus.disconnect();
	return ok ? { ok: true } : { ok: false, error: `Interface ${name} did not accept "${op}".` };
}

return {
	'milkflint.netiface': {
		action: {
			args: { name: '', op: '' },
			call: action
		}
	}
};
