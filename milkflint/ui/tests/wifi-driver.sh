#!/bin/sh
# Use a private stand-in for debugfs. Exercise the same probes as rpcd.
set -eu
cd "$(dirname "$0")/../../../package/milkflint/milkflint-ui/files/features/wifi"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
dir="$tmp/phy0/mt76"
mkdir -p "$dir"
sed "s|/sys/kernel/debug/ieee80211|$tmp|g" bin/wifi-driver-band > "$tmp/probe"
grep -q "^dir=$tmp/" "$tmp/probe"
iw() { printf '%s\n' "$bands"; }
probe() ( set -- phy0 "$1"; . "$tmp/probe" )

bands='Band 2:'
if probe muru; then exit 1; fi
echo 'ofdma_dl 1' > "$dir/muru"
if probe muru; then exit 1; fi
printf 'ofdma_dl 1\nofdma_ul 0\nmimo_dl 1\nmimo_ul 0\n' > "$dir/muru"
[ "$(probe muru)" = 5g ]
echo auto > "$dir/spatial_reuse"
bands='Band 4:'
[ "$(probe spatial_reuse)" = 6g ]
echo '0' > "$dir/spatial_reuse"
if probe spatial_reuse; then exit 1; fi
bands='Band 1:'
printf 'max_interval_ms 1000\nmin_interval_ms 10\nmin_wake_dur 64\nmax_flows 16\nmax_sta_flows 8\ntrigger allow\n' > "$dir/twt_policy"
[ "$(probe twt_policy)" = 2g ]
bands='Band 1:
Band 2:
Band 4:'
if probe muru || probe twt_policy; then exit 1; fi

# Reloading the config with the radar log off must still apply the
# driver changes and restore the defaults once a setting is removed.
sed -e "s|/var/run/|$tmp/|g" -e 's|/usr/libexec/milkflint/wifi-|record_action |g' init > "$tmp/init"
. "$tmp/init"
record_action() { echo "$1" >> "$tmp/actions"; }
uci() {
	if [ "$*" = '-q get milkflint.logs.radar' ]; then echo 0; else echo "$settings"; fi
}
settings='milkflint.wifi.muru_5g_mimo_dl=0'
start_service
settings=''
start_service
start_service
[ "$(paste -sd, "$tmp/actions")" = 'muru,muru' ]
echo 'Wi-Fi driver capability and reload tests passed'
