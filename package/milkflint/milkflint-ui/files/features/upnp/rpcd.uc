// rpcd plugin for the "upnp" feature: the port mappings devices have opened
// through UPnP / NAT-PMP (miniupnpd's lease file), and clearing them.
'use strict';

import { access, readfile, unlink } from 'fs';
import { cursor } from 'uci';

function lease_file() {
	return cursor().get('upnpd', 'config', 'upnp_lease_file') ?? '/var/run/miniupnpd.leases';
}

function lease_file6() {
	return cursor().get('upnpd', 'config', 'upnp_lease_file6') ?? '/var/run/miniupnpd.leases6';
}

return {
	'milkflint.upnp': {
		mappings: {
			call: function() {
				const out = [];
				// PROTO:EXT_PORT:INT_IP:INT_PORT:EXPIRES:DESCRIPTION
				for (let line in split(readfile(lease_file()) ?? '', '\n')) {
					const f = split(line, ':', 6);
					if (length(f) < 6)
						continue;
					const expires = +f[4];
					// seconds left by the router's clock; null: the mapping never expires
					const remaining = (expires > 0) ? ((expires > time()) ? expires - time() : 0) : null;
					push(out, { family: 'ipv4', proto: f[0], ext_port: +f[1], int_addr: f[2], int_port: +f[3], remaining, description: f[5] });
				}
				// IPv6 pinholes have their own lease format:
				// PROTO;INTERNAL_ADDRESS;INTERNAL_PORT;REMOTE_ADDRESS;REMOTE_PORT;UID;EXPIRES;DESCRIPTION
				for (let line in split(readfile(lease_file6()) ?? '', '\n')) {
					const trimmed = trim(line);
					if (trimmed == '')
						continue;
					const f = split(trimmed, ';', 8);
					if (length(f) < 8)
						continue;
					const proto = f[0] == '6' ? 'TCP' : f[0] == '17' ? 'UDP' : uc(f[0]);
					const expires = +f[6];
					const remaining = (expires > 0) ? ((expires > time()) ? expires - time() : 0) : null;
					push(out, {
						family: 'ipv6', proto, ext_port: +f[4], int_addr: f[1], int_port: +f[2],
						remote_addr: f[3], uid: +f[5], remaining, description: f[7]
					});
				}
				const running = system('pidof miniupnpd >/dev/null 2>&1') == 0;
				return { mappings: running ? out : [], running };
			}
		},
		// The WAN hotplug script also checks whether the service is enabled.
		sync: {
			call: function() {
				const enabled = cursor().get('upnpd', 'config', 'enabled');
				if (enabled == null)
					return { ok: false };
				const rc = enabled == '1'
					? system('/etc/init.d/miniupnpd enable && /etc/init.d/miniupnpd reload')
					: system('/etc/init.d/miniupnpd disable && /etc/init.d/miniupnpd stop');
				return { ok: rc == 0 };
			}
		},
		// Stopping miniupnpd flushes its firewall chains, but it restores every
		// mapping in the lease file when it starts, so remove that in between.
		clear: {
			call: function() {
				const on = cursor().get('upnpd', 'config', 'enabled') == '1';
				if (system('/etc/init.d/miniupnpd stop >/dev/null 2>&1') != 0 &&
				    system('/etc/init.d/miniupnpd running >/dev/null 2>&1') == 0)
					return { cleared: false };
				let cleared = true;
				for (let file in [lease_file(), lease_file6()])
					if (access(file) && !unlink(file))
						cleared = false;
				if (on && system('/etc/init.d/miniupnpd start >/dev/null 2>&1') != 0)
					return { cleared, restart_failed: true };
				return { cleared };
			}
		}
	}
};
