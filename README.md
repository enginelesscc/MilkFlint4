<p align="center">
  <img src="milkflint/logo.svg" width="104" alt="MilkFlint4">
</p>

# MilkFlint4 3.2.2

This is OpenWrt firmware for the **GL.iNet Flint 4 (GL-BE14000)**. I started this fork with [REFFIXX’s MilkFlint4 2.0.0](https://github.com/REFFIXX/MilkFlint4/tree/2dbdab43b69626789009244f6611348df7925f13) and maintain it on OpenWrt `main`. I bring over fixes from the original project when they apply here.

[Download firmware](https://github.com/enginelesscc/MilkFlint4/releases) · [Release notes](docs/RELEASE-3.2.2.md) · [Report an issue](https://github.com/enginelesscc/MilkFlint4/issues)

## How the two builds differ

Both builds use version **3.2.2** and the same filename format. Check the repository name before downloading, especially if you use LuCI apps or a specific VPN provider.

| Area | This fork (enginelesscc) | [Original MilkFlint4 (REFFIXX)](https://github.com/REFFIXX/MilkFlint4/tree/71dfb01a87d00ee9351329394435b4a336196cce) |
| --- | --- | --- |
| Web interface | Choose English or German on the sign-in page. Opening `/cgi-bin/luci` takes you back to MilkFlint. | English interface with a LuCI access switch and app launcher. |
| Guest networks and VLANs | Use **Guest Wi-Fi** for visitors and smart devices. Manage VLANs and bridges under **Interfaces & devices**. | Also has dedicated **IoT Wi-Fi** and **VLANs & ports** pages. |
| Wi-Fi transmit power | The menu lists power levels the radio supports. With the channel set to **Auto**, it uses the lowest known limit across available channels. | You can request up to 30 dBm. The driver enforces the actual limit. |
| IPv6 gateway | Automatic detection is the default. You can change it under **IPv6 → More settings**. | By default, the router advertises itself as a gateway even with only a local IPv6 prefix. |
| VPN | WireGuard and Burrow profiles for IVPN, Mullvad, NordVPN and Proton VPN. | Also includes AirVPN and Tailscale. |
| Backups | Settings take priority in the downloaded backup. The router adds optional logs and filter lists if space permits. | You can also save and restore configuration snapshots on the router. |
| Upgrades | **Keep settings** is on by default for recognised upgrades within 3.x and off across major versions. | **Keep settings** is on by default even when the major version changes. |
| Kernel and Wi-Fi driver | Linux 6.18.68 and `mt76` from December 17, 2026. | Linux 6.18.66 and `mt76` from October 28, 2026. |

The original also has pages for **Live traffic**, **USB sharing**, **Software & packages**, **Firewall Log** and **Performance tuning**. In this fork, use **Data usage** for traffic totals by device and **Network quality** for latency and DNS history.

## Installation

> [!IMPORTANT]
> Use only the **GL-BE14000 sysupgrade** image from [this fork’s releases](https://github.com/enginelesscc/MilkFlint4/releases). Look for a filename ending in `glinet_gl-be14000-squashfs-sysupgrade.bin`. Leave the bootloader and preloader unchanged.

Back up your settings and connect by Ethernet. Check **Keep settings** before you confirm. **If it is off, installation erases your configuration.**

| Current firmware | Keep settings |
| --- | --- |
| This fork, 3.x | Leave it on to keep your setup if the router allows it. |
| This fork, 2.x | Turn it on to keep your setup. Some 2.x versions leave it off by default. |
| Original MilkFlint4, 2.x or 3.x | Check the [feature comparison](#how-the-two-builds-differ) first. If you connect through Tailscale, arrange another way to reach the router before switching. |
| GL.iNet firmware, official OpenWrt or MilkFlint4 1.x | Leave it off and set up the router again. |

**If you use WireGuard for remote access, upgrade while you have local access to the router.** When enabled, banIP applies its blocklists to WireGuard by default. If you need an exception, turn on **banIP → Protection → Allow WireGuard from blocked addresses**. It applies only to WireGuard ports on the router.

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

## What both builds include

| Area | Features |
| --- | --- |
| Web interface | MilkFlint with the Monokai milk theme and page search with `Ctrl+K` |
| Wi-Fi | Wi-Fi 7, Multi-Link, nearby network scans, radar events, 802.11r/k/v roaming with usteer, and 802.11s mesh with mesh11sd |
| Networking | CAKE traffic shaping, firewall and port forwarding previews, multi-WAN with mwan3, dynamic DNS, GRE, UPnP and traffic statistics |
| DNS and filtering | AdGuard Home with persistent data in `/srv/adguardhome`, dnsproxy, dnsmasq-full and banIP |
| VPN | WireGuard and Burrow profiles for IVPN, Proton VPN, Mullvad and NordVPN |
| Touchscreen | GL.iNet panel interface with display and lock settings in MilkFlint |

The [online demo](https://milkflint.dk/demo/) shows the original MilkFlint4 interface.

## Source and support

The [build workflow](.github/workflows/build-firmware.yml) uses the [Flint 4 configuration](milkflint/diffconfig). For local builds, run [`./milkflint/patch-burrow.sh`](milkflint/patch-burrow.sh) after `./scripts/feeds update -a`. It skips Burrow patches that are already present and stops if a patch conflicts.

For issues with this fork, include the firmware version and the steps that reproduce the problem. Remove passwords, private keys and account details from any logs you share.

Thanks to [REFFIXX](https://github.com/REFFIXX/MilkFlint4) and the [OpenWrt project](https://openwrt.org/). The [OpenWrt forum](https://forum.openwrt.org/) covers general setup and troubleshooting.

## License

OpenWrt is distributed under GPL-2.0. See [COPYING](COPYING) and [LICENSES](LICENSES/) for the license terms that apply to this tree.
