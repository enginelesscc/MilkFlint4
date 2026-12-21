# MilkFlint4 2.3

MilkFlint4 2.3 builds on [2.2.7](https://github.com/enginelesscc/MilkFlint4/blob/main/docs/RELEASE-2.2.7.md) for the GL.iNet Flint 4 (GL-BE14000). It uses the [December 21, 2026 OpenWrt snapshot](https://github.com/openwrt/openwrt/commit/14c17e05babac084495da65a52b1ba566288e623), Linux 6.18.68 and the December 17 update to the MediaTek Wi-Fi driver.

## Wi-Fi

- Changing the channel width to or from 160 MHz used to restart the radio and disconnect clients. The router now uses a channel switch when possible.
- If an access point shares a radio with a wireless uplink, it now uses the narrower of the two channel widths. This keeps the uplink connected when the wider channel is unavailable.
- The router asks Multi-Link clients to wait an extra second during a channel change. This gives the radio more time to prepare a new channel before a client drops the link.

## Devices and history

- The router checks which bridge port a device uses. A phone that leaves Wi-Fi no longer appears as a wired device while its IP address is still in the router’s cache.
- **Network quality** saves the last hour of measurements every 15 minutes when history is on. **Data usage** saves its optional 24-hour history every 30 minutes. A power cut can still erase the newest samples.
- Turning off usage history or traffic counting deletes the 24-hour history. The monthly totals are separate.
- If you keep settings during an upgrade, the router also keeps usage totals, saved history and Wi-Fi radar events.
- Settings backups include AdGuard Home statistics and filter lists when they fit. Turn on **Keep logs across restarts** to include system logs and AdGuard Home query logs. These can contain device names, IP addresses and DNS requests.
- **Backup & reset** can restore files up to 32 MB. The router gives settings priority and skips optional files that would make the backup too large. If the downloaded file still exceeds the limit, the page warns you.

## VPN and other settings

- Burrow VPN 0.4.0 includes the updated Proton client version. Use your Proton account password to sign in. If the connection fails after you save tunnel settings, the page tells you which step failed.
- The router restricts access to saved VPN profiles, including profiles restored during an upgrade.
- **Send test** uses the notification settings on the page without saving them. If you change servers, enter a new token or remove the saved one.
- **UPnP** asks before closing temporary ports. Clearing them leaves UPnP off if you disabled it.
- The touchscreen settings page checks brightness, the idle timer, the background pattern and list opacity before saving.
- Upgrades disable the old MilkFlint package feed when it still points to the retired server and no other packages use it. Custom feeds and version pins stay in place.

## Before you upgrade

Back up your settings and connect by Ethernet. Use the GL-BE14000 sysupgrade image. The **Upgrade** page selects **Keep settings** by default for recognised MilkFlint4 2.x upgrades when the router allows it.

**If you use WireGuard for remote access, upgrade while you have local access to the router.** Since 2.2.7, banIP applies its blocklists to WireGuard by default. To allow connections from blocked addresses, enable **banIP → Protection → Allow WireGuard from blocked addresses**. This exception covers only the router’s WireGuard listening ports. Forwarded ports keep their existing rules. Allowlist-only mode disables the exception.
