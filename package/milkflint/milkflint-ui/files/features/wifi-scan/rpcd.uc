// rpcd plugin for the "wifi-scan" feature: start a scan of nearby Wi-Fi
// networks, and read what the last one found. The scan itself runs in the
// background (/usr/libexec/milkflint/wifi-scan), since it takes seconds and
// rpcd answers one call at a time; it writes its results to STATE.
//
// Callers pass access-point ifnames (not phy names): on MT7996 multi-radio
// the bands share one phy, so a phy list would scan the wrong interfaces.
'use strict';

import { mkdir, readfile, rename, writefile } from 'fs';

const STATE = '/tmp/milkflint/wifi-scan.json';
// a scan that hasn't finished by then died (wifi-scan allows ~90 s for three
// sequential bands plus busy retries)
const STALE_S = 120;

function state() {
	try {
		return json(readfile(STATE) ?? 'null');
	}
	catch (e) {
		return null;
	}
}

function running(s) {
	return s?.state == 'running' && time() - s.started < STALE_S;
}

function valid_iface(name) {
	return type(name) == 'string'
		&& match(name, /^[A-Za-z0-9][A-Za-z0-9._-]{0,14}$/)
		&& readfile(`/sys/class/net/${name}/phy80211/name`) != null;
}

return {
	'milkflint.wifiscan': {
		// scan these access points, one band after another; their devices
		// hear nothing from them for the second or few each scan takes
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
				if (running(state()))
					return { error: 'busy' };
				// Radar scan takes the 5 GHz radio down into monitor mode; do
				// not start a nearby scan on the same wiphy until it finishes.
				try {
					const radar = json(readfile('/tmp/milkflint/radar-scan.json') ?? 'null');
					if ((radar?.state == 'starting' || radar?.state == 'running') &&
					    type(radar.pid) == 'int' &&
					    index(readfile(`/proc/${radar.pid}/cmdline`) ?? '', 'radar-scan') >= 0)
						return { error: 'radar-busy' };
				}
				catch (e) {}
				mkdir('/tmp/milkflint');
				writefile(`${STATE}.tmp`, sprintf('%J', { state: 'running', started: time(), ifaces: unique }));
				rename(`${STATE}.tmp`, STATE);
				system(`/usr/libexec/milkflint/wifi-scan ${join(' ', unique)} > /dev/null 2>&1 &`);
				return { started: true };
			}
		},
		// the last scan (state none, running, done or failed) and the router's clock
		results: {
			call: function() {
				const s = state() ?? { state: 'none' };
				if (s.state == 'running' && !running(s))
					s.state = 'failed';
				s.now = time();
				return s;
			}
		}
	}
};
