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

# Turn off WAN pings once. Keep later firewall changes across upgrades.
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

# Drop unsolicited traffic on the WAN zone. Explicit rules still apply.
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

# Match the IPv4 policy for traffic forwarded to IPv6 devices. Keep
# ICMPv6 types needed for connectivity even when ping is disabled.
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

# Raise the shared SYN limit only if the administrator left it unset.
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

# Use balanced weights when airtime fairness is enabled. Keep saved
# weights and leave the feature off unless the user enabled it.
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

exit 0
