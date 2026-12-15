#!/bin/sh
# Exercise the packaged script without reading or changing the host's services.
set -eu
cd "$(dirname "$0")/../../../package/milkflint/milkflint-ui/files/features/sqm"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
sed 's|/etc/init.d/sqm|mock_service|g; /^\. \/lib\/functions.sh/d' bin/sqm-sync > "$tmp/sync"
if grep -q '/etc/init.d/\|/lib/functions.sh' "$tmp/sync"; then exit 1; fi

config_load() { [ "$1" = sqm ]; }
config_foreach() {
	[ "$2" = queue ] || exit 1
	for value in $queues; do "$1" "$value"; done
}
config_get_bool() { enabled=$2; }
mock_service() {
	echo "$1" >> "$tmp/actions"
	case "$1" in
		enabled) [ "$boot" = 1 ] ;;
		*) [ "$1" != "$fail" ] ;;
	esac
}
check() {
	queues=$1 boot=$2 expected=$3
	: > "$tmp/actions"
	(set -- "$4"; . "$tmp/sync") || exit 1
	actual=$(paste -sd, "$tmp/actions")
	[ "$actual" = "$expected" ] || { echo "expected $expected, got $actual"; exit 1; }
}
fail=
check '0 0' 1 disable boot
check '0 1' 0 enabled,enable boot
check '0 1 0' 0 enabled,enable,start save
check '1 0' 1 enabled,reload save
check '0' 1 disable,stop save
check '' 1 disable,stop save
queues=1 boot=1 fail=reload
if (set -- save; . "$tmp/sync"); then echo 'reload failure was ignored'; exit 1; fi
echo 'Smart Queue lifecycle passed'
