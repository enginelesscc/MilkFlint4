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
