// rpcd plugin for the "backup-reset" feature: factory reset. It answers
// first, then erases the settings overlay and restarts (firstboot -r).
'use strict';

import { stat, unlink, popen } from 'fs';

const BACKUP = '/tmp/milkflint-restore.tar.gz';
const MAX_BACKUP_SIZE = 33554432;

function restore() {
	const st = stat(BACKUP);
	if (!st || st.size <= 0)
		return { error: 'Choose a configuration backup before restoring.' };
	if (st.size > MAX_BACKUP_SIZE)
		return { error: 'The backup is larger than 32 MB. Choose a smaller configuration backup.' };

	const fd = popen(`/sbin/sysupgrade -r ${BACKUP} 2>&1`, 'r');
	if (!fd)
		return { error: 'Could not start OpenWrt’s configuration restore command.' };
	const output = fd.read('all');
	const code = fd.close();
	if (code != 0) {
		unlink(BACKUP);
		return { error: trim(output) || 'OpenWrt could not restore this archive.' };
	}

	unlink(BACKUP);
	system('(sleep 2; /sbin/reboot) > /dev/null 2>&1 &');
	return { scheduled: true };
}

return {
	'milkflint.maintenance': {
		restore: {
			call: function() {
				return restore();
			}
		},
		factory_reset: {
			call: function() {
				system('(sleep 2; /sbin/firstboot -r -y) > /dev/null 2>&1 &');
				return { scheduled: true };
			}
		}
	}
};
