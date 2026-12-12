<p align="center">
  <img src="milkflint/logo.svg" width="140" alt="MilkFlint4 — four-facet flint, half full of milk">
</p>

<h1 align="center">MilkFlint4</h1>

<p align="center">
  <strong>Stock upstream OpenWrt <code>main</code> for Flint 4 + Monokai milk UI &amp; 6 curated addons</strong><br>
  <code>GL-BE14000</code> · MT7988A · <strong>kernel 6.18</strong> · Wi‑Fi 7 · 10G WAN · Monokai Touchscreen UI
</p>

<p align="center">
  <a href="https://milkflint.dk"><img src="https://img.shields.io/badge/website-milkflint.dk-ff6188?style=flat-square&labelColor=2d2a2e" alt="milkflint.dk"></a>
  <a href="https://milkflint.dk/demo/"><img src="https://img.shields.io/badge/live%20demo-try%20UI%20now-a9dc76?style=flat-square&labelColor=2d2a2e" alt="Live Demo"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/kernel-6.18-78dce8?style=flat-square&labelColor=2d2a2e" alt="kernel 6.18"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/roaming-802.11r%2Fk%2Fv-ff6188?style=flat-square&labelColor=2d2a2e" alt="Wi-Fi roaming"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/mesh-802.11s%20%2B%20usteer-ab9df2?style=flat-square&labelColor=2d2a2e" alt="802.11s mesh"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/theme-Monokai%20milk-fcfcfa?style=flat-square&labelColor=2d2a2e&color=ff6188" alt="Monokai milk"></a>
  <a href="https://github.com/REFFIXX/MilkFlint4/releases"><img src="https://img.shields.io/badge/LCD-touchscreen%20UI-ffd866?style=flat-square&labelColor=2d2a2e" alt="LCD touchscreen UI"></a>
  <a href="https://openwrt.org"><img src="https://img.shields.io/badge/base-OpenWrt%20main-fc9867?style=flat-square&labelColor=2d2a2e" alt="OpenWrt main"></a>
</p>

---

**MilkFlint4 2.0.0** is a clean rebase onto stock upstream **OpenWrt `main`** (kernel **6.18**) for the **GL.iNet Flint 4 (`GL-BE14000`)** — no custom kernel/hotplug/sysctl tweaks and SQM off by default. It ships upstream OpenWrt's hardware/driver baseline with **Monokai milk** as the first-boot UI and 6 focused addon stacks on top.

> [!IMPORTANT]
> **Clean install required — do NOT keep settings.**
> When flashing **2.0.0** (from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`), uncheck **Keep settings** in the web UI or pass `sysupgrade -n` over SSH.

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

Explore the **MilkFlint4 Monokai milk** router UI in your browser at **[milkflint.dk/demo/](https://milkflint.dk/demo/)** with **zero login required**.

<h2><img src="https://img.shields.io/badge/%E2%97%8F-a9dc76?style=flat-square" alt=""> What’s in the image</h2>

<table>
  <tr>
    <td width="170" align="center" valign="middle"><b>Base</b></td>
    <td>Stock upstream <b>OpenWrt <code>main</code></b> (kernel <b>6.18</b>, <code>glinet_gl-be14000</code>) — stock drivers, no custom kernel/hotplug/sysctl tweaks. Smart Queue Management (CAKE) is available under Speed &amp; latency and off by default.</td>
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

### 2.0.0

Clean rebase onto stock upstream **OpenWrt `main`** (kernel **6.18**) for **GL-BE14000 (Flint 4)**. Ships the Monokai milk web UI at first boot and the 6 addon stacks (**Firewall Previews &amp; Diagnostics**, **Wi‑Fi Radar / Health / Mesh**, **Persistent AdGuard Home**, **Burrow VPN `v0.3.0` + IVPN**, **banIP**, and **Monokai Touchscreen UI &amp; LCD Setup**) with no default SQM or custom kernel tweaks. **Clean install required (do not keep settings).** See [`docs/RELEASE-2.0.0.md`](docs/RELEASE-2.0.0.md).

<h2><img src="https://img.shields.io/badge/%E2%97%8F-fc9867?style=flat-square" alt=""> Install</h2>

### 1. Grab the image

From [Releases](https://github.com/REFFIXX/MilkFlint4/releases), download **only**:

```text
milkflint4-*-glinet_gl-be14000-squashfs-sysupgrade.bin
```

Do **not** flash a factory / preloader image through GL.iNet recovery — leave the stock bootloader alone.

### 2. Flash (web UI — easiest)

**Keep settings: OFF (required)** — do **not** keep settings when flashing **2.0.0** from GL.iNet stock, official OpenWrt, or MilkFlint4 `1.x`.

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
4. Wi‑Fi country defaults to **US**; use **WPA3** on 6 GHz.

### 5. Back to stock GL.iNet

Reset + power-on → recovery at `http://192.168.1.1` (PC at `192.168.1.2/24`) → vendor image from [dl.gl-inet.com](https://dl.gl-inet.com/).

<h2><img src="https://img.shields.io/badge/%E2%97%8F-78dce8?style=flat-square" alt=""> Support</h2>

* [milkflint.dk](https://milkflint.dk/) · [Live Interactive Demo](https://milkflint.dk/demo/)  
* [Releases](https://github.com/REFFIXX/MilkFlint4/releases)  
* [OpenWrt Forum](https://forum.openwrt.org)  
* Build / WSL notes: [`docs/DEV-WSL.md`](docs/DEV-WSL.md)  
* Upstream: [OpenWrt](https://openwrt.org)

<h2><img src="https://img.shields.io/badge/%E2%97%8F-ab9df2?style=flat-square" alt=""> License</h2>

GPL-2.0 as OpenWrt / MilkFlint — see `COPYING` and `LICENSES/`.
