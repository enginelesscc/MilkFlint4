#!/bin/sh
# Exercise the router helpers with in-memory settings. No live services are needed.
set -eu
cd "$(dirname "$0")/../../../package/milkflint/milkflint-ui/files/features"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

cat > "$tmp/status.uc" <<'UCODE'
let writes = 0, devices = {};
function load_store() { return devices; }
function save_store(next) { writes++; devices = next; }
UCODE
{
	sed -n '/^const RETAIN =/,/^const MAX_BYTES =/p; /^const mac_ok =/p; /^function list_of(/,/^}/p; /^function sync(/,/^}/p' clients/rpcd.uc
	sed -n '/^function num(/,/^}/p' lan/rpcd.uc
	sed -n '/^function measurement(/,$p' mesh/bin/mesh-status.uc | sed 's/^export //'
} >> "$tmp/status.uc"
cat >> "$tmp/status.uc" <<'UCODE'
const mac = '00:11:22:33:44:55';
const req = { args: { seen: [ mac ] } };
assert(sync(req).devices[0].mac == mac && writes == 1);
assert(length(sync(req).devices) == 1 && writes == 1);
devices[mac] = { first_seen: time() - 70, last_seen: time() - 65 };
assert(sync(req).devices[0].first_seen <= time() - 70 && writes == 2);
devices[mac] = { first_seen: time() + 120, last_seen: time() + 120 };
assert(sync(req).devices[0].first_seen <= time() && writes == 3);
devices[mac].last_seen = time() - RETAIN - 1;
assert(!length(sync({ args: { seen: [] } }).devices) && writes == 4);
assert(num(null) === null && num('  ') === null && num('0') === 0 && num(' 123\n') === 123);
assert(mesh_peers({ nodes: [ { id: 12 } ] })[0].id === '12');
assert(mesh_peers({ interfaces: { mesh0: { peers: [ { dst: 34 } ] } } })[0].id === '34');
UCODE
ucode "$tmp/status.uc"

cat > "$tmp/mode.uc" <<'UCODE'
const DIR = '/fixture', COPY = DIR + '/before';
const SAVED = 'milkflint_router';
const db = {
	network: {
		lan: { '.type': 'interface', device: 'br-lan', proto: 'static', ipaddr: '192.168.1.1/24' },
		bridge: { '.type': 'device', name: 'br-lan', ports: [ 'lan3' ] },
		isp: { '.type': 'device', type: '8021q', name: 'isp', ifname: 'lan2', vid: '100' },
		wan: { '.type': 'interface', proto: 'pppoe', device: 'isp' },
		wan6: { '.type': 'interface', proto: 'dhcpv6', device: '@wan' }
	},
	sqm: {
		internet: { '.type': 'queue', enabled: '1', interface: 'pppoe-wan' },
		tag: { '.type': 'queue', enabled: '1', interface: 'isp' },
		vpn: { '.type': 'queue', enabled: '1', interface: 'wg_out' },
		guest: { '.type': 'queue', enabled: '1', interface: 'br-guest' },
		iptv: { '.type': 'queue', enabled: '1', interface: 'lan2.222' },
		disabled: { '.type': 'queue', enabled: '0', interface: 'lan2' }
	},
	firewall: { defaults: { '.type': 'defaults', flow_offloading_hw: '1' } },
	dhcp: { lan: { '.type': 'dhcp', ignore: '0' } },
	milkflint: {}, milkflint_router: {}, wireless: {}, upnpd: {}
};
const c = {
	get: (cfg, s, k) => db[cfg][s]?.[k ?? '.type'],
	get_all: (cfg, s) => db[cfg][s],
	foreach: (cfg, t, cb) => {
		for (let s, opts in db[cfg])
			if (opts['.type'] == t)
				cb({ ...opts, '.name': s });
	},
	set: (cfg, s, k, v) => {
		if (v == null) db[cfg][s] = { '.type': k };
		else db[cfg][s][k] = type(v) == 'array' ? [...v] : v;
	},
	'delete': (cfg, s, k) => {
		if (k == null) delete db[cfg][s];
		else if (db[cfg][s]) delete db[cfg][s][k];
	},
	commit: () => true
};
function cursor() { return c; }
let missing = null, removed = [], applied = 0, protected_file = false;
function chmod(path, mode) { protected_file = path == '/etc/config/' + SAVED && mode == 0o600; return protected_file; }
function access(path) { return path == COPY + '/upnpd.absent' || (!match(path, /[.]absent$/) && path != missing); }
function unlink(path) { push(removed, path); return true; }
function apply() { applied++; }
function readfile(path) {
	if (path == '/etc/board.json') return '{"network":{"wan":{"device":"wan"}}}';
	if (path == '/proc/25/cmdline') return '/usr/bin/ucode\x00/usr/libexec/milkflint/mode-switch\x00';
	if (path == '/proc/51/cmdline') return '/bin/sh\x00/usr/libexec/milkflint/mode-switch-watchdog\x0042\x00';
	if (path == DIR + '/mode-watchdog') return '42 51\n';
	return null;
}
function mkdir() { return true; }
let fail = true, complete = false;
function fake_command(args) { return args[0] == 'cp' && fail ? 1 : 0; }
function writefile(path, text) { complete = path == COPY + '/.complete'; return length(text); }
UCODE
{
	sed -n '/^export function wan_port/,$p' mode/bin/mode-ports.uc | sed 's/^export //'
	sed -n '/^const CONFIGS =/p; /^const LAN_ADDRESSING =/p; /^const as_list =/p; /^function device_section(/,/^function services_on(/p; /^function copy_configs(/,/^}/p; /^function put_back(/,/^}/p' mode/bin/mode-switch |
		sed -e '/^function services_on(/d' -e 's/system(/fake_command(/g'
	sed -n '/^function alive(/,/^}/p; /^function switching(/,/^}/p' mode/rpcd.uc
} >> "$tmp/mode.uc"
cat >> "$tmp/mode.uc" <<'UCODE'
assert(switching({ state: 'switching', started: time() }));
assert(!switching({ state: 'switching', started: time() - 11 }));
assert(!switching({ state: 'switching', started: time() + 100 }));
assert(switching({ state: 'switching', pid: 25 }));
assert(switching({ state: 'switching', pid: 42 }));
assert(!switching({ state: 'switching', pid: 43 }));
assert(!switching({ state: 'done', pid: 25 }));
assert(!copy_configs() && !complete);
assert(!put_back() && applied == 1 && join(' ', removed) == '/etc/config/upnpd');
fail = false;
assert(copy_configs() && complete);
assert(put_back() && applied == 2);
assert(wan_port(c) == 'lan2');
assert(to_ap({ proto: 'dhcp', bridge_offload: true }) == null && protected_file);
assert(wan_port(c) == 'lan2' && join(' ', db.network.bridge.ports) == 'lan3 lan2');
assert(db.sqm.internet.enabled == '0' && db.sqm.tag.enabled == '0');
assert(db.sqm.vpn.enabled == '1' && db.sqm.guest.enabled == '1' && db.sqm.iptv.enabled == '1');
assert(db.firewall.defaults.flow_offloading_bridge == '1');
assert(to_router() == null);
assert(join(' ', db.network.bridge.ports) == 'lan3' && db.network.wan.device == 'isp');
assert(db.sqm.internet.enabled == '1' && db.sqm.tag.enabled == '1' && db.sqm.disabled.enabled == '0');
assert(db.firewall.defaults.flow_offloading_hw == '0' && db.firewall.defaults.flow_offloading_bridge == null);
db.network.wan.device = 'sfp.300';
db.network.wan.proto = 'dhcp';
assert(wan_port(c) == 'sfp' && !length(wan_queues(c, 'sfp')));
db.firewall.defaults.flow_offloading_hw = '1';
assert(to_ap({ proto: 'dhcp' }) == null && to_router() == null);
assert(db.firewall.defaults.flow_offloading_hw == '1');
db.network.wan.device = 'br-lan';
assert(wan_port(c) == null);
delete db.network.wan.device;
assert(wan_port(c) == 'wan');
missing = '/etc/config/' + SAVED;
writefile = () => null;
assert(to_ap({ proto: 'dhcp' }) == 'backup failed');
missing = null;
const protect = chmod;
chmod = () => false;
assert(to_ap({ proto: 'dhcp' }) == 'backup failed');
chmod = protect;
c.commit = () => false;
assert(to_ap({ proto: 'dhcp' }) == 'save failed');
assert(to_router() == 'save failed');
UCODE
ucode "$tmp/mode.uc"
echo "Client history, LAN, mesh and mode switch checks passed"

# A damaged store must never be treated as a fresh installation.
cat > "$tmp/profiles.uc" <<'UCODE'
let file = null;
const PROFILES = 'test.json', MAX_PROFILES = 32;
function access(path) { return file != null; }
function readfile(path) { return file; }
UCODE
sed -n '/^function is_key(/,/^}/p; /^function read_json(/,/^function save_profiles(/p' vpn/rpcd.uc |
	sed '/^function save_profiles(/d' >> "$tmp/profiles.uc"
cat >> "$tmp/profiles.uc" <<'UCODE'
assert(length(load_profiles().profiles) == 0);
file = '{';
assert(load_profiles().error == 'read');
file = '{"profiles":[{"id":"one","name":"Server"}]}';
assert(load_profiles().active == 'one');
file = '{"profiles":[{"id":"one","name":"Server"},{"id":"one","name":"Duplicate"}]}';
assert(load_profiles().error == 'read');
file = '{"profiles":[{}]}';
assert(load_profiles().error == 'read');
UCODE
ucode "$tmp/profiles.uc"
echo "VPN profile store checks passed"
