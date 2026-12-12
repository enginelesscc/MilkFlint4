#!/bin/sh
# Exercise the packaged lifecycle with no access to the host's init or UCI.
set -eu
cd "$(dirname "$0")/../../../package/milkflint/milkflint-ui/files/features/mesh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
sed 's|^service=/etc/init.d/mesh11sd$|service=mock_service|; /\[ -x "\$service" \]/d' bin/mesh-sync > "$tmp/sync"
grep -q '^service=mock_service$' "$tmp/sync"
mock_service() {
	echo "$1" >> "$tmp/actions"
	case "$1" in
		enabled) [ "$boot" = 1 ] ;;
		running) [ "$running" = 1 ] ;;
		disable) [ "$fail" = 0 ] ;;
	esac
}
uci() {
	case "$*" in
		'-q get mesh11sd.setup.enabled') echo "$enabled" ;;
		'-q get mesh11sd.setup.auto_config') echo "$auto" ;;
		'-q show wireless') echo "wireless.backhaul.mode='$mode'" ;;
		'set mesh11sd.setup.enabled=0'|'commit mesh11sd') echo "$*" >> "$tmp/actions" ;;
		*) exit 2 ;;
	esac
}
ubus() {
	if [ "$running" = 1 ]; then echo '{"mesh11sd":{"instances":{"instance1":{}}}}'; else echo '{}'; fi
}
check() {
	: > "$tmp/actions"
	(. "$tmp/sync") || exit 1
	actual=$(paste -sd, "$tmp/actions")
	[ "$actual" = "$expected" ] || { echo "expected $expected, got $actual"; exit 1; }
}
fail=0 enabled=0 auto=0 mode=ap running=0 boot=1
expected=disable
check boot
running=1
expected=disable,stop
check save
enabled=1 auto=1 boot=0 running=0
expected=enabled,enable
check boot
expected=enabled,enable,running,start
check save
auto=2
check save
mode=mesh auto=0 running=1 boot=1
expected=enabled,running,restart
check save
mode=ap
expected='set mesh11sd.setup.enabled=0,commit mesh11sd,disable,stop'
check boot
fail=1 enabled=0
if (. "$tmp/sync"); then echo 'disable failure was ignored'; exit 1; fi
echo 'mesh11sd lifecycle passed'
