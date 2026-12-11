// A wifi-iface's radios, the one place that reads its `device` option. A
// band's own network names one radio; a Multi-Link (MLO) network names
// several (OpenWrt takes `device` as a list, or as one string of names
// separated by spaces) and has `mlo` set.
import { bool, list, type Section } from '@/lib/api/uci';

/** The radios a wifi-iface runs on: one for a band's network, two or more for an MLO network. */
export function ifaceRadios(s: Section | undefined): string[] {
  return list(s, 'device');
}

/** A Multi-Link network: one access point across several radios (`mlo` set). */
export function isMloIface(s: Section | undefined): boolean {
  return bool(s, 'mlo');
}

/** The wifi-iface runs on this radio, alone or as one link of an MLO network. */
export function ifaceOnRadio(s: Section | undefined, radio: string): boolean {
  return ifaceRadios(s).includes(radio);
}
