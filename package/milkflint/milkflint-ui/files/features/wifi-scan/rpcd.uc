// Scan by interface name. The MT7996 shares one phy across bands.
// The worker runs in the background so rpcd can keep answering requests.
'use strict';

import { mkdir, readfile, rename, writefile } from 'fs';
import { scan_state, scan_busy, nearby_busy } from '/usr/libexec/milkflint/radar-scan-state.uc';

const STATE = '/tmp/milkflint/wifi-scan.json';

function state() {
	try {
		return json(readfile(STATE) ?? 'null');
	}
	catch (e) {
		return null;
	}
}

function save_state(s) {
	const text = sprintf('%J', s);
	return writefile(`${STATE}.tmp`, text) == length(text) && rename(`${STATE}.tmp`, STATE);
}

function valid_iface(name) {
	return type(name) == 'string'
		&& match(name, /^[A-Za-z0-9][A-Za-z0-9._-]{0,14}$/)
		&& readfile(`/sys/class/net/${name}/phy80211/name`) != null;
}

return {
	'milkflint.wifiscan': {
		start: {
			args: { ifaces: [] },
			call: function(req) {
				const ifaces = req.args.ifaces;
				if (type(ifaces) != 'array' || !length(ifaces) || length(ifaces) > 8)
					return { error: 'invalid ifaces' };
				const unique = [];
				for (let name in ifaces) {
					if (!valid_iface(name))
						return { error: 'invalid iface' };
					if (index(unique, name) < 0)
						push(unique, name);
				}
				if (nearby_busy(state()))
					return { error: 'busy' };
				if (scan_busy(scan_state()))
					return { error: 'radar-busy' };
				mkdir('/tmp/milkflint');
				// Reserve the shared radio before starting the worker.
				const pending = { state: 'running', started: time(), ifaces: unique };
				if (!save_state(pending))
					return { error: 'save failed' };
				if (system([ 'start-stop-daemon', '-S', '-b', '-x', '/usr/libexec/milkflint/wifi-scan', '--', ...unique ]) != 0) {
					save_state({ ...pending, state: 'failed' });
					return { error: 'start failed' };
				}
				return { started: true };
			}
		},
		// the last scan (state none, running, done or failed) and the router's clock
		results: {
			call: function() {
				const s = state() ?? { state: 'none' };
				if (s.state == 'running' && !nearby_busy(s))
					s.state = 'failed';
				s.now = time();
				return s;
			}
		}
	}
};
