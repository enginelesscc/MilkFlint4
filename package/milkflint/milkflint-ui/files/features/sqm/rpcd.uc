'use strict';

return {
	'milkflint.sqm': {
		sync: {
			call: function() {
				return { ok: system('/usr/libexec/milkflint/sqm-sync >/dev/null 2>&1') == 0 };
			}
		}
	}
};
