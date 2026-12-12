<p align="center">
  <img src="milkflint/logo.svg" width="140" alt="MilkFlint4 — four-facet flint, half full of milk">
</p>

<h1 align="center">MilkFlint4 2.1.0</h1>

<p align="center">
  <strong>An independent fork of <a href="https://github.com/REFFIXX/MilkFlint4">REFFIXX/MilkFlint4</a> for the GL.iNet Flint 4</strong><br>
  <code>GL-BE14000</code> · MT7988A · <strong>kernel 6.18</strong> · Wi‑Fi 7 · 10G WAN · Monokai Touchscreen UI
</p>

<p align="center">
  <a href="https://milkflint.dk"><img src="https://img.shields.io/badge/website-milkflint.dk-ff6188?style=flat-square&labelColor=2d2a2e" alt="milkflint.dk"></a>
  <a href="https://milkflint.dk/demo/"><img src="https://img.shields.io/badge/live%20demo-try%20UI%20now-a9dc76?style=flat-square&labelColor=2d2a2e" alt="Live Demo"></a>
  <a href="https://github.com/enginelesscc/MilkFlint4/releases"><img src="https://img.shields.io/badge/kernel-6.18-78dce8?style=flat-square&labelColor=2d2a2e" alt="kernel 6.18"></a>
  <a href="https://github.com/enginelesscc/MilkFlint4/releases"><img src="https://img.shields.io/badge/roaming-802.11r%2Fk%2Fv-ff6188?style=flat-square&labelColor=2d2a2e" alt="Wi-Fi roaming"></a>
  <a href="https://github.com/enginelesscc/MilkFlint4/releases"><img src="https://img.shields.io/badge/mesh-802.11s%20%2B%20usteer-ab9df2?style=flat-square&labelColor=2d2a2e" alt="802.11s mesh"></a>
  <a href="https://github.com/enginelesscc/MilkFlint4/releases"><img src="https://img.shields.io/badge/theme-Monokai%20milk-fcfcfa?style=flat-square&labelColor=2d2a2e&color=ff6188" alt="Monokai milk"></a>
  <a href="https://github.com/enginelesscc/MilkFlint4/releases"><img src="https://img.shields.io/badge/LCD-touchscreen%20UI-ffd866?style=flat-square&labelColor=2d2a2e" alt="LCD touchscreen UI"></a>
  <a href="https://openwrt.org"><img src="https://img.shields.io/badge/base-OpenWrt%20main-fc9867?style=flat-square&labelColor=2d2a2e" alt="OpenWrt main"></a>
</p>

---

**[enginelesscc/MilkFlint4](https://github.com/enginelesscc/MilkFlint4)** is my fork of [REFFIXX/MilkFlint4](https://github.com/REFFIXX/MilkFlint4), based on its **2.0.0** version. This fork uses the same OpenWrt `main` base with Linux 6.18 and the Monokai milk web interface for the **GL.iNet Flint 4 (GL-BE14000)**. Version **2.1.0** and the changes below belong to this fork.

> [!IMPORTANT]
> **Clean install required — do NOT keep settings.**
> When flashing **2.1.0** (from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`), uncheck **Keep settings** in the web UI or pass `sysupgrade -n` over SSH.

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ff6188?style=flat-square" alt=""> Features</h2>

<table>
  <tr>
    <td width="50%" valign="top">
      <p><b>1. Firewall Previews &amp; Diagnostics</b><br>
      Plain-English Firewall &amp; Port Forward <em>Change previews</em>, built-in Ping / Traceroute / DNS / Route lookup, UPnP IPv6 pinholes (<code>miniupnpd-nftables</code>), <code>nlbwmon</code>, Dynamic DNS, GRE, and Multi-WAN (<code>mwan3</code>).</p>
    </td>
    <td width="50%" valign="top">
      <p><b>2. Wi‑Fi Radar, Health &amp; Mesh</b><br>
      Polar nearby-network radar, 5 GHz DFS radar scanner, weakest-client ranking, 802.11r/k/v + <code>usteer</code>, and <code>mesh11sd</code> (quiet until configured).</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><b>3. Persistent AdGuard Home</b><br>
      Native AdGuard Home integration with work directory and query history persisted on <code>/srv/adguardhome</code>, plus <code>dnsproxy</code> and <code>dnsmasq-full</code> (<code>nftset</code> domain bypass).</p>
    </td>
    <td width="50%" valign="top">
      <p><b>4. Burrow VPN (latest upstream) &amp; IVPN</b><br>
      Direct <b>IVPN</b> Account ID + 2FA sign-in (MultiHop &amp; AntiTracker DNS) alongside <b>ProtonVPN</b>, <b>Mullvad</b>, <b>NordVPN</b>, and generic WireGuard — with kill switch, custom DNS, IPv6 policy, and watchdog recovery.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p><b>5. banIP Firewall &amp; Feeds</b><br>
      Kernel nftables IP blocking with live drop graphs, curated FireHOL / Threat / DoH / Bogon feeds, IP lookup, auto-blocklist, and automatic <code>wg_out</code> interface cleanup &amp; restart after VPN removal.</p>
    </td>
    <td width="50%" valign="top">
      <p><b>6. Monokai Touchscreen UI &amp; LCD Setup</b><br>
      Interactive <code>glinet-panel-ui</code> touchscreen styled in <b>Monokai milk</b>, plus <b>System → LCD Setup</b> for brightness, sleep timeout, auto-lock, 24‑hour clock, temperature units, weather coordinates, and scheduled wake/blank/idle.</p>
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <p><b>Monokai milk Web UI (Default at First Boot)</b><br>
      Served immediately at <code>/</code> after flash · zero-flash dark boot · QHD/4K scaling · <code>Ctrl+K</code> search · Honey milk, Plain milk, Moss, and Minimamilk one click away.</p>
    </td>
  </tr>
</table>

<h2><img src="https://img.shields.io/badge/%E2%97%8F-a9dc76?style=flat-square" alt=""> Live Interactive Demo</h2>

The [upstream demo](https://milkflint.dk/demo/) shows the Monokai milk interface. It may differ from this fork.

<h2><img src="https://img.shields.io/badge/%E2%97%8F-a9dc76?style=flat-square" alt=""> What’s in the image</h2>

<table>
  <tr>
    <td width="170" align="center" valign="middle"><b>Base</b></td>
    <td><b>OpenWrt <code>main</code></b> (kernel <b>6.18</b>, <code>glinet_gl-be14000</code>). Smart Queue Management (CAKE) is available under Speed &amp; latency and off by default.</td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>UI &amp; Theme</b></td>
    <td><code>milkflint-ui</code> (<b>Monokai milk</b> default at <code>/</code>), <code>milkflint-bcrypt</code>, <code>luci</code>, <code>luci-ssl</code>, <code>luci-theme-footstrap</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Diagnostics &amp; Net</b></td>
    <td><code>miniupnpd-nftables</code>, <code>nlbwmon</code>, <code>ddns-scripts</code>, <code>gre</code>, <code>mwan3</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Wi‑Fi &amp; Mesh</b></td>
    <td><code>wpad-mbedtls</code>, <code>usteer</code>, <code>mesh11sd</code>, <code>ip-full</code>, <code>vxlan</code>, <code>kmod-nft-bridge</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>DNS &amp; Filtering</b></td>
    <td><code>adguardhome</code> (<code>/srv/adguardhome</code>), <code>dnsproxy</code>, <code>dnsmasq-full</code> (<code>nftset</code>), <code>banip</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Burrow VPN</b></td>
    <td><code>burrow</code> (latest upstream <code>v0.3.0</code> + <code>9b8b1bc</code>), <code>burrow-proton</code>, <code>burrow-ivpn</code>, <code>burrow-mullvad</code>, <code>burrow-nord</code>, <code>burrow-wireguard</code></td>
  </tr>
  <tr>
    <td width="170" align="center" valign="middle"><b>Touchscreen LCD</b></td>
    <td><code>glinet-panel-ui</code> (Monokai milk LVGL theme) + <code>milkflint4-lcd-control</code></td>
  </tr>
</table>

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ffd866?style=flat-square" alt=""> Releases</h2>

### [2.1.0](docs/RELEASE-2.1.0.md)

This fork restores **Speed &amp; latency → Smart Queue**, which starts off. It also improves log navigation and crash dates, shows the bands used by Multi-Link clients, checks Wi-Fi security by band, and keeps mesh11sd in sync with its switch.

### Upstream 2.0.0

[REFFIXX/MilkFlint4](https://github.com/REFFIXX/MilkFlint4) rebased the Flint 4 firmware on OpenWrt `main` with kernel 6.18. This is the starting point for the fork.

<h2><img src="https://img.shields.io/badge/%E2%97%8F-fc9867?style=flat-square" alt=""> Install</h2>

### 1. Grab the image

Look for the GL-BE14000 sysupgrade image on [this fork’s releases page](https://github.com/enginelesscc/MilkFlint4/releases). Its filename follows this pattern.

```text
milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
```

Do **not** flash a factory / preloader image through GL.iNet recovery — leave the stock bootloader alone.

### 2. Flash (web UI — easiest)

**Keep settings: OFF (required)** — do **not** keep settings when flashing **2.1.0** from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`.

| You’re on | Open | What to do |
|---|---|---|
| **GL.iNet stock** | LuCI → **System → Backup / Flash Firmware** | Upload the `.bin` · **uncheck** Keep settings · flash |
| **Official OpenWrt** | **System → Backup / Flash Firmware** | Upload the `.bin` · **uncheck** Keep settings · flash |
| **MilkFlint4 `1.x`** | **System → Upgrade → Local Upgrade** | Upload the `.bin` · **uncheck** Keep settings · flash |

Wait **3–5 minutes**. The router reboots directly into the **Monokai milk** web UI.

### 3. Flash (SSH — optional)

**From GL.iNet stock** (`192.168.8.1`):

```sh
scp -O milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin root@192.168.8.1:/tmp/
ssh root@192.168.8.1
cat /tmp/sysinfo/board_name    # must print: glinet,gl-be14000
sysupgrade -T /tmp/milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
sysupgrade -n /tmp/milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
```

**From OpenWrt / MilkFlint4 (`192.168.1.1`):**

```sh
sysupgrade -n /tmp/milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
```

SSH drops mid-flash — that’s normal. Wait **3–5 minutes**.

### 4. First boot

1. Cable into any `lan2`–`lan9`.
2. Open `http://192.168.1.1` — it loads straight into the **Monokai milk** UI with an empty root password; set one under **Admin Password**.
3. Front panel boots into the interactive **Monokai milk** touchscreen UI (customize brightness, sleep, auto-lock, clock, and weather in **System → LCD Setup**).
4. Select your Wi-Fi country before enabling the radios. Use **WPA3** or **Enhanced Open (OWE)** on 6 GHz.

### 5. Back to stock GL.iNet

Reset + power-on → recovery at `http://192.168.1.1` (PC at `192.168.1.2/24`) → vendor image from [dl.gl-inet.com](https://dl.gl-inet.com/).

<h2><img src="https://img.shields.io/badge/%E2%97%8F-78dce8?style=flat-square" alt=""> Support</h2>

* [milkflint.dk](https://milkflint.dk/) · [Live Interactive Demo](https://milkflint.dk/demo/)  
* [Fork releases](https://github.com/enginelesscc/MilkFlint4/releases)
* [OpenWrt Forum](https://forum.openwrt.org)  
* [Firmware build workflow](.github/workflows/build-firmware.yml)
* [REFFIXX/MilkFlint4](https://github.com/REFFIXX/MilkFlint4) and [OpenWrt](https://openwrt.org) are the upstream projects.

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ab9df2?style=flat-square" alt=""> License</h2>

GPL-2.0 as OpenWrt / MilkFlint — see `COPYING` and `LICENSES/`.
