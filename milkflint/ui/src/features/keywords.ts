// Other words people use for what each page does, so the menu's search finds
// "QoS" on Smart Queue and "SSID" on Networks & radios. Lower case. Pages out
// of the menu aren't searched: their words go on the tab or card they became
// (sections.ts).
import type { FeatureId } from './ids';

export const keywords: Partial<Readonly<Record<FeatureId, string>>> = {
  dashboard: 'overview status dashboard home startseite übersicht',
  internet: 'wan pppoe dhcp vlan provider isp connection zugangsdaten anbieter internetzugang',
  dns: 'resolver nameserver doh dot quad9 cloudflare pi-hole encrypted',
  mode: 'access point ap bridge router mode',
  wifi: 'wireless ssid password network name channel band 2.4 5 ghz radio country transmit power dfs funkkanal funknetz wlan netzwerkschlüssel wlan-schlüssel kennwort passwort sendeleistung funkband',
  'wifi-guest': 'guest visitors smart home iot qr isolation gast gäste gastnetz gastzugang',
  'wifi-roaming': 'roaming handoff fast transition 802.11r 802.11k 802.11v usteer mobility domain steering',
  'wifi-health': 'wifi health signal weak clients snr roaming steering disconnects link quality mesh radios',
  mesh: 'mesh 802.11s mesh11sd backhaul portal peer access point',
  'wifi-scan': 'scan neighbours nearby interference channel survey radar dfs weather',
  clients:
    'devices dhcp leases reserve block rename hostname mac first seen speed heimnetz geräte netzwerkverbindungen sperren umbenennen',
  'device-control':
    'parental controls zugangsprofile kinder zeitschaltung sperren kids children family bedtime schedule pause internet block screen time safesearch youtube',
  lan: 'lan dhcp range subnet router address ip leases connections conntrack slaac',
  ipv6: 'ipv6 slaac dhcpv6 prefix delegation ula',
  'network-devices': 'interfaces devices mac address macaddr clone override mtu vlan 802.1q bridge ports stp promisc',
  'static-routes': 'static routes routing gateway cidr table metric onlink',
  'remote-access': 'wireguard vpn server remote access fernzugriff phone laptop away from home',
  'vpn-client': 'wireguard vpn client provider privacy',
  'network-quality': 'ping jitter loss latency monitor quality',
  'network-diagnostics': 'diagnostics ping traceroute nslookup dns lookup route table arp ndp neighbour neighbor wan health',
  notifications: 'notifications ntfy alert event interface down device joined webhook push',
  'burrow-vpn': 'burrow vpn wireguard mullvad proton nord rotation kill switch provider',
  'test-bench': 'test speed devices together benchmark',
  'data-statistics': 'bandwidth usage traffic data totals nlbwmon history 24 hours',
  sqm: 'qos sqm smart queue management cake bufferbloat shaping latency speed limit',
  tuning: 'leistung optimierung performance rss rps gro offload steering irq cores',
  firewall: 'rules ports zones nat block forward allow drop reject preview exposure',
  'content-filtering':
    'content filter filtering parental controls categories adult gambling malware social media games youtube tiktok roblox safesearch blocklist allowlist doh dot bypass',
  adguardhome: 'ads adblock filtering dns blocklist trackers',
  banip: 'blocklist ban ip country asn threats',
  upnp: 'upnp nat-pmp pcp ipv6 pinholes ports games console',
  'port-forwards': 'port forward freigaben weiterleitung portweiterleitung nat dmz open ports games console camera server',
  'dynamic-dns': 'dynamic dns dyndns ddns hostname domain cloudflare ddclient WAN changing address selfhosting',
  'wifi-driver':
    'airtime fairness twt target wake time spatial reuse bss colour mu edca mu-mimo mimo ofdma muru downlink uplink multicast dscp qos map beamforming driver',
  'system-overview': 'hardware model firmware memory storage about',
  startup: 'init services init.d rc.local boot enable disable start stop restart reload daemon',
  'admin-password':
    'root login password kennwort passwort benutzer anmeldung zugang ssh luci https certificate tls ssl router access',
  upgrade: 'firmware aktualisierung aktualisieren update sysupgrade flash image',
  time: 'hostname name uhrzeit zeitzone zeitserver time zone ntp clock',
  'lcd-setup': 'lcd panel display splash slideshow screen front',
  schedules: 'cron crontab reboot restart schedule wifi off command job timer',
  themes: 'theme appearance look colour color colours colors palette dark light mode honey plain custom accent contrast',
  logs: 'syslog protokoll systemprotokoll kernel log crash kfence debug',
  'backup-reset':
    'backup restore factory reset restart reboot sicherung wiederherstellen werkseinstellungen zurücksetzen neustart neu starten',
};
