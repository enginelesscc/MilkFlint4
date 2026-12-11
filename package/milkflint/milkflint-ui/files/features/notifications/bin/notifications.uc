// ntfy delivery for the Notifications page and the DHCP/iface hotplug hooks.
'use strict';

import { chmod, mkdir, mkdtemp, open, readfile, rename, rmdir, unlink } from 'fs';

export const CONFIG = '/etc/milkflint/notifications.json';

export function defaults() {
	return { enabled: false, server: 'https://ntfy.sh', topic: '', token: '', new_device: true, interface_down: true };
};

export function load() {
	let saved;
	try { saved = json(readfile(CONFIG) ?? 'null'); }
	catch (e) { saved = null; }
	return { ...defaults(), ...(type(saved) == 'object' ? saved : {}) };
};

export function valid(c) {
	return type(c.server) == 'string' &&
		match(c.server, /^https?:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/[A-Za-z0-9._~!$&'()*+,;=:@%-]*)?$/) &&
		type(c.topic) == 'string' && (!c.enabled || match(c.topic, /^[A-Za-z0-9_-]{1,128}$/)) &&
		type(c.token) == 'string' && !match(c.token, /[\r\n]/);
};

export function save(c) {
	if (!valid(c))
		return false;
	mkdir('/etc/milkflint');
	const dir = mkdtemp('/etc/milkflint/.notifications.XXXXXX');
	if (!dir || !chmod(dir, 0o700))
		return false;
	const tmp = `${dir}/settings.json`;
	const f = open(tmp, 'w', 0o600);
	if (!f) {
		rmdir(dir);
		return false;
	}
	f.write(sprintf('%J\n', c));
	f.close();
	const saved = rename(tmp, CONFIG);
	unlink(tmp);
	rmdir(dir);
	return saved;
};

function quote(s) {
	return `"${replace(replace(replace(s, /\\/g, '\\\\'), /"/g, '\\"'), /[\r\n]/g, '')}"`;
}

// curl reads the authorization header from a root-only temporary config file,
// keeping bearer tokens out of process arguments and logs.
export function publish(c, title, body) {
	if (!valid(c) || !c.server || !match(c.topic, /^[A-Za-z0-9_-]{1,128}$/))
		return false;
	const dir = mkdtemp('/tmp/milkflint-notifications.XXXXXX');
	if (!dir || !chmod(dir, 0o700))
		return false;
	const config = `${dir}/request.curl`;
	const data = `${dir}/request.body`;
	const server = replace(c.server, /\/+$/, '');
	const targetUrl = server + '/' + c.topic;
	const lines = [
		'url = ' + quote(targetUrl),
		'request = "POST"',
		'header = ' + quote('Title: ' + title)
	];
	if (c.token)
		push(lines, 'header = ' + quote('Authorization: Bearer ' + c.token));
	const cf = open(config, 'w', 0o600);
	const bf = open(data, 'w', 0o600);
	if (!cf || !bf) {
		cf?.close(); bf?.close(); unlink(config); unlink(data); rmdir(dir);
		return false;
	}
	cf.write(join('\n', lines) + '\n'); cf.close();
	bf.write(body); bf.close();
	const rc = system([ 'curl', '--silent', '--show-error', '--fail', '--connect-timeout', '4', '--max-time', '8', '--config', config, '--data-binary', `@${data}` ]);
	unlink(config); unlink(data); rmdir(dir);
	return rc == 0;
};

export function event_enabled(c, event) {
	return c.enabled && (event == 'new-device' ? c.new_device : event == 'interface-down' ? c.interface_down : false);
};
