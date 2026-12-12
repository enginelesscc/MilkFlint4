// Mesh status: wrap mesh11sd's JSON status for the MilkFlint mesh page,
// plus a safe reload after UCI changes to mesh11sd.setup.
'use strict';

import { access } from 'fs';
import { mesh_status, mesh_peers } from '/usr/libexec/milkflint/mesh-status.uc';
import { cursor } from 'uci';
import { connect } from 'ubus';

function mesh11sd_running(bus) {
	const svc = bus?.call('service', 'list', { name: 'mesh11sd' });
	for (let name, inst in svc?.mesh11sd?.instances ?? {})
		if (inst?.running)
			return true;
	return false;
}

function local_role(st) {
	const c = cursor();
	c.load('mesh11sd');
	const portal = c.get('mesh11sd', 'setup', 'portal_detect') ?? '1';
	const auto = c.get('mesh11sd', 'setup', 'auto_config') ?? '0';
	const code = st?.setup?.node_type
		?? st?.this_node?.portal_type
		?? st?.portal_type
		?? st?.get_portal_type
		?? st?.node_type
		?? null;
	return {
		portalDetect: portal,
		autoConfig: auto,
		portalType: code,
		hostname: st?.this_node?.hostname ?? st?.hostname ?? null,
		meshId: c.get('mesh11sd', 'setup', 'auto_mesh_id') ?? null
	};
}

return {
	'milkflint.mesh': {
		status: {
			call: function() {
				const installed = access('/usr/sbin/mesh11sd', 'x') == true
					|| access('/etc/init.d/mesh11sd', 'x') == true;
				const bus = connect();
				const running = installed && mesh11sd_running(bus);
				const st = running ? mesh_status(bus) : null;
				bus?.disconnect();
				return {
					installed,
					running,
					enabled: installed && system('/etc/init.d/mesh11sd enabled') == 0,
					local: local_role(st),
					peers: mesh_peers(st)
				};
			}
		},
		reload: {
			call: function() {
				return { reloaded: system('/usr/libexec/milkflint/mesh-sync >/dev/null 2>&1') == 0 };
			}
		}
	}
};
