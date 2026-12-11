// Settings and a test delivery for optional ntfy event notifications.
'use strict';

import * as notify from '/usr/libexec/milkflint/notifications.uc';

return {
	'milkflint.notifications': {
		get: {
			call: function() {
				const c = notify.load();
				return { enabled: !!c.enabled, server: c.server, topic: c.topic, token_set: !!c.token,
					new_device: !!c.new_device, interface_down: !!c.interface_down };
			}
		},
		set: {
			args: { enabled: false, server: '', topic: '', token: '', token_set: false,
				new_device: false, interface_down: false },
			call: function(req) {
				const a = req.args, c = notify.load();
				if (type(a.enabled) != 'bool' || type(a.server) != 'string' || type(a.topic) != 'string' ||
				    type(a.new_device) != 'bool' || type(a.interface_down) != 'bool')
					return { error: 'invalid settings' };
				if (a.token_set) {
					if (type(a.token) != 'string' || match(a.token, /[\r\n]/))
						return { error: 'Access token contains an invalid line break.' };
					c.token = a.token;
				}
				c.enabled = a.enabled; c.server = trim(a.server); c.topic = trim(a.topic);
				c.new_device = a.new_device; c.interface_down = a.interface_down;
				if (c.enabled && !notify.valid(c))
					return { error: 'Enter a valid server URL, topic, and token without line breaks.' };
				if (!notify.save(c))
					return { error: 'Could not save notification settings.' };
				return { saved: true, token_set: !!c.token };
			}
		},
		test: {
			call: function() {
				const c = notify.load();
				if (!notify.valid(c) || !c.topic)
					return { error: 'Save a valid server URL and topic first.' };
				return notify.publish(c, 'MilkFlint notification test', 'Your ntfy connection is working.')
					? { sent: true } : { error: 'ntfy could not be reached. Check the URL, topic, token, and router DNS.' };
			}
		}
	}
};
