// rpcd plugin for the "lcd-setup" feature: reports the upstream DRM panel and service status.
'use strict';

import { stat } from 'fs';
import { connect } from 'ubus';

function lcd_status() {
	const display_present = stat('/dev/dri/card0') != null;
	let service_running = false;
	const bus = connect();
	if (bus) {
		const svc = bus.call('service', 'list', { name: 'glinet-panel-ui' });
		for (let n, inst in svc?.['glinet-panel-ui']?.instances ?? {}) {
			if (inst?.running == true) {
				service_running = true;
				break;
			}
		}
		bus.disconnect();
	}
	return { display_present, service_running };
}

return {
	'milkflint.lcd': {
		status: { call: lcd_status }
	}
};
