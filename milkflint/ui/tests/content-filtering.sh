#!/bin/sh
# Use the shipped rule and list code with a local stand-in for AdGuard Home.
set -eu
cd "$(dirname "$0")/../../../package/milkflint/milkflint-ui/files/features/content-filtering"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
sed -e 's/^export //' -e "s/^import { cursor } from .*/function cursor() { die('unexpected UCI access'); }/" \
	bin/content-filter.uc > "$tmp/test.uc"
cat >> "$tmp/test.uc" <<'UCODE'
const off = { configured: true, enabled: false };
const on = { enabled: true, lists: [ 'ads' ], block_domains: [], allow_domains: [] };
const custom = { url: CURATED_LISTS.ads.url, name: 'My own list', enabled: true };
let status = { filters: [ custom ], enabled: true, user_rules: [ '||personal.example^' ], interval: 12 };
let calls = {}, fail = '';
const agh = {
	api: (method, path, body) => {
		if (path == '/control/filtering/status')
			return status;
		if (index(path, '/control/filtering/') == 0)
			calls[path] = body;
		return path != fail;
	}
};
function sync(cfg) {
	calls = {};
	return sync_global_and_lists(agh, cfg, {}, {}, 1);
}

// A matching URL does not give MilkFlint ownership of an existing list.
assert(sync(off).ok && !length(keys(calls)));
assert(sync(on).active_lists == 1 && !length(keys(calls)));
status.filters = [ { ...custom, enabled: false } ];
const disabled = sync(on);
assert(disabled.ok && disabled.active_lists == 0 && disabled.disabled_lists == 1 && !length(keys(calls)));
status.filters = [ custom, { ...CURATED_LISTS.adult, enabled: true } ];
status.user_rules = [ '||personal.example^', MARKER_START, '||old.example^', MARKER_END ];
assert(sync(off).ok);
assert(calls['/control/filtering/remove_url'].url == CURATED_LISTS.adult.url);
assert(calls['/control/filtering/config'] == null);
assert(join(' ', calls['/control/filtering/set_rules'].rules) == '||personal.example^');
const outside = [ '', MARKER_END, '! keep', MARKER_START, '||mine.example^' ];
const first = merge_user_rules(outside, [ '||managed.example^' ]);
assert(sprintf('%J', merge_user_rules(first, [])) == sprintf('%J', outside));
assert(sprintf('%J', merge_user_rules(first, [ '||managed.example^' ])) == sprintf('%J', first));
fail = '/control/filtering/remove_url';
assert(!sync(off).ok);
fail = '';
status.filters = [];
status.user_rules = [];
status.enabled = false;
assert(sync({ ...on, ads: true, lists: [] }).active_lists == 1);
assert(calls['/control/filtering/add_url'].url == CURATED_LISTS.ads.url);
assert(sync({ ...on, ads: true }).active_lists == 1);
assert(!sync({ ...on, ads: true, enabled: false }).active_lists && !length(keys(calls)));
assert(sync(on).ok);
assert(calls['/control/filtering/config'].interval == 12);
assert(calls['/control/filtering/config'].enabled);
for (let path in [ '/control/filtering/add_url', '/control/filtering/config',
        '/control/parental/disable', '/control/safebrowsing/disable',
        '/control/safesearch/settings', '/control/blocked_services/update' ]) {
	fail = path;
	assert(!sync(on).ok, path);
}
fail = '/control/filtering/set_rules';
assert(!sync({ ...on, block_private_relay: true }).ok);
assert(index(calls[fail].rules, '||mask.icloud.com^') >= 0);
assert(index(calls[fail].rules, '||use-application-dns.net^') >= 0);
UCODE
ucode "$tmp/test.uc"
# A failed client lookup must not remove per-person rules. A failed
# write must be retried even when the configuration has not changed.
cat > "$tmp/monitor.uc" <<'UCODE'
'use strict';
const API_S = 1;
let cf_cfg, cf_hash, cf_ips, vpn_at, state = {};
let have_clients = true, success = false, writes = 0;
function cursor() { return {}; }
function vpn_wanted() { return {}; }
function vpn_clients() { return true; }
function devctl_clients() { return { person_ips: { someone: [ '192.168.1.7' ] } }; }
const agh = { api: () => have_clients ? { clients: [] } : null };
const cf = {
	read_config: () => ({ global: { enabled: true }, profiles: {} }),
	sync_global_and_lists: (api, cfg, profiles, ips) => {
		assert(ips.someone[0] == '192.168.1.7');
		writes++;
		return { ok: success, active_lists: 1, disabled_lists: 1 };
	}
};
UCODE
sed -n '/^function vpn_sync()/,/^}/p' ../adguardhome/bin/adguardhome-monitor >> "$tmp/monitor.uc"
cat >> "$tmp/monitor.uc" <<'UCODE'
vpn_sync();
assert(!state.contentfilter.ok && writes == 1);
success = true;
vpn_sync();
assert(state.contentfilter.ok && writes == 2);
assert(state.contentfilter.disabled_lists == 1);
vpn_sync();
assert(writes == 2);
have_clients = false;
vpn_sync();
assert(!state.contentfilter.ok && writes == 2);
have_clients = true;
vpn_sync();
assert(state.contentfilter.ok && writes == 3);
UCODE
ucode "$tmp/monitor.uc"
echo "Content filtering and AdGuard Home list ownership passed"
