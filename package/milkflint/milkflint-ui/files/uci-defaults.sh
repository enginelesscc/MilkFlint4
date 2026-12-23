#!/bin/sh
# Serve MilkFlint at the router's address and route legacy LuCI URLs back to
# the native interface. Keep rpcd, ubus, cgi-io, and OpenWrt backend packages.
case " $(uci -q get uhttpd.main.index_page) " in
	*" milkflint.html "*) ;;
	*)
		uci set uhttpd.main.index_page='milkflint.html index.html'
		uci commit uhttpd
		;;
esac

# The router is managed through MilkFlint. Remove only uhttpd's stock LuCI
# handler; retain any unrelated Lua handlers an image may have configured.
if uci -q show uhttpd.main.lua_prefix | grep -Fq "='/cgi-bin/luci=/usr/lib/lua/luci/sgi/uhttpd.lua'"; then
	uci -q del_list uhttpd.main.lua_prefix='/cgi-bin/luci=/usr/lib/lua/luci/sgi/uhttpd.lua'
	uci commit uhttpd
fi

# Don't answer pings from the internet: OpenWrt's Allow-Ping rule only tells
# scanners the address is in use (ShieldsUP's TruStealth fails on it). IPv4
# only; IPv6 needs its ICMP rules. Once, marked in /etc/config/milkflint
# (kept over upgrades), because uci-defaults run again after every upgrade
# and turning it back on in LuCI should stick.
[ -f /etc/config/milkflint ] || touch /etc/config/milkflint
if [ -z "$(uci -q get milkflint.defaults.ping_off)" ]; then
	for rule in $(uci -q show firewall | sed -n "s/^firewall\.\([^.]*\)\.name='Allow-Ping'$/\1/p"); do
		uci set "firewall.$rule.enabled=0"
	done
	uci commit firewall
	uci -q batch <<-UCI
		set milkflint.defaults=defaults
		set milkflint.defaults.ping_off='1'
		commit milkflint
	UCI
fi

# Every port the router doesn't open stays silent to the internet ("stealth"
# in ShieldsUP and other online port tests): the wan zone drops what it
# doesn't accept. OpenWrt's default, reject, answers with a TCP reset or an
# ICMP "unreachable", which shows the port as closed. Port forwards and the
# accept rules (DHCP renew, the ICMPv6 IPv6 needs) still work. Once, like
# ping_off.
if [ -z "$(uci -q get milkflint.defaults.stealth)" ]; then
	for zone in $(uci -q show firewall | sed -n "s/^firewall\.\([^.]*\)\.name='wan'$/\1/p"); do
		uci set "firewall.$zone.input=DROP"
		uci set "firewall.$zone.forward=DROP"
	done
	uci commit firewall
	uci -q batch <<-UCI
		set milkflint.defaults=defaults
		set milkflint.defaults.stealth='1'
		commit milkflint
	UCI
fi

# Silent over IPv6 too, where each device at home has an address of its
# own. What the internet sends a device unasked falls to the global forward
# policy (a zone's forward policy only covers traffic within the zone),
# which OpenWrt sets to REJECT: with stealth on it becomes DROP. Port
# forwards, UPnP and replies still get through. With pings off, IPv6 pings
# go unanswered too, by the router and by devices: echo-request comes out of
# OpenWrt's two ICMPv6 rules, which keep the rest (what IPv6 needs to work).
# Each follows the choice already made for IPv4 (stealth, Allow-Ping), so it
# changes nothing someone turned back on. Once, like ping_off.
if [ -z "$(uci -q get milkflint.defaults.stealth_ipv6)" ]; then
	stealth=
	for zone in $(uci -q show firewall | sed -n "s/^firewall\.\([^.]*\)\.name='wan'$/\1/p"); do
		[ "$(uci -q get "firewall.$zone.input")" = DROP ] && stealth=1
	done
	if [ -n "$stealth" ]; then
		for section in $(uci -q show firewall | sed -n "s/^firewall\.\([^.=]*\)=defaults$/\1/p"); do
			[ "$(uci -q get "firewall.$section.forward")" = REJECT ] && uci set "firewall.$section.forward=DROP"
		done
	fi
	ping=
	for rule in $(uci -q show firewall | sed -n "s/^firewall\.\([^.]*\)\.name='Allow-Ping'$/\1/p"); do
		[ "$(uci -q get "firewall.$rule.enabled")" = 0 ] || ping=1
	done
	if [ -z "$ping" ]; then
		for rule in $(uci -q show firewall | sed -n "s/^firewall\.\([^.]*\)\.name='Allow-ICMPv6-[A-Za-z]*'$/\1/p"); do
			# no types left would mean every type
			[ "$(uci -q get "firewall.$rule.icmp_type")" = echo-request ] && continue
			uci -q del_list "firewall.$rule.icmp_type=echo-request"
		done
	fi
	uci -q commit firewall
	uci -q batch <<-UCI
		set milkflint.defaults=defaults
		set milkflint.defaults.stealth_ipv6='1'
		commit milkflint
	UCI
fi

# fw4 uses a single limit for TCP SYN packets addressed to the router.
# Raise the default for all devices together. Forwarded packets do not count.
# Only where no rate is set: one chosen on the Firewall page (which also
# turns the protection off) or in LuCI stays. Once, like ping_off.
if [ -z "$(uci -q get milkflint.defaults.synflood)" ]; then
	for section in $(uci -q show firewall | sed -n "s/^firewall\.\([^.=]*\)=defaults$/\1/p"); do
		[ -n "$(uci -q get "firewall.$section.synflood_rate")" ] && continue
		uci set "firewall.$section.synflood_rate=200/second"
		uci set "firewall.$section.synflood_burst=400"
	done
	uci -q commit firewall
	uci -q batch <<-UCI
		set milkflint.defaults=defaults
		set milkflint.defaults.synflood='1'
		commit milkflint
	UCI
fi

# Shorter intervals help clients recover after a prefix renewal. Keep
# custom timers and let odhcpd check for an upstream IPv6 route.
if [ "$(uci -q get milkflint.mode.mode)" != ap ] &&
   [ "$(uci -q get dhcp.lan.ra)" = server ] &&
   [ -z "$(uci -q get milkflint.defaults.ra_intervals)" ]; then
	if [ -z "$(uci -q get dhcp.lan.ra_mininterval)" ] &&
	   [ -z "$(uci -q get dhcp.lan.ra_maxinterval)" ] &&
	   [ -z "$(uci -q get dhcp.lan.ra_lifetime)" ]; then
		uci set dhcp.lan.ra_mininterval=20 &&
			uci set dhcp.lan.ra_maxinterval=60 &&
			uci commit dhcp || exit 1
	fi
	uci set milkflint.defaults=defaults
	uci set milkflint.defaults.ra_intervals=1
	uci commit milkflint
fi

# 5 GHz Wi-Fi: under a big download the router fills the air with long
# transmissions, and a client's own packets (its TCP ACKs, a speed test's
# latency probes) wait for a turn, which can be most of the latency a
# download adds. The router's best-effort queue drops OpenWrt's 2 ms TXOP
# burst and picks its backoff from 0-31 slots instead of 0-15, so a client
# gets in sooner, for the same throughput. Once, like ping_off.
if [ -z "$(uci -q get milkflint.defaults.wifi_be)" ]; then
	for radio in $(uci -q show wireless | sed -n "s/^wireless\.\([^.=]*\)=wifi-device$/\1/p"); do
		[ "$(uci -q get "wireless.$radio.band")" = 5g ] || continue
		uci set "wireless.$radio.tx_burst=0"
		uci -q del_list "wireless.$radio.hostapd_options=tx_queue_data2_cwmin=31"
		uci add_list "wireless.$radio.hostapd_options=tx_queue_data2_cwmin=31"
	done
	uci -q commit wireless
	uci -q batch <<-UCI
		set milkflint.defaults=defaults
		set milkflint.defaults.wifi_be='1'
		commit milkflint
	UCI
fi

# Wi-Fi 6: the router's radio can schedule a device's uplink, and a device
# that was just scheduled has to hold back its own access to the air for a
# while. The access point says how much and for how long (its MU EDCA
# parameters), and OpenWrt's say: a backoff from up to 511 slots instead of
# 15, for two seconds after each scheduled send. That costs nothing while
# the router keeps scheduling the device. When the router is busy sending
# (a slow device's long frames, say) it stops, and the device can hardly
# get a turn by itself: its packets, a download's ACKs among them, stall
# for a good part of a second. With the timer at its shortest (8 ms) a
# device is back on its normal access almost at once. On every radio, for
# each traffic class without a timer of its own; once, after the Wi-Fi
# config exists, like wifi_dtim.
if [ -z "$(uci -q get milkflint.defaults.wifi_mu_edca)" ]; then
	found=
	for radio in $(uci -q show wireless | sed -n "s/^wireless\.\([^.=]*\)=wifi-device$/\1/p"); do
		found=1
		for ac in be bk vi vo; do
			[ -n "$(uci -q get "wireless.$radio.he_mu_edca_ac_${ac}_timer")" ] && continue
			uci set "wireless.$radio.he_mu_edca_ac_${ac}_timer=1"
		done
	done
	if [ -n "$found" ]; then
		uci -q commit wireless
		uci -q batch <<-UCI
			set milkflint.defaults=defaults
			set milkflint.defaults.wifi_mu_edca='1'
			commit milkflint
		UCI
	fi
fi

# Airtime fairness (features/airtime) stays off on every band until it's
# switched on: while on, the router measures every Wi-Fi device each second,
# which costs some CPU. Once, for the day a band is switched on: its shares
# worked out as it goes at the balanced strength (a device with a poor link
# gets a share in proportion to its useful rate). A band whose shares were
# already chosen keeps them, and a band already on stays on; after this,
# switching a band on or back to goals set by hand stays as chosen.
if [ -z "$(uci -q get milkflint.defaults.airtime)" ]; then
	uci -q get milkflint.wifi > /dev/null || uci set milkflint.wifi=wifi
	for band in 2g 5g 6g; do
		[ -n "$(uci -q get "milkflint.wifi.airtime_${band}_auto")" ] || uci set "milkflint.wifi.airtime_${band}_auto=balanced"
	done
	uci -q batch <<-UCI
		set milkflint.defaults=defaults
		set milkflint.defaults.airtime='1'
		commit milkflint
	UCI
fi

# DTIM 1 instead of OpenWrt's 2: devices in power save get
# broadcast and multicast (ARP, IPv6 neighbour discovery) every beacon
# instead of every other. Only on access points without a DTIM of their
# own; once, after the Wi-Fi config exists (wireless.@wifi-iface).
if [ -z "$(uci -q get milkflint.defaults.wifi_dtim)" ]; then
	found=
	for iface in $(uci -q show wireless | sed -n "s/^wireless\.\([^.=]*\)=wifi-iface$/\1/p"); do
		found=1
		[ "$(uci -q get "wireless.$iface.mode")" = ap ] || continue
		[ -n "$(uci -q get "wireless.$iface.dtim_period")" ] && continue
		uci set "wireless.$iface.dtim_period=1"
	done
	if [ -n "$found" ]; then
		uci -q commit wireless
		uci -q batch <<-UCI
			set milkflint.defaults=defaults
			set milkflint.defaults.wifi_dtim='1'
			commit milkflint
		UCI
	fi
fi
exit 0
