# MilkFlint4 2.1.0

This is an independent fork of [REFFIXX/MilkFlint4 2.0.0](https://github.com/REFFIXX/MilkFlint4) for the GL.iNet Flint 4 (GL-BE14000).

## Changes

- Smart Queue Management is available under **Speed & latency → Smart Queue**. Set your upload and download rates before enabling it.
- Live logs follow new entries only while you are at the bottom. The kernel log records the time and firmware version at startup and once per hour. Saved crash reports retain the last available marker.
- The **Devices** page lists the bands negotiated by each Multi-Link client when the access point reports them.
- The 6 GHz security choices are WPA3-SAE and Enhanced Open (OWE). WPA and WPA2 remain available on separate 2.4 GHz and 5 GHz networks.
- The mesh11sd switch controls the running service and startup at boot. It is off on a clean installation.
- Wi-Fi settings use the selected country and the capabilities reported by each radio. New installations no longer assume a country.
- Beamforming settings now cover Wi-Fi 7. The driver page hides controls the hardware cannot apply.
- Log settings include debug counters, connection loss snapshots and kernel memory checks where available.
- hostapd removes its sockets safely without trying to delete the shared control directory.

## Installation

Use only the GL-BE14000 sysupgrade image. Back up your settings first. For a move from GL.iNet firmware, official OpenWrt, or MilkFlint4 1.x, clear **Keep settings** for a clean install.
