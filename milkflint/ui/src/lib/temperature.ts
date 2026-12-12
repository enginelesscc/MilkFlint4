import type { NetworkInterface } from './api/network';
import type { Stats } from './api/stats';
import type { RadioStatus } from './api/wireless';
import { tr } from './i18n';

type Sensor = Stats['temperatures'][number];

export interface SensorRadio {
  phy: string | undefined;
  index: string | undefined;
  band: string | undefined;
}

/** OpenWrt gives each radio on a shared phy its own index, even with Wi-Fi off. */
export function sensorRadio(r: RadioStatus): SensorRadio {
  const band = r.config?.band;
  // Some status replies only expose the index in an interface like phy0.1-ap0.
  // A shared Multi-Link interface (ap-mld0) cannot identify an individual radio.
  const iface = r.interfaces?.find((i) => /^phy\d+\.\d+-/.test(i.ifname ?? ''))?.ifname;
  const [ifacePhy, ifaceIndex] = iface?.split(/[.-]/) ?? [];
  const phy = r.iwinfo?.phy ?? ifacePhy;
  const index = r.config?.radio;
  return {
    phy,
    index: index !== undefined ? String(index) : phy === ifacePhy ? ifaceIndex : undefined,
    band: band === '2g' ? '2.4 GHz' : band === '5g' ? '5 GHz' : band === '6g' ? '6 GHz' : band === '60g' ? '60 GHz' : band,
  };
}

/** "WAN port", "LAN 1 port", "Wi-Fi 5 GHz", "CPU": what the sensor measures, rather than its driver's name. */
export function sensorLabel(
  t: Sensor,
  wan: Pick<NetworkInterface, 'device' | 'l3_device'> | undefined,
  radios: readonly SensorRadio[],
): string {
  if (typeof t.port === 'string') {
    if (t.port === wan?.device || t.port === wan?.l3_device) return tr('WAN port');
    const lan = /^lan(\d+)$/.exec(t.port);
    return lan === null ? `Port ${t.port}` : tr('LAN {0} port', lan[1] ?? '');
  }
  if (typeof t.wiphy === 'string') {
    // mt7996 reports e.g. mt7996_phy0.2. The suffix is the radio index,
    // independent of the order of the sensors and the UCI section names.
    const id = /(?:^|[_-])(phy\d+)\.(\d+)(?:\s|$)/.exec(t.name);
    const index = id?.[1] === t.wiphy ? id[2] : undefined;
    const matches = radios.filter((r) => r.phy === t.wiphy && (index === undefined || r.index === index));
    const band = matches.length === 1 ? matches[0]?.band : undefined;
    if (band !== undefined) return tr('Wi-Fi {0}', band === '2.4 GHz' ? tr('2.4 GHz') : band);
    // Keep an unidentified sensor distinct instead of guessing the first band.
    const fallback = index !== undefined ? `${t.wiphy}.${index}` : matches.length > 1 ? t.name : t.wiphy;
    return tr('Wi-Fi ({0})', fallback);
  }
  return /cpu/i.test(t.name) ? 'CPU' : t.name;
}
