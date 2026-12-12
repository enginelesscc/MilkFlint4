// The Multi-Link (MLO, Wi-Fi 7) network on Networks & radios: one network
// of its own across several bands (5 and 6 GHz by default), beside each
// band's own network, which stays as it is for devices without Wi-Fi 7.
// A band's own network can be turned off while the MLO network keeps that
// band's radio on (see docs/DECISIONS.md, phase "MLO").
//
// CONTRACT: the types, names and signatures below are shared by the
// Networks & radios page (page.tsx, load.ts, model.ts) and the MLO card
// (mlo-card.tsx).
import { tr } from '@/lib/i18n';
import { bool, type Change, type Section, str } from '@/lib/api/uci';
import { ifaceRadios, isMloIface } from '@/lib/wifi-iface';
import type { LiveBand } from './live';
import { bandOrder, type Impact, MLO_BAND, networkChanged, radarCheckSeconds, type RadioForm, type RadioOptions } from './model';
import { keyError, sixGhzSecurity } from './security';

/** The wifi-iface section MilkFlint creates for its MLO network. */
export const MLO_SECTION = 'milkflint_mlo';

/** An MLO network needs at least two links (bands). */
export const MLO_MIN_LINKS = 2;

/** The bands a new MLO network starts with, where the router has them. */
export const MLO_DEFAULT_BANDS: readonly string[] = ['5g', '6g'];

export interface MloForm {
  /** Its wifi-iface section; undefined until the first save creates MLO_SECTION. */
  iface: string | undefined;
  /** On air (the section's `disabled` unset or '0'). */
  enabled: boolean;
  ssid: string;
  /** WPA3 (SAE) password: MLO always uses WPA3 with management frame protection. */
  key: string;
  hidden: boolean;
  /**
   * The radios (wifi-device section names) it links, in band order (2.4, 5,
   * 6 GHz), then any the page doesn't show, as the config had them.
   */
  radios: string[];
  /**
   * The loaded section's `encryption`; undefined for a new one (WPA3 only).
   * The card offers no choice (M4): it's read for what to say and for the
   * QR code, and only written when a save needs WPA3 (see mloChanges).
   */
  encryption?: string;
}

/** What validateMlo finds wrong, by field. */
export type MloErrors = Partial<Record<'ssid' | 'key' | 'radios' | 'security', string>>;

/**
 * The MLO network's security, from its `encryption` (as wifi-scripts'
 * iface.uc reads it, with or without a '+cipher'):
 * - wpa3: WPA3 only (MilkFlint's own, and a new one);
 * - mixed and wpa2: legacy personal settings, upgraded on edit;
 * - other: an external security mode without an editable password.
 */
export type MloSecurity = 'wpa3' | 'mixed' | 'wpa2' | 'other';

export function mloSecurity(m: Pick<MloForm, 'encryption'>): MloSecurity {
  if (m.encryption === undefined) return 'wpa3';
  const mode = m.encryption.split('+')[0] ?? '';
  if (mode === 'sae' || mode === 'psk3') return 'wpa3';
  if (mode === 'sae-mixed' || mode === 'psk3-mixed' || mode === 'sae-compat') return 'mixed';
  if (mode === 'psk' || mode === 'psk2' || mode === 'psk-mixed') return 'wpa2';
  return 'other';
}

/** Whether the card sets a password for it (and a save checks one). */
export function mloHasKey(m: Pick<MloForm, 'encryption'>): boolean {
  return mloSecurity(m) !== 'other';
}

/** The radios of `radios` that are bands here, in band order. */
function linked(radios: readonly string[], forms: readonly RadioForm[]): string[] {
  const band = (r: string): number => bandOrder(forms.find((f) => f.radio === r)?.band ?? '');
  return radios.filter((r, i) => forms.some((f) => f.radio === r) && radios.indexOf(r) === i).sort((a, b) => band(a) - band(b));
}

/**
 * `radios` as `device` gets them: the bands here in band order, then any
 * radio the page doesn't show, as it was (a hand-made section keeps it).
 */
function ordered(radios: readonly string[], forms: readonly RadioForm[]): string[] {
  const unknown = radios.filter((r, i) => !forms.some((f) => f.radio === r) && radios.indexOf(r) === i);
  return [...linked(radios, forms), ...unknown];
}

/**
 * The MLO network as the wireless config has it: the first wifi-iface with
 * `mlo` set (MilkFlint's own, or one set up by hand), else a new one, off,
 * with MLO_DEFAULT_BANDS' radios picked.
 */
export function mloOf(sections: readonly Section[], forms: readonly RadioForm[]): MloForm {
  const ifaces = sections.filter((s) => s['.type'] === 'wifi-iface');
  const s =
    ifaces.find((i) => i['.name'] === MLO_SECTION) ?? ifaces.find((i) => isMloIface(i) && (str(i, 'mode') ?? 'ap') === 'ap');
  if (s === undefined) {
    return {
      iface: undefined,
      enabled: false,
      ssid: '',
      key: '',
      hidden: false,
      radios: linked(
        forms.filter((f) => MLO_DEFAULT_BANDS.includes(f.band)).map((f) => f.radio),
        forms,
      ),
    };
  }
  return {
    iface: s['.name'],
    enabled: !bool(s, 'disabled'),
    ssid: str(s, 'ssid') ?? '',
    key: str(s, 'key') ?? '',
    hidden: bool(s, 'hidden'),
    radios: ordered(ifaceRadios(s), forms),
    encryption: str(s, 'encryption') ?? 'none',
  };
}

export function validateMlo(m: MloForm, forms: readonly RadioForm[]): MloErrors {
  // off, it's kept as it is: nothing to check until it's turned on
  if (!m.enabled) return {};
  const errors: MloErrors = {};
  const bytes = new TextEncoder().encode(m.ssid).length;
  if (bytes < 1 || bytes > 32) errors.ssid = tr('Enter a network name of 1 to 32 bytes.');
  const [mode = '', ...cipher] = (m.encryption ?? 'sae').split('+');
  if ((!mloHasKey(m) || mloSecurity(m) === 'wpa3') && !sixGhzSecurity(mode, cipher.join('+')))
    errors.security = tr('Set this Multi-Link network to WPA3 or Enhanced Open (OWE) in LuCI before enabling it.');
  const keyBad = mloHasKey(m) ? keyError('sae', m.key) : undefined;
  if (keyBad !== undefined) errors.key = keyBad;
  const links = linked(m.radios, forms);
  if (links.length < MLO_MIN_LINKS) errors.radios = tr('Pick at least {0} bands.', String(MLO_MIN_LINKS));
  else if (forms.some((f) => links.includes(f.radio) && f.modePrefix !== 'EHT'))
    errors.radios = tr('Use Wi-Fi 7 on each linked band or remove that link.');
  return errors;
}

export function mloChanged(m: MloForm, before: MloForm): boolean {
  return JSON.stringify(m) !== JSON.stringify(before);
}

/**
 * What holds up a save of the page, and shows on the card: validateMlo's
 * errors once the MLO network was edited, else none. One set up by hand
 * that OpenWrt runs as it is (a single link, a radio this page doesn't
 * show) isn't written unless changed, so it never blocks saving the bands (M5).
 */
export function mloSaveErrors(
  m: MloForm,
  before: MloForm,
  forms: readonly RadioForm[],
  saved: readonly RadioForm[] = [],
): MloErrors {
  if (mloChanged(m, before)) return validateMlo(m, forms);
  // A change on a radio card can break an active link without changing the MLO card.
  if (
    m.enabled &&
    forms.some(
      (f) =>
        m.radios.includes(f.radio) && f.modePrefix !== 'EHT' && saved.some((s) => s.radio === f.radio && s.modePrefix === 'EHT'),
    )
  )
    return { radios: tr('Use Wi-Fi 7 on each linked band or remove that link.') };
  return {};
}

/** The radios a save of `m` needs turned on: those it links while it's on. */
export function mloRadiosNeeded(m: MloForm, forms: readonly RadioForm[]): string[] {
  return m.enabled ? linked(m.radios, forms) : [];
}

/**
 * What saving the MLO network writes: its section, the radios it needs
 * turned on, and the radios it no longer needs turned off where their
 * band's own network is off (M2), so nothing else on them (a guest network)
 * stays on air while the page says the band is off.
 */
export function mloChanges(m: MloForm, before: MloForm, forms: readonly RadioForm[]): Change[] {
  if (!mloChanged(m, before)) return [];
  const radios = ordered(m.radios, forms);
  const changes: Change[] = [];
  if (before.iface === undefined) {
    // a new one that stays off isn't written: it's created when first turned on
    if (!m.enabled) return [];
    changes.push({
      op: 'add',
      config: 'wireless',
      type: 'wifi-iface',
      name: MLO_SECTION,
      values: {
        device: radios,
        mode: 'ap',
        network: 'lan',
        mlo: '1',
        // WPA3 only; OpenWrt turns on management frame protection with it
        encryption: 'sae',
        key: m.key,
        ssid: m.ssid,
        hidden: m.hidden ? '1' : '0',
        // as the bands' own networks have it (first boot sets it on those only)
        dtim_period: '1',
        disabled: '0',
      },
    });
  } else {
    // Leave untouched networks alone. A saved personal MLO network uses
    // SAE even if its old configuration allowed legacy clients.
    const security = mloSecurity(before);
    const toWpa3 = m.enabled && (security === 'wpa2' || security === 'mixed');
    const options: Record<string, string | string[] | undefined> = {
      disabled: m.enabled === before.enabled ? undefined : m.enabled ? '0' : '1',
      ssid: m.ssid === before.ssid ? undefined : m.ssid,
      key: security === 'other' || m.key === before.key ? undefined : m.key,
      hidden: m.hidden === before.hidden ? undefined : m.hidden ? '1' : '0',
      device: JSON.stringify(radios) === JSON.stringify(ordered(before.radios, forms)) ? undefined : radios,
      encryption: toWpa3 ? 'sae' : undefined,
    };
    const values = Object.fromEntries(
      Object.entries(options).filter((e): e is [string, string | string[]] => e[1] !== undefined),
    );
    if (Object.keys(values).length > 0) changes.push({ op: 'set', config: 'wireless', section: before.iface, values });
  }
  // a link on a radio that's off is dropped without a word: turn them on
  // (a band whose own network is on has its radio on already). The band's
  // own network stays off: it may still be on in the config from before its
  // radio went off, and would then go on air with it.
  for (const radio of mloRadiosNeeded(m, forms)) {
    const f = forms.find((b) => b.radio === radio);
    if (f?.enabled === true) continue;
    changes.push({ op: 'set', config: 'wireless', section: radio, values: { disabled: '0' } });
    if (f?.iface !== undefined) changes.push({ op: 'set', config: 'wireless', section: f.iface, values: { disabled: '1' } });
  }
  for (const radio of mloRadiosReleased(m, before, forms)) {
    changes.push({ op: 'set', config: 'wireless', section: radio, values: { disabled: '1' } });
  }
  return changes;
}

/**
 * The radios the saved MLO network kept on that `m` no longer needs, whose
 * band's own network is off: a save turns them off (M2).
 */
function mloRadiosReleased(m: MloForm, before: MloForm, forms: readonly RadioForm[]): string[] {
  const needed = mloRadiosNeeded(m, forms);
  return mloRadiosNeeded(before, forms).filter((r) => !needed.includes(r) && forms.find((f) => f.radio === r)?.enabled === false);
}

/**
 * What saving does to the MLO network's devices, and to the bands it
 * restarts, beside networkImpacts' (the bands' own). Saving a changed MLO
 * network restarts every radio it links, before or after, so devices on
 * those bands' own networks reconnect too; a band that restarts for its own
 * changes (or a new country) takes the MLO network's link on it with it.
 */
export function mloImpacts(
  m: MloForm,
  before: MloForm,
  forms: readonly RadioForm[],
  saved: readonly RadioForm[],
  countryChanged: boolean,
  options: Readonly<Record<string, Pick<RadioOptions, 'dfs' | 'cacMs'>>>,
  bandImpacts: readonly Impact[],
): Impact[] {
  const impacts: Impact[] = [];
  const written = mloChanges(m, before, forms).length > 0;
  // a radio it no longer needs goes off, with anything else on it (a guest network)
  const released = written ? mloRadiosReleased(m, before, forms) : [];
  for (const f of forms) {
    if (released.includes(f.radio) && !bandImpacts.some((im) => im.band === f.band)) {
      impacts.push({ band: f.band, kind: 'off', changed: [], radarS: 0 });
    }
  }
  if (written) {
    const radios = new Set([...linked(before.radios, saved), ...linked(m.radios, forms)]);
    for (const f of forms) {
      // a band that was off has no devices to drop; one turning off says so itself
      if (!radios.has(f.radio) || !f.enabled || saved.find((s) => s.radio === f.radio)?.enabled !== true) continue;
      if (bandImpacts.some((im) => im.band === f.band)) continue;
      impacts.push({ band: f.band, kind: 'restart', changed: [], radarS: radarCheckSeconds(f, options[f.radio]) });
    }
  }
  if (!before.enabled) return impacts;
  if (!m.enabled) return [...impacts, { band: MLO_BAND, kind: 'off', changed: [], radarS: 0 }];
  const links = linked(before.radios, saved);
  const linkRestarts =
    countryChanged ||
    forms.some(
      (f) =>
        links.includes(f.radio) &&
        networkChanged(
          f,
          saved.find((s) => s.radio === f.radio),
        ),
    );
  if (!written && !linkRestarts) return impacts;
  const changed: Impact['changed'] = [];
  if (m.ssid !== before.ssid) changed.push('name');
  if (m.key !== before.key) changed.push('password');
  if (written && ['mixed', 'wpa2'].includes(mloSecurity(before))) changed.push('security');
  return [...impacts, { band: MLO_BAND, kind: changed.length > 0 ? 'rejoin' : 'restart', changed, radarS: 0 }];
}

/** The props of the MLO card (mlo-card.tsx), as page.tsx passes them. */
export interface MloCardProps {
  /** The form as edited, and as saved (for what changed). */
  mlo: MloForm;
  saved: MloForm;
  /** Every band's form as edited: the bands it may link, their channels and whether their own network is on. */
  bands: readonly RadioForm[];
  /** Each band's live state, for whether its links are on air; undefined while loading. */
  live: readonly LiveBand[] | undefined;
  errors: MloErrors;
  onChange: <K extends keyof MloForm>(key: K, value: MloForm[K]) => void;
}
