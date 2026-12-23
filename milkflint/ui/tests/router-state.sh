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
		guest: { '.type': 'interface', proto: 'static' },
		lab: { '.type': 'interface', proto: 'static' },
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
	dhcp: {
		lan: { '.type': 'dhcp', ignore: '0' },
		visitors: { '.type': 'dhcp', interface: 'guest', ra: 'server', leasetime: '1h' },
		lab: { '.type': 'dhcp', ignore: '0', dhcpv6: 'server' },
		ignored: { '.type': 'dhcp', interface: 'guest', ignore: '1' },
		wan6: { '.type': 'dhcp', master: '1', ra: 'relay' }
	},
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
assert(db.dhcp.visitors.ignore == '1' && db.dhcp.visitors.ra == 'disabled');
assert(db.dhcp.lab.ignore == '1' && db.dhcp.lab.dhcpv6 == 'disabled');
assert(db.dhcp.ignored.ra == null && db.dhcp.wan6.ra == 'relay');
db.dhcp.visitors.leasetime = '2h';
delete db.network.lab;
assert(to_router() == null);
assert(db.dhcp.visitors.ignore == null && db.dhcp.visitors.ra == 'server' && db.dhcp.visitors.ndp == null);
assert(db.dhcp.visitors.leasetime == '2h' && db.dhcp.lab.ignore == '1');
assert(db.milkflint_router.pool_visitors == null && db.milkflint_router.pool_lab == null);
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

cat > "$tmp/save.uc" <<'UCODE'
const DIR = '/etc/milkflint', PROFILES = 'test.json', MAX_BYTES = 131072;
let short = false, private_file = false, installed = 0, removed = 0, allowed = true;
function mkdir() {}
function mkdtemp() { return 'private'; }
function rmdir() {}
function writefile(path, text) { return length(text) - (short ? 1 : 0); }
function chmod(path, mode) { private_file = mode == 0o600; return allowed; }
function rename(tmp, file) {
	if (file == PROFILES) assert(private_file);
	installed++;
	return true;
}
function unlink(path) { removed++; }
UCODE
sed -n '/^function save_profiles(/,/^}/p' vpn/rpcd.uc >> "$tmp/save.uc"
sed -n '/^export function save_snapshot(/,/^};/p' data-statistics/bin/history.uc | sed 's/^export //' >> "$tmp/save.uc"
cat >> "$tmp/save.uc" <<'UCODE'
assert(save_profiles(null, []) == null && installed == 1);
allowed = false;
assert(save_profiles(null, []).error == 'write' && installed == 1 && removed == 1);
allowed = true;
short = true;
assert(save_profiles(null, []).error == 'write' && installed == 1 && removed == 2);
save_snapshot('history', 'data');
assert(installed == 1 && removed == 3);
short = false;
save_snapshot('history', 'data');
assert(installed == 2);
UCODE
ucode "$tmp/save.uc"

sed -n '/^function connection(/,/^}/p' notifications/rpcd.uc > "$tmp/notification.uc"
cat >> "$tmp/notification.uc" <<'UCODE'
const c = { server: 'https://example.org', token: 'fixture', topic: 'old' };
const a = { server: c.server, topic: 'new', token: '', token_set: false };
assert(connection(c, a) == null && c.topic == 'new' && c.token == 'fixture');
a.server = 'https://different.example.org';
assert(connection(c, a).error && c.server != a.server);
a.token_set = true;
a.token = 'line\nbreak';
assert(connection(c, a).error && c.token == 'fixture');
a.token = '';
assert(connection(c, a) == null && c.server == a.server && c.token == '');
UCODE
ucode "$tmp/notification.uc"

cat > "$tmp/neighbors.uc" <<'UCODE'
let entries = [
	{ dev: 'wifi', master: 'br-lan', lladdr: 'AA' },
	{ dev: 'lan1', master: 'br-lan', lladdr: 'bb' },
	{ dev: 'lan2', master: 'br-lan', lladdr: 'aa', state: 0x80 },
	{ dev: 'lan3', master: 'br-guest', lladdr: 'aa' }
];
function access(path) { return path == '/sys/class/net/wifi/phy80211' || path == '/sys/class/net/br-lan/bridge'; }
const rtnl = {
	const: { AF_BRIDGE: 7, AF_INET: 2 },
	request: function(cmd, flags, args) {
		return args.family == 7 ? entries : map(['aa', 'bb', 'cc'], (mac) => ({ dev: 'br-lan', lladdr: mac, state: 4 }));
	}
};
const methods = {
UCODE
sed -n '/^[[:space:]]*neighbors: {$/,/^	},$/p' ../rpcd.uc >> "$tmp/neighbors.uc"
cat >> "$tmp/neighbors.uc" <<'UCODE'
};
const rows = methods.neighbors.call().neighbors;
assert(rows[0].wireless === true && rows[0].port == 'wifi');
assert(rows[1].wireless === false && rows[1].port == 'lan1');
assert(rows[2].bridge && rows[2].port == null);
entries = [];
assert(methods.neighbors.call().neighbors[0].bridge);
entries = null;
assert(!methods.neighbors.call().neighbors[0].bridge);
UCODE
ucode "$tmp/neighbors.uc"

cat > "$tmp/upnp.uc" <<'UCODE'
let enabled = '0', starts = 0, files = [], fail = false;
function cursor() { return { get: () => enabled }; }
function lease_file() { return 'v4'; }
function lease_file6() { return 'v6'; }
function access() { return true; }
function unlink(file) { push(files, file); return !fail; }
function system(cmd) {
	if (index(cmd, ' start ') >= 0) starts++;
	return 0;
}
const methods = {
UCODE
sed -n '/^		clear: {$/,/^		}$/p' upnp/rpcd.uc >> "$tmp/upnp.uc"
cat >> "$tmp/upnp.uc" <<'UCODE'
};
assert(methods.clear.call().cleared && !starts && join(',', files) == 'v4,v6');
enabled = '1';
assert(methods.clear.call().cleared && starts == 1);
fail = true;
assert(!methods.clear.call().cleared && starts == 2);
UCODE
ucode "$tmp/upnp.uc"
echo "Private files, history, notifications, bridge ports and UPnP passed"

# Run the actual backup selector with a small file listing. The same
# decisions apply to the backup download, sysupgrade -l and a normal upgrade.
cat > "$tmp/backup.uc" <<'UCODE'
function cursor() { return { get: () => ARGV[1] }; }
function readfile() { return '/etc/config/network\n/root/milkflint-logs/debug.log\n'; }
function lsdir() { return ['1.txt', '20.txt', 'readme', '2.txt.old', '3.txt']; }
function realpath(path) { return path == '/srv/adguardhome/data/filters/3.txt' ? '/other' : path; }
function lstat(path) {
	if (path == '/etc/config/network') return { type: 'file', size: int(ARGV[2]) * 1024 * 1024 };
	if (path == '/root/milkflint-logs/wifi.log') return { type: 'link', size: 20 };
	if (path == '/srv/adguardhome/data/filters/20.txt') return { type: 'file', size: 40 * 1024 * 1024 };
	return { type: 'file', size: 1024 };
}
UCODE
sed '/^#!/d; /^import /d' backup-reset/bin/backup-history >> "$tmp/backup.uc"
ucode "$tmp/backup.uc" list 0 1 > "$tmp/basic"
printf '%s\n' /srv/adguardhome/data/stats.db /srv/adguardhome/data/filters/1.txt > "$tmp/expected"
cmp "$tmp/expected" "$tmp/basic"
ucode "$tmp/backup.uc" list 1 1 > "$tmp/persist"
grep -Fxq /root/milkflint-logs/system.log "$tmp/persist"
grep -Fxq /srv/adguardhome/querylog/querylog.json "$tmp/persist"
if grep -Eq 'sessions|wifi\.log$|debug\.log$|20\.txt|3\.txt|readme' "$tmp/persist"; then exit 1; fi
ucode "$tmp/backup.uc" list 1 30 > "$tmp/full"
[ ! -s "$tmp/full" ]

# Check that the normal OpenWrt backup runs the selector after listing settings.
append() { sysupgrade_init_conffiles="$sysupgrade_init_conffiles $2"; }
sysupgrade_init_conffiles=build_list_of_backup_config_files
sed "s|/usr/bin/ucode /usr/libexec/milkflint/backup-history|ucode \"$tmp/backup.uc\"|; s|\"\$1\" >>|\"\$1\" 0 1 >>|" ../upgrade/milkflint.sh > "$tmp/upgrade.sh"
. "$tmp/upgrade.sh"
[ "$sysupgrade_init_conffiles" = "build_list_of_backup_config_files milkflint_backup_history" ]
echo /etc/config/network > "$tmp/list"
SAVE_OVERLAY=1 milkflint_backup_history "$tmp/list"
[ "$(cat "$tmp/list")" = /etc/config/network ]
SAVE_OVERLAY=0 milkflint_backup_history "$tmp/list"
grep -Fxq /etc/config/network "$tmp/list"
grep -Fxq /srv/adguardhome/data/stats.db "$tmp/list"

# Run the shutdown hooks with a temporary filesystem.
uci() {
	case "$3" in
		milkflint.datastats.history) echo "$history" ;;
		milkflint.datastats.enabled) echo "$counting" ;;
		milkflint.netquality.history_days) echo "$days" ;;
		*) exit 1 ;;
	esac
}
mkdir "$tmp/ram" "$tmp/disk"
for service in data-statistics network-quality; do
	sed "s|/tmp/milkflint|$tmp/ram|g; s|/etc/milkflint|$tmp/disk|g" "$service/init" > "$tmp/init.sh"
	unset STOP
	. "$tmp/init.sh"
	# rc.common needs a stop order to run the save hook at shutdown.
	[ -n "${STOP:-}" ]
	if [ "$service" = data-statistics ]; then
		history=1 counting=1
		echo sample > "$HISTORY_STATE"
		stop_service
		cmp "$HISTORY_STATE" "$SAVED_HISTORY"
		counting=0
		stop_service
		[ ! -e "$HISTORY_STATE" ] && [ ! -e "$SAVED_HISTORY" ] || exit 1
	else
		days=7
		echo sample > "$tmp/ram/netquality.json"
		stop_service
		cmp "$tmp/ram/netquality.json" "$SAVED"
		days=0
		rm "$SAVED"
		stop_service
		[ ! -e "$SAVED" ]
	fi
done
echo "History and log backup settings passed"

# A resolver address is never a route target. Check both BusyBox formats.
sed -n '/^function is_ipv4(/,/^}/p; /^function is_ipv6(/,/^}/p; /^function lookup_addresses(/,/^}/p' network-diagnostics/rpcd.uc > "$tmp/dns.uc"
cat >> "$tmp/dns.uc" <<'UCODE'
const header = 'Server: 192.0.2.1\nAddress: 192.0.2.1:53\n\n';
assert(!length(keys(lookup_addresses(header))));
const answers = lookup_addresses(header + 'Name: example.org\nAddress: 198.51.100.1\nAddress: 2001:db8::1\n');
assert(answers.ipv4 == '198.51.100.1' && answers.ipv6 == '2001:db8::1');
assert(lookup_addresses('Address 1: 192.0.2.1\nName: example.org\nAddress 1: 198.51.100.2 example.org').ipv4 == '198.51.100.2');
assert(!lookup_addresses('Name: example.org\nAddress: 999.0.0.1').ipv4);
UCODE
ucode "$tmp/dns.uc"

sed -n '/^function manual_server(/,/^}/p' dns/bin/dns-path.uc > "$tmp/probe.uc"
cat >> "$tmp/probe.uc" <<'UCODE'
assert(manual_server('127.0.0.1').port == 53);
assert(manual_server('192.0.2.1#65535').port == 65535);
for (let s in [ '256.0.0.1', '1.2.3', '1.2.3.04', '1.2.3.4#', '1.2.3.4#0', '1.2.3.4#65536', '1.2.3.4#1#2' ])
	assert(manual_server(s) == null);
UCODE
ucode "$tmp/probe.uc"

cat > "$tmp/filter-zones.uc" <<'UCODE'
const agh = { installed: () => true, read_state: () => ({}) };
const zones = [ { name: 'lan' }, { name: 'guest2', enabled: '0' }, { name: 'wg_in' } ];
const lan = { '.name': 'milkflint_dns_intercept', src: 'lan', target: 'DNAT', proto: 'tcp udp', src_dport: '53' };
const rules = [ lan ];
function cursor() {
	return { get: () => '1', foreach: (config, type, cb) => {
		for (let s in (type == 'zone' ? zones : rules)) cb(s);
	} };
}
UCODE
sed -n '/^function adguard_readiness(/,/^}/p' content-filtering/rpcd.uc >> "$tmp/filter-zones.uc"
cat >> "$tmp/filter-zones.uc" <<'UCODE'
assert(!adguard_readiness().intercept);
push(rules, { ...lan, '.name': 'milkflint_dns_intercept_wg_in', src: 'wg_in', proto: [ 'tcp', 'udp' ] });
assert(adguard_readiness().intercept);
rules[1].src_dport = '5353';
assert(!adguard_readiness().intercept);
zones[2].enabled = '0';
assert(adguard_readiness().intercept);
rules[0].src_ip = [ '192.0.2.2' ];
assert(!adguard_readiness().intercept);
delete rules[0].src_ip;
rules[0].dest_ip = '192.0.2.1';
assert(!adguard_readiness().intercept);
UCODE
ucode "$tmp/filter-zones.uc"

# A failed key write must leave the AdGuard Home account unchanged.
cat > "$tmp/key.uc" <<'UCODE'
let token = 'short', writable = false, calls = 0;
const agh = {
	random_token: () => token,
	write_atomic: () => writable,
	bcrypt: (value) => { calls++; return value; }
};
function mkdir() {}
function chmod() { return true; }
function unlink() {}
function readfile() { return null; }
UCODE
sed -n '/^function api_hash_for_monitor(/,/^}/p' adguardhome/rpcd.uc >> "$tmp/key.uc"
cat >> "$tmp/key.uc" <<'UCODE'
assert(api_hash_for_monitor() == null && calls == 0);
token = '0123456789abcdef0123456789abcdef';
assert(api_hash_for_monitor() == null && calls == 0);
writable = true;
assert(api_hash_for_monitor() === token && calls == 1);
UCODE
ucode "$tmp/key.uc"

# Multiple radios can share one PHY. The interface names need not contain the band.
cat > "$tmp/wake.uc" <<'UCODE'
function active_config() { return 'interface=home5\nbss=visitors5\nieee80211ax=1\n'; }
function driver_control() { return null; }
function lsdir(path) {
	if (index(path, 'netdev:home5/') >= 0) return [ 'a', 'b' ];
	if (index(path, 'netdev:visitors5/') >= 0) return [ 'c' ];
	if (index(path, 'netdev:home2/') >= 0) return [ 'd' ];
	return [ 'mt76', 'netdev:home5', 'netdev:visitors5', 'netdev:home2' ];
}
function readfile(path) { return index(path, '/b/') >= 0 ? '' : 'TWT-REQ'; }
function access() { return false; }
UCODE
sed -n '/^function twt(/,/^}/p' wifi/rpcd.uc >> "$tmp/wake.uc"
cat >> "$tmp/wake.uc" <<'UCODE'
const band = twt('phy0', 1);
assert(band.stations == 3 && join(' ', band.capable) == 'a c');
assert(twt('phy0', -1).stations == 4);
UCODE
ucode "$tmp/wake.uc"

# A scan owns the radio from the initial request through watchdog recovery.
cat > "$tmp/scan.uc" <<'UCODE'
function readfile(path) {
	if (path == '/proc/12/cmdline') return '/usr/bin/ucode\x00/usr/libexec/milkflint/radar-scan\x00';
	if (path == '/proc/34/cmdline') return '/bin/sh\x00/usr/libexec/milkflint/radar-scan-watchdog\x0056\x00';
	if (path == '/tmp/milkflint/radar-scan-watchdog') return '56 34\n';
	return null;
}
UCODE
sed -n '/^function has_command(/,$p' radar-scan/bin/radar-scan-state.uc | sed 's/^export //' >> "$tmp/scan.uc"
sed -n '/^function scan_result(/,/^}/p' radar-scan/bin/radar-scan >> "$tmp/scan.uc"
cat >> "$tmp/scan.uc" <<'UCODE'
assert(scan_busy({ state: 'starting', started: time() }));
assert(!scan_busy({ state: 'starting', started: time() - 11 }));
assert(!scan_busy({ state: 'starting', started: time() + 10 }));
assert(!scan_busy({ state: 'done', pid: 12 }));
assert(scan_busy({ state: 'running', pid: 12 }));
assert(!scan_busy({ state: 'running', pid: 34 }));
assert(scan_busy({ state: 'running', pid: 56 }));
assert(!scan_busy({ state: 'running', pid: 78 }));
assert(scan_result({ elapsed: 60 }, 60, 'channel changed', false) == 'lost');
assert(scan_result({ elapsed: 60 }, 60, null, false) == 'clear');
assert(scan_result({ elapsed: 60 }, 60, null, true) == 'stopped');
assert(scan_result({ elapsed: 10 }, 60, null, false) == 'stopped');
assert(scan_result({ elapsed: 60, heard_after: 12 }, 60, 'driver reloaded', false) == 'radar');
UCODE
ucode "$tmp/scan.uc"

cat > "$tmp/nearby.uc" <<'UCODE'
const STATE = 'scan.json';
let full = false, moved = false;
function writefile(path, text) { return full ? length(text) - 1 : length(text); }
function rename(from, to) { moved = true; return true; }
UCODE
sed -n '/^export function nearby_busy(/,/^}/p' radar-scan/bin/radar-scan-state.uc | sed 's/^export //' >> "$tmp/nearby.uc"
sed -n '/^function save_state(/,/^}/p' wifi-scan/rpcd.uc >> "$tmp/nearby.uc"
cat >> "$tmp/nearby.uc" <<'UCODE'
const pending = { state: 'running', started: time() };
assert(nearby_busy(pending));
assert(!nearby_busy({ ...pending, started: time() - 121 }));
assert(!nearby_busy({ ...pending, started: time() + 10 }));
full = true;
assert(!save_state(pending) && !moved);
full = false;
assert(save_state(pending) && moved);
UCODE
ucode "$tmp/nearby.uc"
echo "DNS lookup, AdGuard Home key and radar scan checks passed"
