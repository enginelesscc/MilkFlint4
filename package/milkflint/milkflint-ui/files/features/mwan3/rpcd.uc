// rpcd plugin for "mwan3": Multi-WAN service status and safe init.d control.
'use strict';

import { glob, stat } from 'fs';
import { connect } from 'ubus';

const INIT = '/etc/init.d/mwan3';
const OPS = [ 'enable', 'disable', 'start', 'stop', 'restart' ];

function service_state() {
	const installed = stat(INIT) != null;
	const enabled = length(glob('/etc/rc.d/S*mwan3') ?? []) > 0;
	let running = false;
	const bus = connect();
	if (bus) {
		const res = bus.call('service', 'list', { name: 'mwan3' });
		const insts = res?.mwan3?.instances;
		if (type(insts) == 'object') {
			for (let k, v in insts) {
				if (v?.running) {
					running = true;
					break;
				}
			}
		}
		bus.disconnect();
	}
	return { installed, enabled, running };
}

function control(req) {
	const action = req.args?.action;
	if (type(action) != 'string' || index(OPS, action) < 0)
		return { ok: false, error: 'Invalid mwan3 control action.' };
	if (stat(INIT) == null)
		return { ok: false, error: 'mwan3 is not installed on this firmware.' };
	let rc = 0;
	if (action == 'enable') {
		rc = system([ INIT, 'enable' ]);
		if (rc == 0)
			rc = system([ INIT, 'start' ]);
	}
	else if (action == 'disable') {
		system([ INIT, 'stop' ]);
		rc = system([ INIT, 'disable' ]);
	}
	else {
		rc = system([ INIT, action ]);
	}
	return rc == 0
		? { ok: true }
		: { ok: false, error: `mwan3 ${action} exited with code ${rc}.` };
}

return {
	'milkflint.mwan3': {
		service: {
			call: service_state
		},
		control: {
			args: { action: '' },
			call: control
		}
	}
};
