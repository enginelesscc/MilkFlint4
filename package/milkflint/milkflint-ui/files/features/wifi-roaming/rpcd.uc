// Roaming status: full wpad present?, usteer running?, FT-capable ifaces,
// and a best-effort neighbor list from usteer.
'use strict';

import { access, popen } from 'fs';
import { cursor } from 'uci';
import { connect } from 'ubus';

function usteer_running() {
	const bus = connect();
	const svc = bus?.call('service', 'list', { name: 'usteer' });
	bus?.disconnect();
	for (let name, inst in svc?.usteer?.instances ?? {})
		if (inst?.running)
			return true;
	return false;
}

function ft_ifaces() {
	const c = cursor();
	c.load('wireless');
	const out = [];
	c.foreach('wireless', 'wifi-iface', (s) => {
		if (s.mode && s.mode != 'ap')
			return;
		if (s.ieee80211r == '1' || s.ieee80211r == 'true')
			push(out, s['.name']);
	});
	return out;
}

function neighbors() {
	const out = [];
	const p = popen("ubus call usteer remote_info '{}' 2>/dev/null || true", 'r');
	if (!p)
		return out;
	const text = trim(p.read('all') ?? '');
	p.close();
	if (text == '')
		return out;
	let data;
	try {
		data = json(text);
	}
	catch (e) {
		return out;
	}
	// remote_info maps "<ip>#<iface>" → { bssid, freq, load, rrm_nr: [bssid, ssid, ...], ... }
	for (let key, info in data ?? {}) {
		if (type(info) != 'object')
			continue;
		const rrm = type(info.rrm_nr) == 'array' ? info.rrm_nr : [];
		push(out, {
			bssid: info.bssid ?? rrm[0] ?? key,
			ssid: info.ssid ?? info.network ?? rrm[1] ?? null,
			freq: info.freq ?? info.frequency ?? null,
			signal: info.signal ?? info.rssi ?? null
		});
		if (length(out) >= 24)
			break;
	}
	return out;
}

return {
	'milkflint.roaming': {
		status: {
			call: function() {
				return {
					wpadFull: access('/usr/sbin/wpad', 'x') == true,
					usteerRunning: usteer_running(),
					ftIfaces: ft_ifaces(),
					neighbors: neighbors()
				};
			}
		},
		reload: {
			call: function() {
				// wifi reload restarts hostapd with new FT/k/v; usteer picks up
				// neighbor reports after that. Best-effort: never fail the save.
				system('wifi reload >/dev/null 2>&1 || wifi >/dev/null 2>&1 || true');
				system('/etc/init.d/usteer restart >/dev/null 2>&1 || true');
				return { reloaded: true };
			}
		}
	}
};
