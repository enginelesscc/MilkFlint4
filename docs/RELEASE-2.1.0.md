# MilkFlint4 2.1.0

This is an independent fork of [REFFIXX/MilkFlint4 2.0.0](https://github.com/REFFIXX/MilkFlint4) for the GL.iNet Flint 4 (GL-BE14000).

## Changes

- Smart Queue Management is back under **Speed & latency → Smart Queue**. Shaping starts off. Set your line speeds before you enable it.
- Live logs follow new entries only while you are at the bottom. The kernel log records the time and firmware version at startup and once per hour. Saved crash reports retain the last available marker.
- Devices shows the reported Wi-Fi bands for Multi-Link connections.
- The 6 GHz security choices are WPA3-SAE and Enhanced Open (OWE). Separate 2.4 GHz and 5 GHz networks retain their legacy security choices.
- The mesh11sd switch controls startup and the running service. A fresh installation leaves the daemon off.
- hostapd leaves the shared control directory in place when it removes its sockets.

## Installation

Use only the GL-BE14000 sysupgrade image. Back up your settings first. For a move from GL.iNet firmware, official OpenWrt, or MilkFlint4 1.x, clear **Keep settings** for a clean install.
