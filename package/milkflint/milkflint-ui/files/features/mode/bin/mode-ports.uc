'use strict';

import { readfile } from 'fs';

// Access point mode removes the WAN device, but saves the port for the return to router mode.
export function wan_port(c) {
	let dev = c.get('network', 'wan', 'device') ?? c.get('milkflint_router', 'mode', 'port');
	if (dev == null) {
		try {
			dev = json(readfile('/etc/board.json') ?? '{}')?.network?.wan?.device;
		}
		catch (e) {
			return null;
		}
	}
	// A provider VLAN may have a custom name instead of a port.VID name.
	let parent = dev;
	c.foreach('network', 'device', (s) => {
		if (s.name == dev && s.type == '8021q')
			parent = s.ifname;
	});
	const port = type(parent) == 'string' ? match(parent, /^([A-Za-z0-9_-]+)(\.[0-9]+)*$/)?.[1] : null;
	return port != c.get('network', 'lan', 'device') ? port : null;
}

export function wan_queues(c, port) {
	const device = c.get('network', 'wan', 'device');
	const pppoe = c.get('network', 'wan', 'proto') == 'pppoe';
	const queues = [];
	c.foreach('sqm', 'queue', (q) => {
		if (q.enabled != '1' || !q.interface)
			return;
		if (q.interface == port || q.interface == device ||
		    (pppoe && q.interface == 'pppoe-wan'))
			push(queues, q['.name']);
	});
	return queues;
}
