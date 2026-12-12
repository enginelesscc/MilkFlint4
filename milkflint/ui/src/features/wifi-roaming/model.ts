import { tr } from '@/lib/i18n';
import { bool, type Change, list, type Section, str } from '@/lib/api/uci';
import { ifaceRadios, isMloIface } from '@/lib/wifi-iface';
import { isGuestIface } from '../wifi-guest/guest';

export interface ApIface {
  name: string;
  ssid: string;
  device: string;
  disabled: boolean;
}

export interface RoamingForm {
  /** Apply FT/k/v to every AP interface (non-guest). */
  applyAll: boolean;
  /** Named wifi-iface sections to update when applyAll is false. */
  selected: string[];
  ieee80211r: boolean;
  mobilityDomain: string;
  ftOverDs: boolean;
  ieee80211k: boolean;
  bssTransition: boolean;
  usteer: boolean;
}

const isAp = (s: Section): boolean => s['.type'] === 'wifi-iface' && (str(s, 'mode') ?? 'ap') === 'ap';

/**
 * The access points roaming is written to: every one but the guest networks'
 * and the Multi-Link (MLO) network's. The MLO network is left as Networks &
 * radios set it: roaming between its own links is part of MLO already, and
 * Fast Transition on a multi-link access point is untested on this router.
 */
export function listApIfaces(wireless: Section[]): ApIface[] {
  return wireless
    .filter(isAp)
    .filter((s) => !isGuestIface(s) && !isMloIface(s))
    .map((s) => ({
      name: s['.name'],
      ssid: str(s, 'ssid') ?? s['.name'],
      device: ifaceRadios(s)[0] ?? '',
      disabled: bool(s, 'disabled'),
    }));
}

/** The Multi-Link (MLO) access points roaming leaves alone, for the page to say so. */
export function mloApIfaces(wireless: Section[]): ApIface[] {
  return wireless
    .filter((s) => isAp(s) && isMloIface(s) && !isGuestIface(s))
    .map((s) => ({
      name: s['.name'],
      ssid: str(s, 'ssid') ?? s['.name'],
      device: ifaceRadios(s).join(' '),
      disabled: bool(s, 'disabled'),
    }));
}

function roamingMeta(milkflint: Section[]): Section | undefined {
  return milkflint.find((s) => s['.name'] === 'roaming' || s['.type'] === 'roaming');
}

function sampleIface(wireless: Section[], aps: ApIface[], applyAll: boolean, selected: string[]): Section | undefined {
  const prefer = !applyAll && selected.length > 0 ? selected : aps.map((a) => a.name);
  for (const name of prefer) {
    const s = wireless.find((sec) => sec['.name'] === name);
    if (s !== undefined) return s;
  }
  return undefined;
}

function readUsteerEnabled(usteer: readonly Section[]): boolean {
  const sections = usteer.filter((s) => s['.type'] === 'usteer' || s['.name'] === 'usteer');
  const sec = sections.at(-1) ?? usteer.at(-1);
  if (sec === undefined) return false;
  if (str(sec, 'enabled') !== undefined) return bool(sec, 'enabled', true);
  if (str(sec, 'disabled') !== undefined) return !bool(sec, 'disabled', true);
  // Upstream /etc/init.d/usteer defaults ENABLED=1 when neither enabled nor disabled is set.
  return true;
}

export function readForm(wireless: Section[], usteer: Section[], milkflint: Section[] = []): RoamingForm {
  const aps = listApIfaces(wireless);
  const meta = roamingMeta(milkflint);
  const applyAll = meta === undefined ? true : bool(meta, 'apply_all', true);
  // When apply_all is off, keep an intentionally empty iface list empty —
  // do not fall back to every AP (that would re-apply roaming on next save).
  const saved = list(meta, 'iface').filter((n) => aps.some((a) => a.name === n));
  const allNames = aps.map((a) => a.name);
  const selected = applyAll ? allNames : saved;
  const sample = sampleIface(wireless, aps, applyAll, selected);
  return {
    applyAll,
    selected,
    ieee80211r: bool(sample, 'ieee80211r'),
    mobilityDomain: (str(sample, 'mobility_domain') ?? '4f57').slice(0, 4).toLowerCase(),
    ftOverDs: bool(sample, 'ft_over_ds', true),
    ieee80211k: bool(sample, 'ieee80211k'),
    bssTransition: bool(sample, 'bss_transition'),
    usteer: readUsteerEnabled(usteer),
  };
}

export function validateMobilityDomain(v: string): string | undefined {
  if (!/^[0-9a-fA-F]{4}$/.test(v)) return tr('Use exactly 4 hex digits (0–9, a–f).');
  return undefined;
}

/** Block a save that would write roaming nowhere while “All AP networks” is off. */
export function validateSelection(form: RoamingForm): string | undefined {
  if (!form.applyAll && form.selected.length === 0) {
    return tr('Select at least one network, or turn on All AP networks.');
  }
  return undefined;
}

function hadRoaming(s: Section | undefined): boolean {
  return bool(s, 'ieee80211r') || bool(s, 'ieee80211k') || bool(s, 'bss_transition');
}

export function toChanges(form: RoamingForm, wireless: Section[], usteer: Section[], milkflint: Section[] = []): Change[] {
  const changes: Change[] = [];
  const aps = listApIfaces(wireless);
  const targets = form.applyAll ? aps.map((a) => a.name) : form.selected.filter((n) => aps.some((a) => a.name === n));
  const targetSet = new Set(targets);

  const values: Record<string, string> = {
    ieee80211r: form.ieee80211r ? '1' : '0',
    ieee80211k: form.ieee80211k ? '1' : '0',
    bss_transition: form.bssTransition ? '1' : '0',
  };
  if (form.ieee80211r) {
    values['mobility_domain'] = form.mobilityDomain.toLowerCase();
    values['ft_over_ds'] = form.ftOverDs ? '1' : '0';
    // Do not set nasid here: it must be unique per AP (PMK-R0 key holder).
    // When unset, hostapd uses the interface BSSID, which is unique.
  }

  for (const name of targets) {
    const perIface = { ...values };
    changes.push({ op: 'set', config: 'wireless', section: name, values: perIface });
    if (form.ieee80211r) {
      // Drop a shared mobility-domain nasid left by older MilkFlint builds.
      const existing = wireless.find((s) => s['.name'] === name);
      const nasid = str(existing, 'nasid');
      if (nasid?.toLowerCase() === form.mobilityDomain.toLowerCase()) {
        changes.push({ op: 'unset', config: 'wireless', section: name, options: ['nasid'] });
      }
    }
  }

  // Deselected APs that still have FT/k/v would keep roaming despite the UI.
  if (!form.applyAll) {
    for (const ap of aps) {
      if (targetSet.has(ap.name)) continue;
      const existing = wireless.find((s) => s['.name'] === ap.name);
      if (!hadRoaming(existing)) continue;
      changes.push({
        op: 'set',
        config: 'wireless',
        section: ap.name,
        values: { ieee80211r: '0', ieee80211k: '0', bss_transition: '0' },
      });
    }
  }

  const usteerSections = usteer.filter((s) => s['.type'] === 'usteer' || s['.name'] === 'usteer');
  const usteerEnabled = form.usteer ? '1' : '0';
  if (usteerSections.length > 0) {
    for (const sec of usteerSections) {
      changes.push({ op: 'set', config: 'usteer', section: sec['.name'], values: { enabled: usteerEnabled } });
      if (str(sec, 'disabled') !== undefined) {
        changes.push({ op: 'unset', config: 'usteer', section: sec['.name'], options: ['disabled'] });
      }
    }
  } else if (form.usteer) {
    changes.push({
      op: 'add',
      config: 'usteer',
      type: 'usteer',
      values: { enabled: '1' },
    });
  }

  // Persist which SSIDs get roaming so "All AP networks" survives reload.
  const meta = roamingMeta(milkflint);
  const metaValues: Record<string, string | string[]> = {
    apply_all: form.applyAll ? '1' : '0',
  };
  if (!form.applyAll) metaValues['iface'] = targets;
  if (meta === undefined) {
    changes.push({ op: 'add', config: 'milkflint', type: 'roaming', name: 'roaming', values: metaValues });
  } else {
    changes.push({ op: 'set', config: 'milkflint', section: meta['.name'], values: metaValues });
    if (form.applyAll && list(meta, 'iface').length > 0) {
      changes.push({ op: 'unset', config: 'milkflint', section: meta['.name'], options: ['iface'] });
    }
  }

  return changes;
}
