// Read the DDNS service list without returning passwords or token material.
'use strict';

import { cursor } from 'uci';

return {
	'milkflint.dynamic_dns': {
		get: {
			call: function() {
				const services = [];
				cursor().foreach('ddns', 'service', function(section) {
					const safe = {};
					for (let key in section) {
						if (key == 'password' || key == '.index')
							continue;
						const val = section[key];
						const t = type(val);
						if (t == 'string' || t == 'bool')
							safe[key] = val;
						else if (t == 'array')
							safe[key] = join(' ', val);
					}
					safe.password_set = !!section.password;
					push(services, safe);
				});
				return { services: services };
			}
		}
	}
};
