<p align="center">
  <img src="milkflint/logo.svg" width="104" alt="MilkFlint4">
</p>

# MilkFlint4 2.3

This is my fork of [REFFIXX/MilkFlint4](https://github.com/REFFIXX/MilkFlint4), based on version **2.0.0**. It runs on the **GL.iNet Flint 4 (GL-BE14000)** and uses OpenWrt `main` with Linux 6.18.

[Download firmware](https://github.com/enginelesscc/MilkFlint4/releases) · [Release notes](docs/RELEASE-2.3.md) · [Report an issue](https://github.com/enginelesscc/MilkFlint4/issues)

## What changed in 2.3

- **OpenWrt** is now based on the December 21 snapshot with Linux 6.18.68.
- **Wi-Fi** can now switch to or from 160 MHz without restarting the radio in more cases.
- **Wireless uplinks** stay connected when the access point on the same radio requests a wider channel than the uplink supports.
- The **All devices** page no longer shows disconnected Wi-Fi devices as wired.
- **Network quality** and optional **Data usage** history survive restarts and upgrades when you keep settings.
- **Burrow VPN** now uses version 0.4.0. If Proton rejects a login, the page shows the reason when Proton provides one.

## Upgrading from an earlier build

**banIP applies its blocklists to WireGuard by default.** If you rely on WireGuard for remote access, upgrade while you have local access to the router. After upgrading, you can restore the exception under **banIP → Protection → Allow WireGuard from blocked addresses**. The [release notes](docs/RELEASE-2.3.md) explain which ports this affects.

## Installation

> [!IMPORTANT]
> Use only the **GL-BE14000 sysupgrade** image. Back up your settings and connect by Ethernet before you begin. When switching from GL.iNet firmware, official OpenWrt or MilkFlint4 1.x, clear **Keep settings** for a clean install. This erases your current configuration.

Download the `.bin` file from [this fork’s releases](https://github.com/enginelesscc/MilkFlint4/releases). Look for a name ending in `glinet_gl-be14000-squashfs-sysupgrade.bin`. Leave the bootloader and preloader unchanged.

### Install from the web interface

1. Open the firmware page for your current installation.

   | Current firmware | Where to go |
   | --- | --- |
   | GL.iNet or OpenWrt | LuCI → System → Backup / Flash Firmware |
   | MilkFlint4 | System → Upgrade |

2. Upload the sysupgrade image. Check the model and the **Keep settings** option before you confirm. Stop if the router rejects the image.
3. Allow about 3–5 minutes for the router to restart. Keep it connected to power throughout the upgrade.

### Install over SSH

For a clean install, rename the downloaded file to `sysupgrade.bin`. Run these commands on your computer. Replace the address with your router’s current LAN address if needed. GL.iNet firmware typically uses `192.168.8.1`, while OpenWrt and MilkFlint4 use `192.168.1.1` by default.

```sh
scp -O sysupgrade.bin root@192.168.8.1:/tmp/sysupgrade.bin
ssh root@192.168.8.1
```

On the router, check the board name and validate the image.

```sh
cat /tmp/sysinfo/board_name
sysupgrade -T /tmp/sysupgrade.bin
```

Continue only if the board name is `glinet,gl-be14000` and the image passes validation. The following command **erases the current configuration**.

```sh
sysupgrade -n /tmp/sysupgrade.bin
```

The SSH connection closes during the upgrade. Allow about 3–5 minutes for the router to restart.

### First boot

1. Connect your computer to a LAN port (`lan2` through `lan9`) and open [192.168.1.1](http://192.168.1.1).
2. Set the root password under **Security → Router access**. A clean installation starts without one.
3. Open **Wi-Fi → Networks & radios**. Choose the country where the router is installed, then set the network names and security for each band. On 6 GHz, choose WPA3 or Enhanced Open (OWE). OWE encrypts traffic without requiring a password. Separate 2.4 and 5 GHz networks still support WPA and WPA2.
4. To change the touchscreen brightness, lock timeout or clock, open **System → LCD Setup**.

### Restore GL.iNet firmware

Download the correct Flint 4 recovery image from [GL.iNet](https://dl.gl-inet.com/) and follow the [manufacturer’s U-Boot recovery instructions](https://docs.gl-inet.com/router/en/4/faq/debrick/). The Flint 4 touchscreen prompts you when the recovery page is ready.

## Included software

| Area | Features |
| --- | --- |
| Web interface | MilkFlint with the Monokai milk theme, page search with `Ctrl+K`, and LuCI |
| Wi-Fi | Wi-Fi 7, Multi-Link, nearby network scans, radar events, 802.11r/k/v roaming with usteer, and 802.11s mesh with mesh11sd |
| Networking | CAKE traffic shaping, firewall and port forwarding previews, multi-WAN with mwan3, dynamic DNS, GRE, UPnP and traffic statistics |
| DNS and filtering | AdGuard Home with persistent data in `/srv/adguardhome`, dnsproxy, dnsmasq-full and banIP |
| VPN | WireGuard and Burrow profiles for IVPN, Proton VPN, Mullvad and NordVPN |
| Touchscreen | GL.iNet panel interface with display and lock settings in MilkFlint |

The [upstream demo](https://milkflint.dk/demo/) shows the original interface. Some settings differ in this fork.

## Source and support

The [build workflow](.github/workflows/build-firmware.yml) uses the [Flint 4 configuration](milkflint/diffconfig). For local builds, run [`./milkflint/patch-burrow.sh`](milkflint/patch-burrow.sh) after `./scripts/feeds update -a`. It skips Burrow patches that are already present and stops if a patch conflicts.

For issues with this fork, include the firmware version and the steps that reproduce the problem. Remove passwords, private keys and account details from any logs you share.

Thanks to [REFFIXX](https://github.com/REFFIXX/MilkFlint4) and the [OpenWrt project](https://openwrt.org/). The [OpenWrt forum](https://forum.openwrt.org/) covers general setup and troubleshooting.

## License

OpenWrt is distributed under GPL-2.0. See [COPYING](COPYING) and [LICENSES](LICENSES/) for the license terms that apply to this tree.
