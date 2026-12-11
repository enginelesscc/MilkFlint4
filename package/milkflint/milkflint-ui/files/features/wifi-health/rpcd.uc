// Wi-Fi health status: 802.11r/k/v configuration, usteer running/neighbors,
// mesh11sd status/peers, and recent roaming/steering/disconnect/radar events.
'use strict';

import { access, popen, stat } from 'fs';
import { cursor } from 'uci';
import { connect } from 'ubus';

const DISK_LOG = '/root/milkflint-logs/wifi.log';
const RAM_LOG = '/tmp/milkflint-logs/wifi.log';

function run_lines(cmd) {
	const fd = popen(`${cmd} 2>/dev/null`, 'r');
	if (!fd)
		return [];
	const text = fd.read('all') ?? '';
	fd.close();
	return filter(split(text, '\n'), (l) => length(trim(l)) > 0);
}

function service_running(bus, name) {
	const svc = bus?.call('service', 'list', { name });
	for (let _, inst in svc?.[name]?.instances ?? {})
		if (inst?.running)
			return true;
	return false;
}

function wireless_ifaces() {
	const c = cursor();
	c.load('wireless');
	const out = [];
	c.foreach('wireless', 'wifi-iface', (s) => {
		if (s.mode && s.mode != 'ap')
			return;
		// device is a list on a Multi-Link (MLO) network (one access point on
		// several radios): sent as one string of names either way
		const device = (type(s.device) == 'array') ? join(' ', s.device) : s.device;
		push(out, {
			name: s['.name'],
			device: device ?? null,
			mlo: s.mlo == '1' || s.mlo == 'true' || s.mlo == 'on' || s.mlo == 'yes',
			ssid: s.ssid ?? '',
			disabled: s.disabled == '1' || s.disabled == 'true',
			ieee80211r: s.ieee80211r == '1' || s.ieee80211r == 'true',
			ieee80211k: s.ieee80211k == '1' || s.ieee80211k == 'true',
			bss_transition: s.bss_transition == '1' || s.bss_transition == 'true',
			mobility_domain: s.mobility_domain ?? null,
			ft_over_ds: s.ft_over_ds == '1' || s.ft_over_ds == 'true'
		});
	});
	return out;
}

function usteer_neighbors(bus) {
	const out = [];
	let data = null;
	try {
		data = bus?.call('usteer', 'remote_info', {});
	}
	catch (e) {
		data = null;
	}
	for (let key, info in data ?? {}) {
		if (type(info) != 'object')
			continue;
		const rrm = type(info.rrm_nr) == 'array' ? info.rrm_nr : [];
		let roams = null;
		if (type(info.roam_events) == 'object')
			roams = (info.roam_events.source ?? 0) + (info.roam_events.target ?? 0);
		else if (type(info.roam_events) == 'int')
			roams = info.roam_events;
		push(out, {
			bssid: info.bssid ?? rrm[0] ?? key,
			ssid: info.ssid ?? info.network ?? rrm[1] ?? null,
			freq: info.freq ?? info.frequency ?? null,
			signal: info.signal ?? info.rssi ?? null,
			load: info.load ?? null,
			roam_events: roams
		});
		if (length(out) >= 24)
			break;
	}
	return out;
}

function mesh_summary(bus) {
	const running = service_running(bus, 'mesh11sd');
	const c = cursor();
	c.load('mesh11sd');
	const auto_config = c.get('mesh11sd', 'setup', 'auto_config') == '1';
	const portal_detect = c.get('mesh11sd', 'setup', 'portal_detect') ?? '1';
	let st = null;
	try {
		st = bus?.call('mesh11sd', 'status', {});
	}
	catch (e) {
		st = null;
	}
	const peers = [];
	for (let list in [ st?.peers, st?.nodes, st?.mesh_nodes ]) {
		if (type(list) != 'array')
			continue;
		for (let n in list) {
			if (type(n) != 'object')
				continue;
			push(peers, {
				id: n.id ?? n.node_id ?? n.mac ?? n.hostname ?? '?',
				hostname: n.hostname ?? n.name ?? null,
				mac: n.mac ?? n.node_mac ?? null,
				signal: n.signal ?? n.rssi ?? null,
				metric: n.metric ?? n.airtime_metric ?? n.mpath_metric ?? null
			});
			if (length(peers) >= 24)
				break;
		}
		if (length(peers) > 0)
			break;
	}
	return {
		installed: access('/usr/sbin/mesh11sd', 'x') == true,
		running,
		auto_config,
		portal_detect,
		peers
	};
}

function is_relevant_event(line) {
	return match(
		line,
		/hostapd|usteer|mesh11sd|wpa_supplicant|AP-STA-|FT-|BSS-TM|WNM|RRM|deauthenticated|disassociated|RADAR|DFS|roam|steer|mt79/i
	) != null;
}

function read_events() {
	const c = cursor();
	c.load('milkflint');
	const persist = c.get('milkflint', 'logs', 'persist') == '1';
	const wifi_path = (persist && stat(DISK_LOG)) ? DISK_LOG : (stat(RAM_LOG) ? RAM_LOG : null);

	const combined = [];
	const seen = {};
	const add_line = (line, source) => {
		if (!is_relevant_event(line) || seen[line])
			return;
		seen[line] = true;
		push(combined, { raw: substr(line, 0, 400), source });
	};

	if (wifi_path) {
		for (let line in run_lines(`tail -n 120 ${wifi_path}`))
			add_line(line, 'wifi.log');
	}
	for (let line in run_lines('logread -l 300'))
		add_line(line, 'syslog');

	const max_events = 40;
	if (length(combined) > max_events)
		return slice(combined, length(combined) - max_events);
	return combined;
}

return {
	'milkflint.wifi_health': {
		status: {
			call: function() {
				const bus = connect();
				const usteer_running = service_running(bus, 'usteer');
				const neighbors = usteer_running ? usteer_neighbors(bus) : [];
				const mesh = mesh_summary(bus);
				bus?.disconnect();

				const events = read_events();
				return {
					wpad_full: access('/usr/sbin/wpad', 'x') == true,
					usteer_installed: access('/sbin/usteerd', 'x') == true || access('/etc/init.d/usteer', 'x') == true,
					usteer_running,
					ifaces: wireless_ifaces(),
					neighbors,
					mesh,
					events
				};
			}
		}
	}
};
