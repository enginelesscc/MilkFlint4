# MilkFlint4 2.2.0

This release is for the GL.iNet Flint 4 (GL-BE14000). It builds on [this fork’s 2.1.0 release](RELEASE-2.1.0.md) and includes selected fixes from [REFFIXX/MilkFlint4](https://github.com/REFFIXX/MilkFlint4/commit/fac9776e79c5b13dc74a1208cfb34bf0b6590ed2).

## Wi-Fi and Ethernet

- Reading station counters on a Multi-Link access point could crash the router. The Wi-Fi log skips these counters on Multi-Link interfaces. On new installations, MU/OFDMA logging is off by default.
- The SFP port now selects the correct switch mode for 1000BASE-X and 2500BASE-X modules.
- Network diagnostics use the Flint 4 WAN port and identify Ethernet interrupts by name.

## Devices

- The dashboard and device list count idle wired devices on local networks, including guest networks and VLANs.
- When usteer reports a device on another mesh node, the device list shows its Wi-Fi connection and node. You can search by network or node address.
- You can reserve addresses on other local subnets. Editing a device keeps its saved reservation even when its current address differs.

## Smart Queue and UPnP

- To limit only uploads, enter `0` for the download speed. To limit only downloads, enter `0` for the upload speed. Set at least one speed above zero before enabling the queue.
- Saving a queue starts Smart Queue if needed. Turning off the last queue stops the service. Guest and VPN queues count too.
- The UPnP switch now controls both the running service and whether it starts at boot. UPnP stays off on a clean installation.

## DNS and VPN

- AdGuard Home 1.0.2 creates the storage directory on first setup. The interface can check for and install updates, and domain checks show which filter rule matched.
- Existing AdGuard Home settings stay in `/etc/adguardhome/AdGuardHome.yaml`.
- Burrow VPN is updated to 0.3.1 and keeps the settings editor in MilkFlint.

## Installation

Back up your settings and use the GL-BE14000 sysupgrade image. When switching from GL.iNet firmware, official OpenWrt or MilkFlint4 1.x, clear **Keep settings** for a clean installation. This erases the current configuration.

[Installation instructions](https://github.com/enginelesscc/MilkFlint4#installation)
