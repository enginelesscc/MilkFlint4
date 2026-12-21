'use strict';

import { writefile, rename, unlink } from 'fs';

// A failed or short write must leave the previous snapshot intact.
export function save_snapshot(path, payload) {
	const tmp = path + '.tmp';
	if (writefile(tmp, payload) != length(payload) || !rename(tmp, path))
		unlink(tmp);
};
