# MilkFlint4 2.2.2

This release is for the GL.iNet Flint 4 (GL-BE14000). It builds on [this fork’s 2.2.0 release](RELEASE-2.2.0.md) and includes selected fixes from [REFFIXX/MilkFlint4 through 2.2.2](https://github.com/REFFIXX/MilkFlint4/commit/1c9f39ff704c23bbd1a8921ac755bc3b63ee6bcd).

## Web interface

- The sign-in page waits for its styles to load. On a first visit, you no longer see a flash of unstyled text. If the interface fails to load, you can retry with **Reload**.
- Use **VPN → WireGuard server** to connect to your home network while away. Use **VPN → WireGuard client** to route devices through a VPN provider. **Burrow VPN** still has its own page.
- If your public IP address can change, the WireGuard server page links to **Dynamic DNS** setup.
- The English and German interfaces have clearer setup instructions, status messages and error descriptions.

## Wi-Fi

- An access point could appear in a Wi-Fi scan even though devices could not join it. The router now checks the access point address (BSSID) against the selected band at startup. If the address is unsupported, the router logs it and uses the default address for that band.
- Leave the BSSID blank for automatic assignment. You can also set a custom address per band, including on guest and IoT networks. Saving a network clears the old random address setting.
- You can edit an existing guest or IoT network while it is off. Saving keeps it off and remembers which bands to use when you turn it back on.

## Touchscreen

- The firmware includes `udhcpsnoop` so the **Connected devices** page can show Wi-Fi devices and their DHCP names.
- In **LCD Setup**, clear **List background opacity** for a solid background. Enter `0` for a transparent background or `100` for half opacity.

## Firmware

The image includes kernel modules for bridge acceleration, GRE over IPv6 and the socket diagnostics used by `sing-box` and `ss`. You can install `sing-box` separately.
