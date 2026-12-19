# MilkFlint4 2.3

MilkFlint4 2.3 builds on [2.2.7](https://github.com/enginelesscc/MilkFlint4/blob/main/docs/RELEASE-2.2.7.md) for the GL.iNet Flint 4 (GL-BE14000). It uses the [December 19, 2026 OpenWrt snapshot](https://github.com/openwrt/openwrt/commit/03e16606c9cdfb02677352f8d66888ba474e25cd), Linux 6.18.68 and the December 17 update to the MediaTek Wi-Fi driver.

## Wi-Fi

- Changing the channel width to or from 160 MHz used to restart the radio and disconnect clients. The router now uses a channel switch when possible.
- If an access point shares a radio with a wireless uplink, it now uses the narrower of the two channel widths. This keeps the uplink connected when the wider channel is unavailable.
- The router asks Multi-Link clients to wait an extra second during a channel change. This gives the radio more time to prepare a new channel before a client drops the link.

## Before you upgrade

Back up your settings and connect by Ethernet. Use the GL-BE14000 sysupgrade image. The **Upgrade** page selects **Keep settings** by default for recognised MilkFlint4 2.x upgrades when the router allows it.

**If you use WireGuard for remote access, upgrade while you have local access to the router.** Since 2.2.7, banIP applies its blocklists to WireGuard by default. To allow connections from blocked addresses, enable **banIP → Protection → Allow WireGuard from blocked addresses**. This exception covers only the router’s WireGuard listening ports. Forwarded ports keep their existing rules. Allowlist-only mode disables the exception.
