# MilkFlint4 3.2.2

This firmware is for the **GL.iNet Flint 4 (GL-BE14000)**. It uses Linux 6.18.68 and includes selected fixes from [REFFIXX’s MilkFlint4 3.2.2](https://github.com/REFFIXX/MilkFlint4/commit/71dfb01a87d00ee9351329394435b4a336196cce). The two projects share a version number and ship different sets of features.

## Before you install

Back up your configuration and connect by Ethernet. Choose the file ending in `glinet_gl-be14000-squashfs-sysupgrade.bin`. Check **Keep settings** before you confirm. Leaving it off erases the current configuration.

- **From this fork’s 2.x or 3.x builds**, turn on **Keep settings** to keep your setup if the router allows it. Some 2.x builds start with the switch off.
- **From GL.iNet firmware, official OpenWrt or MilkFlint4 1.x**, leave **Keep settings** off and set up the router again.
- **From the original MilkFlint4 2.x or 3.x**, check the [feature comparison](https://github.com/enginelesscc/MilkFlint4#how-the-two-builds-differ) before switching. The two builds share the same filename format.

If you depend on WireGuard for remote access, make sure you can reach the router locally. When enabled, banIP applies its blocklists to the router’s WireGuard ports by default.

## Router and web interface

- The router prevents nearby Wi-Fi scans and 5 GHz radar scans from running at the same time. If a radar scan stops unexpectedly, the router tries to bring 5 GHz back up. An interrupted scan no longer counts as a clear channel.
- Access point mode pauses extra DHCP servers on guest and tagged networks. Switching back restores their settings and preserves edits you made in access point mode.
- Shorter IPv6 router advertisement intervals help devices reconnect after a prefix renewal. Existing custom intervals stay in place. The router checks for an upstream IPv6 route by default.
- DNS and Content Filtering check the firewall rules before enabling DNS redirection. A rule with the same name that sends traffic elsewhere stays untouched.
- If a VPN save fails, your edits stay on the page. The SSH and LCD pages tell you when the settings were saved but the service could not restart.
- The upgrade page checks that the full image reached the router. Instructions and error messages are available in English and German.
