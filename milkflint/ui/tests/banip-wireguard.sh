#!/bin/sh
# Exercise the packaged migration and rule generator without touching UCI or nft.
set -eu
cd "$(dirname "$0")/../../../package/milkflint"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
source_uc=milkflint-ui/files/features/banip/bin/banip.uc
{
	echo "'use strict';"
	sed -n '/^export function as_list(/,/^};/p; /^export function wireguard_ports(/,/^};/p; /^export function sync_wireguard(/,/^};/p' "$source_uc" |
		sed 's/^export //'
} > "$tmp/test.uc"
cat >> "$tmp/test.uc" <<'UCODE'
let state = {}, commits = 0;
const interfaces = [
	{ proto: 'wireguard', listen_port: '51820' },
	{ proto: 'wireguard', listen_port: '51820' },
	{ proto: 'wireguard', listen_port: '51821', disabled: '1' },
	{ proto: 'wireguard', listen_port: '65536' },
	{ proto: 'wireguard', listen_port: '0' },
	{ proto: 'wireguard', listen_port: '80 443' },
	{ proto: 'wireguard' },
	{ proto: 'other', listen_port: '555' }
];
const c = {
	get: (pkg, section, option) => state[option],
	set: (pkg, section, option, value) => { state[option] = value; return true; },
	delete: (pkg, section, option) => { delete state[option]; return true; },
	commit: (pkg) => { commits++; return true; },
	foreach: (pkg, type, fn) => { for (let s in interfaces) fn(s); }
};
function cursor() { return c; }

assert(!sync_wireguard(c));
assert(commits == 0);
state = { ban_allowflag: 'tcp udp 22 443 51820', managed_udp: '1', managed_ports: [ '51820' ] };
assert(sync_wireguard(c));
assert(state.ban_allowflag == 'tcp 22 443');
assert(state.managed_udp == null && state.managed_ports == null && state.ban_wgports == null);
assert(!sync_wireguard(c) && commits == 2);

state = { ban_allowflag: 'udp 51820', managed_udp: '1', managed_ports: '51820' };
assert(sync_wireguard(c));
assert(state.ban_allowflag == null);
state = { ban_allowflag: 'udp 53 51820', managed_udp: '0', managed_ports: '51820' };
assert(sync_wireguard(c));
assert(state.ban_allowflag == 'udp 53');
state = { ban_allowflag: 'tcp udp 22 51820', managed_udp: '1' };
assert(sync_wireguard(c));
assert(state.ban_allowflag == 'tcp 22 51820');
assert(!sync_wireguard(c));
state = { ban_allowflag: 'udp 53', managed_udp: '1', managed_ports: '51820' };
sync_wireguard(c);
assert(state.ban_allowflag == 'udp 53');

state = { ban_allowflag: 'tcp 22 51820', wg_through: '1' };
assert(sync_wireguard(c));
assert(state.ban_wgports == '51820');
assert(!sync_wireguard(c));
interfaces[2].disabled = '0';
assert(sync_wireguard(c));
assert(state.ban_wgports == '51820 51821');
state.ban_allowlistonly = '1';
assert(sync_wireguard(c));
assert(state.ban_wgports == null);
state.ban_allowlistonly = '0';
assert(sync_wireguard(c));
state.wg_through = '0';
assert(sync_wireguard(c));
assert(state.ban_wgports == null && state.ban_allowflag == 'tcp 22 51820');

state = { ban_allowflag: 'udp 51820', managed_udp: '1', managed_ports: '51820' };
c.commit = () => false;
assert(sync_wireguard(c) === null);
assert(state.managed_udp == '1' && state.managed_ports == '51820');
c.commit = () => true;
assert(sync_wireguard(c) === true);
assert(state.managed_udp == null && state.managed_ports == null);
assert(sync_wireguard(c) === false);
state = { wg_through: '1' };
c.set = () => false;
assert(sync_wireguard(c) === null);
UCODE
ucode "$tmp/test.uc"

sed -n '/^f_wg_input() {/,/^}/p' banip/files/banip-functions.sh > "$tmp/rules.sh"
. "$tmp/rules.sh"
ban_allowlistonly=0
nft_cnt=counter
ban_wgports='51820 51821 0 65536 00009'
[ "$(f_wg_input)" = 'add rule inet banIP wan-input udp dport 51820 counter accept
add rule inet banIP wan-input udp dport 51821 counter accept' ]
ban_wgports='51820; 443'
[ -z "$(f_wg_input)" ]
ban_wgports='51820'
ban_allowlistonly=1
[ -z "$(f_wg_input)" ]
echo "banIP WireGuard exceptions passed"
