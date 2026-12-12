// What each DSCP mark gets on Wi-Fi: hostapd's qos_map_set, which mac80211 goes
// by for what the router sends and devices are told for what they send.
// Unset is the image's default, RFC 8325 for Wi-Fi at the network's edge
// (wifi-scripts): each mark in use as an exception over UP 0, nothing
// at UP 7. OpenWrt's own map has every value from 48 up on the voice queue.

import { tr } from '@/lib/i18n';
export type QosMapChoice = 'edge' | 'openwrt' | 'custom';

export const OPENWRT_QOS_MAP = '0,0,2,16,1,1,255,255,18,22,24,38,40,40,44,46,48,56';

export function qosMapChoice(value: string): QosMapChoice {
  return value === '' ? 'edge' : value === OPENWRT_QOS_MAP ? 'openwrt' : 'custom';
}

/** qos_map_set for a choice; undefined: unset, the image's default */
export function qosMapValue(choice: Exclude<QosMapChoice, 'custom'>): string | undefined {
  return choice === 'edge' ? undefined : OPENWRT_QOS_MAP;
}

export function qosMapHint(choice: QosMapChoice): string {
  switch (choice) {
    case 'edge':
      return tr(
        'Uses the RFC 8325 priority mapping for voice, video and background traffic. The router treats network control marks as regular traffic.',
      );
    case 'openwrt':
      return tr('OpenWrt’s default map gives voice priority to packets marked as network control or higher.');
    case 'custom':
      return tr('A custom qos_map_set is already configured. Select another map to replace it.');
  }
}
