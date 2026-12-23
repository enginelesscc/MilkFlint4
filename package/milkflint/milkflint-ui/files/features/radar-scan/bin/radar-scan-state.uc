// Nearby and radar scans share a radio. Keep it reserved until the
// watchdog finishes restoring Wi-Fi, even if the worker has exited.
'use strict';

import { readfile, rename, writefile } from 'fs';

const STATE = '/tmp/milkflint/radar-scan.json';

export function scan_state() {
	try {
		return json(readfile(STATE) ?? 'null');
	}
	catch (e) {
		return null;
	}
}

export function save_scan(state) {
	const text = sprintf('%J', state);
	return writefile(STATE + '.tmp', text) == length(text) && rename(STATE + '.tmp', STATE);
}

function has_command(pid, command) {
	if (type(pid) != 'int' || pid <= 0)
		return false;
	return command in split(readfile(`/proc/${pid}/cmdline`) ?? '', '\x00');
}

export function worker_alive(pid) {
	return has_command(pid, '/usr/libexec/milkflint/radar-scan');
}

export function recovering(pid) {
	const watch = split(trim(readfile('/tmp/milkflint/radar-scan-watchdog') ?? ''), ' ');
	return type(pid) == 'int' && +watch[0] == pid &&
		has_command(+watch[1], '/usr/libexec/milkflint/radar-scan-watchdog');
}

export function scan_busy(s) {
	if (s?.state != 'starting' && s?.state != 'running')
		return false;
	if (s.pid != null)
		return worker_alive(s.pid) || recovering(s.pid);
	const age = time() - s.started;
	return s.state == 'starting' && type(s.started) == 'int' && age >= 0 && age < 10;
}

// Allow 90 seconds to scan nearby networks, plus retries.
export function nearby_busy(s) {
	if (s?.state != 'running' || type(s.started) != 'int')
		return false;
	const elapsed = time() - s.started;
	return elapsed >= 0 && elapsed < 120;
}
