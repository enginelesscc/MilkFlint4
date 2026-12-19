# MilkFlint4 2.2.7

This release is for the GL.iNet Flint 4 (GL-BE14000). It builds on [2.2.2](RELEASE-2.2.2.md) and includes selected fixes from [REFFIXX/MilkFlint4 through 2.2.7](https://github.com/REFFIXX/MilkFlint4/commit/a4f6681d782942191597c334a75d5e4dea357ad2).

## Before you upgrade

**If you rely on WireGuard for remote access, upgrade while you have local access to the router.** Earlier versions automatically let WireGuard traffic through from blocked addresses. In 2.2.7, banIP applies country and address blocks to WireGuard by default.

After upgrading, you can restore the exception under **banIP → Protection → Allow WireGuard from blocked addresses**. It applies only to UDP ports where the router listens for WireGuard connections. Forwarded ports keep their existing rules. Allowlist-only mode disables the exception.

## Internet and Wi-Fi

- **Home** shows all ten ports in the order printed on the router. It identifies the WAN port even when the connection uses a named VLAN. **Internet** shows the negotiated link speed when available.
- Changing the WAN VLAN keeps the cloned MAC address, device MTU and Smart Queue settings. PPPoE keeps its own MTU. IPv6 status follows the active connection.
- **Smart Queue** and **Guest Wi-Fi** warn you when hardware offloading would bypass a speed limit. You can turn it off when you save.
- The MU-MIMO switch changes only the selected band. Wi-Fi scans can show networks that do not report a channel width.
- The Wi-Fi driver finishes radio setup before the interfaces start. It also handles incomplete transmit notifications and corrects power limits for two high-speed VHT rates.

## Operating mode

MilkFlint saves the router configuration before it adds the WAN port to the LAN bridge. Switching back restores the WAN queues and leaves unrelated queues alone. If a switch fails, MilkFlint tries to restore the previous settings and reports the result when you reconnect.

## VPN and filtering

- You can edit each device’s preshared key on the **WireGuard server** page. Use the same key on the device.
- The **WireGuard client** reports unreadable profiles and lets you retry a failed save. Editing an inactive profile leaves the active tunnel connected.
- **Burrow VPN** can register a key on the first connection. Burrow is now at version 0.3.2.
- **Content filtering** preserves lists and rules you added in AdGuard Home. The AdGuard Home page tells you whether DNS requests are blocked or answered without filtering during an outage.

## Updates

- The **Upgrade** page checks that the entire file arrived before validating it. It selects **Keep settings** by default for recognised MilkFlint4 2.x upgrades on the Flint 4 when the router allows it.
- The package manager no longer requests a missing Burrow repository. This fork updates AdGuard Home with the firmware and includes `dnsproxy` 0.87.1.
