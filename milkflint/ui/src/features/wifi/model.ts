// Both Wi-Fi pages use the same per-band form. Each saves only the
// settings it owns so it cannot overwrite edits made on the other page.
import { tr } from '@/lib/i18n';
import { isValidUnicastMac, normalizeMac } from '@/lib/api/network';
import type { Change, Section } from '@/lib/api/uci';
import type { Country, Frequency, MuruStatus, RegRule, SpatialReuse } from '@/lib/api/wireless';
import {
  type AirtimeBandKey,
  type AirtimeBands,
  airtimeBandsErrors,
  airtimeBandValues,
  airtimeOption,
  airtimeValue,
} from './airtime';
import { blockOf } from './channels';
import { type HoldBack, holdBackValues } from './hold-back';
import { type MuruSetting, muruDriverOptions, muruOption } from './muru';
import type { MloForm } from './mlo';
import { keyError, passwordless, personalKey, SIX_GHZ_ERROR, sixGhzSecurity } from './security';
import { type SprSetting, sprDriverMode, sprOption, sprRadioOptions } from './spatial-reuse';
import { type TwtSetting, twtDriverOptions, twtRadioOptions, twtRestarts } from './twt';

// The cipher is the suffix of OpenWrt's encryption value (sae+gcmp).
// Auto omits it so wifi-scripts can select the defaults for this radio.
// WPA v1 has no GCMP or 256-bit ciphers.
export const cipherOptions = [
  { value: 'ccmp', label: 'CCMP (AES)', modes: ['sae-mixed', 'sae', 'psk2', 'psk-mixed'], warning: undefined },
  {
    value: 'gcmp',
    label: 'GCMP',
    modes: ['sae-mixed', 'sae', 'psk2'],
    get warning(): string {
      return tr('Devices without GCMP support cannot connect.');
    },
  },
  {
    value: 'ccmp256',
    label: 'CCMP-256',
    modes: ['sae-mixed', 'sae', 'psk2'],
    get warning(): string {
      return tr('Devices without CCMP-256 support cannot connect.');
    },
  },
  {
    value: 'gcmp256',
    label: 'GCMP-256',
    modes: ['sae-mixed', 'sae', 'psk2'],
    get warning(): string {
      return tr('Devices without GCMP-256 support cannot connect.');
    },
  },
  {
    value: 'tkip+ccmp',
    get label(): string {
      return tr('TKIP and CCMP (AES)');
    },
    modes: ['psk-mixed'],
    get warning(): string {
      return tr(
        'TKIP limits legacy connections to 54 Mbit/s and weakens broadcast encryption. Use it only if a device requires it.',
      );
    },
  },
] as const;

/** Other spellings OpenWrt takes for the same ciphers (LuCI may have saved one). */
const cipherAliases: Record<string, string> = {
  aes: 'ccmp',
  'tkip+aes': 'tkip+ccmp',
  'aes+tkip': 'tkip+ccmp',
  'ccmp+tkip': 'tkip+ccmp',
};

export function cipherOption(cipher: string): (typeof cipherOptions)[number] | undefined {
  const value = cipherAliases[cipher] ?? cipher;
  return cipherOptions.find((c) => c.value === value);
}

/** Whether a security mode can have a saved cipher, under any of its spellings. */
export function cipherFits(cipher: string, security: string): boolean {
  return (cipherOption(cipher)?.modes as readonly string[] | undefined)?.includes(security) === true;
}

/**
 * The security modes in plain words, for the select on the surface; the
 * standard's own names (WPA2-PSK/WPA3-SAE) stay in its "Why?".
 */
export const SECURITY_PLAIN: Record<string, string> = {
  'sae-mixed': 'WPA2/WPA3 (recommended)',
  sae: 'WPA3 only',
  psk2: 'WPA2 only',
  get 'psk-mixed'(): string {
    return tr('WPA/WPA2 (very old devices)');
  },
  get none(): string {
    return tr('None: an open network');
  },
};

// Wi-Fi mode is the first part of OpenWrt's htmode (HE80 = 802.11ax at
// 80 MHz); NOHT is legacy 802.11a/g (no 802.11b: OpenWrt leaves its rates
// out), which has no width to choose. require is OpenWrt's require_mode,
// keeping out devices older than the mode: there's none for Wi-Fi 7.
const modes = [
  { prefix: 'EHT', name: 'BE', wifi: 'Wi-Fi 7', require: undefined, bands: ['2g', '5g', '6g'] },
  { prefix: 'HE', name: 'AX', wifi: 'Wi-Fi 6', require: 'ax', bands: ['2g', '5g', '6g'] },
  { prefix: 'VHT', name: 'AC', wifi: 'Wi-Fi 5', require: 'ac', bands: ['5g'] },
  { prefix: 'HT', name: 'N', wifi: 'Wi-Fi 4', require: 'n', bands: ['2g', '5g'] },
  { prefix: 'NOHT', name: '', wifi: '', require: undefined, bands: ['2g', '5g'] },
] as const;

const bandWidths: Record<string, string[]> = {
  '2g': ['20', '40'],
  '5g': ['20', '40', '80', '160'],
  '6g': ['20', '40', '80', '160', '320'],
};

/** Modes this radio can use on its band, each with its widths, from what the radio reports (htmodes). */
export function modesFor(band: string, htmodes: readonly string[] | undefined): { prefix: string; widths: string[] }[] {
  return modes
    .filter((m) => (m.bands as readonly string[]).includes(band))
    .map((m) => {
      // Only Wi-Fi 7 can use 320 MHz, including while iwinfo is unavailable.
      const all =
        m.prefix === 'NOHT'
          ? []
          : m.prefix === 'HT'
            ? ['20', '40']
            : (bandWidths[band] ?? ['20']).filter((width) => width !== '320' || m.prefix === 'EHT');
      const widths = htmodes === undefined ? all : all.filter((w) => htmodes.includes(`${m.prefix}${w}`));
      return { prefix: m.prefix, widths };
    })
    .filter((m) => m.prefix === 'NOHT' || m.widths.length > 0)
    .filter((m) => m.prefix !== 'EHT' || htmodes?.some((h) => h.startsWith('EHT')) === true);
}

export interface Standards {
  /** `${prefix}:${requireMode}`, the select's value. */
  value: string;
  prefix: string;
  requireMode: string;
  label: string;
  hint: string;
}

/**
 * The networks a radio can offer, newest first: for each of its modes, the
 * standards that may join, from that mode alone down to every older one
 * (AX only, AX / AC, AX / AC / N, AX / AC / N / A on 5 GHz).
 */
export function standardsFor(band: string, available: readonly { prefix: string }[]): Standards[] {
  const legacy = band === '2g' ? 'G' : 'A';
  const list = available.flatMap((a) => modes.filter((m) => m.prefix === a.prefix));
  const name = (m: (typeof list)[number]): string => (m.prefix === 'NOHT' ? legacy : m.name);
  return list.flatMap((top, i): Standards[] => {
    if (top.prefix === 'NOHT')
      return [
        {
          value: 'NOHT:',
          prefix: 'NOHT',
          requireMode: '',
          label: tr('{0} only (legacy)', legacy),
          hint: tr('Slow: only for devices from before 2009.'),
        },
      ];
    return list.slice(i).flatMap((oldest, k): Standards[] => {
      const joins = list.slice(i, i + k + 1);
      const everyone = i + k === list.length - 1;
      // every 6 GHz device is Wi-Fi 6 or newer: nothing to keep out
      if (!everyone && (band === '6g' || oldest.require === undefined)) return [];
      const requireMode = everyone ? '' : (oldest.require ?? '');
      const wifi = joins.filter((m) => m.prefix !== 'NOHT').map((m) => m.wifi.replace(tr('Wi-Fi') + ' ', ''));
      const older = joins.some((m) => m.prefix === 'NOHT') ? ' ' + tr('and older') : '';
      return [
        {
          value: `${top.prefix}:${requireMode}`,
          prefix: top.prefix,
          requireMode,
          label: tr(
            '{0} (Wi-Fi {1}{2})',
            joins.length === 1 ? tr('{0} only', name(top)) : joins.map(name).join(' / '),
            wifi.join(', '),
            older,
          ),
          hint: everyone
            ? tr('Devices use the newest supported mode they have in common with the router.')
            : joins.length === 1
              ? tr('Only {0} (802.11{1}) devices can join.', top.wifi, top.name.toLowerCase())
              : tr('Devices older than {0} (802.11{1}) can’t join.', oldest.wifi, oldest.name.toLowerCase()),
        },
      ];
    });
  });
}

export interface RadioForm {
  radio: string;
  band: string;
  enabled: boolean;
  channel: string;
  modePrefix: string;
  width: string;
  /** The oldest standard a device needs to join (require_mode: n, ac or ax); '' lets every one join. */
  requireMode: string;
  txpower: string;
  /** 5 GHz: automatic channel selection may use DFS channels (OpenWrt's acs_exclude_dfs off). */
  allowDfs: boolean;
  iface: string | undefined;
  ssid: string;
  /** The security mode: OpenWrt's `encryption` up to its first '+'. */
  encryption: string;
  /** A forced cipher, the rest of `encryption` as saved (gcmp, tkip+ccmp); '' is Auto. */
  cipher: string;
  key: string;
  hidden: boolean;
  /** Legacy macaddr=random is removed the next time this network is saved. */
  randomBssid: boolean;
  /** An empty BSSID lets netifd choose the address. */
  customBssid?: string | undefined;
  /** Beamforming aimed at one device at a time (su_beamformer, he_su_beamformer); OpenWrt's default is on. */
  beamforming: boolean;
  /**
   * MU-MIMO, beamforming to several devices at once (mu_beamformer,
   * he_mu_beamformer); OpenWrt's default is on. Off also turns off
   * mu_beamformee, which the MT7915 driver takes as MU-MIMO allowed too.
   */
  muMimo: boolean;
  /** Spatial reuse: sending while another network is heard only weakly */
  spr: SprSetting;
  /** qos_map_set as set; '' is the image's default */
  qosMap: string;
  /** Target Wake Time: whether the radio offers it, and the limits of what it agrees to */
  twt: TwtSetting;
  /** Wi-Fi 6: how long a device the router scheduled holds back before it sends on its own again (the MU EDCA timers) */
  holdBack: HoldBack;
  /** Airtime fairness: devices with a poor link get a smaller share of the air (the airtime service's policy for the band) */
  airtime: boolean;
  /** The policy's settings for the band, as typed: the rates that part the link classes and each paced class's airtime goal */
  airtimeBands: AirtimeBands;
  /** multicast_to_unicast: mac80211 sends multicast to each device on its own */
  multicastToUnicast: boolean;
  /** Per-band multi-user (MU-MIMO & OFDMA) flags, applied live to the Wi-Fi driver */
  muru: MuruSetting;
}

/** What the Networks & radios page edits of a band; the rest is the Wi-Fi driver page's. */
export const NETWORK_FIELDS = [
  'enabled',
  'channel',
  'modePrefix',
  'width',
  'requireMode',
  'txpower',
  'allowDfs',
  'ssid',
  'encryption',
  'cipher',
  'key',
  'hidden',
  'customBssid',
  'beamforming',
  'muMimo',
] as const satisfies readonly (keyof RadioForm)[];

export const DRIVER_FIELDS = [
  'spr',
  'qosMap',
  'twt',
  'holdBack',
  'airtime',
  'airtimeBands',
  'multicastToUnicast',
  'muru',
] as const satisfies readonly (keyof RadioForm)[];

export interface RadioOptions {
  channels: Frequency[];
  txpowers: number[];
  htmodes: string[] | undefined;
  /** MHz of the channels that need radar detection. */
  dfs: number[];
  /** How long each of those channels' radar check takes, ms by MHz (the kernel's; 60 s if it doesn't say). */
  cacMs: Record<number, number>;
  /** Spatial reuse on the radio now */
  spr: SpatialReuse | undefined;
  /** The Wi-Fi driver has TWT limits (only a radio's own switch otherwise) */
  twtLimits: boolean;
  /** Multi-user (MU-MIMO / OFDMA) flags on the radio now */
  muru: MuruStatus | undefined;
}

export interface WifiData {
  forms: RadioForm[];
  milkflint: Section[];
  options: Record<string, RadioOptions>;
  /** Every radio section, used or not: the country goes on all of them. */
  radios: string[];
  /** The radios' country when they agree on a real one; '' when it isn't set (or is "00", the world rules). */
  country: string;
  /** What the page fills in while `country` is '' (see radiosCountry). */
  fill: string;
  /** Each radio's own country when they differ (see radiosCountry); empty when they don't. */
  mixed: RadioCountry[];
  countries: Country[];
  /** The Multi-Link network (a new one, off, when there's none). */
  mlo: MloForm;
}

export interface RadioCountry {
  band: string;
  /** '' for none (or "00", the world rules) */
  code: string;
}

/**
 * The country of the radios, which OpenWrt keeps on each radio although
 * the kernel has one for the whole router (the last radio to start sets
 * it). `country` is the one they all have; otherwise '' and the page fills
 * in `fill`: the country the radios that have one agree on (a radio added
 * since, or one LuCI left out), nothing when none has one or they
 * differ (LuCI sets each radio's apart), as any choice could undo one made
 * on purpose. `mixed` lists each radio's country when they differ, for the
 * page to say so.
 */
export function radiosCountry(radios: readonly RadioCountry[]): { country: string; fill: string; mixed: RadioCountry[] } {
  const norm = radios.map((r) => {
    const code = r.code.toUpperCase();
    return { band: r.band, code: code === '00' ? '' : code };
  });
  const codes = [...new Set(norm.map((r) => r.code).filter((c) => c !== ''))];
  const all = codes.length === 1 && norm.every((r) => r.code === codes[0]);
  if (all) return { country: codes[0] ?? '', fill: '', mixed: [] };
  if (codes.length === 0) return { country: '', fill: '', mixed: [] };
  if (codes.length === 1) return { country: '', fill: codes[0] ?? '', mixed: [] };
  // each band and country once (two radios on one band with the same one are one line)
  const seen = new Set<string>();
  const mixed = norm
    .filter((r) => {
      const k = `${r.band} ${r.code}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => bandOrder(a.band) - bandOrder(b.band));
  return { country: '', fill: '', mixed };
}

/** Radios can list channels of every band they support; keep this radio's band. */
export function inBand(mhz: number, band: string): boolean {
  if (band === '2g') return mhz < 3000;
  if (band === '5g') return mhz >= 5000 && mhz < 5925;
  if (band === '6g') return mhz >= 5925 && mhz < 7200;
  return true;
}

/** The country's rule a 20 MHz channel falls in. */
function channelRule(rules: readonly RegRule[], mhz: number): RegRule | undefined {
  return rules.find((r) => mhz - 10 >= r.start && mhz + 10 <= r.end);
}

/** The most a 20 MHz channel may transmit under the country's rules (dBm). */
export function channelLimit(rules: readonly RegRule[], mhz: number): number | undefined {
  return channelRule(rules, mhz)?.eirp;
}

/**
 * How wide a channel in this rule may be. An AUTO-BW rule spans the rules
 * it touches, as the kernel counts it: GB's 5150–5250 and 5250–5350 are
 * 80 MHz each but together allow 160 MHz on 36–64.
 */
function ruleWidth(rules: readonly RegRule[], rule: RegRule): number {
  if (!rule.auto_bw) return rule.max_bw;
  let { start, end } = rule;
  for (let grew = true; grew;) {
    grew = false;
    for (const r of rules) {
      if (r.end === start) {
        start = r.start;
        grew = true;
      }
      if (r.start === end) {
        end = r.end;
        grew = true;
      }
    }
  }
  return end - start;
}

/**
 * Whether the radio may start a network on a channel. By the country's
 * rules once they're loaded: iwinfo's own "restricted" marks some channels
 * the kernel allows for the current regulatory domain.
 */
export function usable(c: Frequency, rules: readonly RegRule[] | undefined): boolean {
  if (rules === undefined) return c.restricted !== true;
  const rule = channelRule(rules, c.mhz);
  return rule !== undefined && !rule.no_ir && rule.no_ofdm !== true;
}

/**
 * Whether a channel may be `width` MHz wide in the country: every 20 MHz
 * channel of its block must be one the radio has, in a rule that allows
 * that width. Otherwise the kernel refuses it and the network doesn't start.
 */
export function widthAllowed(
  band: string,
  channel: number,
  width: number,
  all: readonly Frequency[],
  rules: readonly RegRule[],
): boolean {
  return blockOf(band, channel, width).every((ch) => {
    const c = all.find((f) => f.channel === ch);
    const rule = c === undefined ? undefined : channelRule(rules, c.mhz);
    return c !== undefined && rule !== undefined && !rule.no_ir && rule.no_ofdm !== true && ruleWidth(rules, rule) >= width;
  });
}

/**
 * Seconds a radar check keeps this radio off when its network (re)starts
 * with these settings: its block's longest check if any of the block needs
 * one (with automatic channel and radar channels allowed, the longest any
 * channel needs), else 0.
 */
export function radarCheckSeconds(f: RadioForm, o: Pick<RadioOptions, 'dfs' | 'cacMs'> | undefined): number {
  if (o === undefined || f.band !== '5g' || !f.enabled || o.dfs.length === 0) return 0;
  const cac = (mhz: number): number => (o.cacMs[mhz] ?? 60_000) / 1000;
  if (f.channel === 'auto') return f.allowDfs ? Math.max(...o.dfs.map(cac)) : 0;
  const width = Number(f.width);
  const block = blockOf(f.band, Number(f.channel), width > 0 ? width : 20);
  const needs = block.map((ch) => 5000 + 5 * ch).filter((mhz) => o.dfs.includes(mhz));
  return needs.length === 0 ? 0 : Math.max(...needs.map(cac));
}

/** "about a minute", "about 10 minutes": how long a radar check keeps 5 GHz off */
export function radarWait(seconds: number): string {
  return seconds <= 60 ? tr('about a minute') : tr('about {0} minutes', String(Math.ceil(seconds / 60)));
}

/** What the save's result says when a radar check follows (0: nothing). */
export function radarNote(seconds: number): string | undefined {
  if (seconds <= 0) return undefined;
  return tr(
    'The 5 GHz network will pause for {0} while the router checks for radar. Devices can reconnect after the check.',
    radarWait(seconds),
  );
}

/** The Multi-Link network's place among the bands in the warnings beside Save (see mloImpacts). */
export const MLO_BAND = 'mlo';

export function bandLabel(band: string): string {
  if (band === MLO_BAND) return 'Multi-Link (MLO)';
  return band === '2g' ? '2.4 GHz' : band === '5g' ? '5 GHz' : band === '6g' ? '6 GHz' : band;
}

/** Bands in the order the pages show them. */
export function bandOrder(band: string): number {
  const i = ['2g', '5g', '6g'].indexOf(band);
  return i === -1 ? 9 : i;
}

type NetworkErrors = Partial<Record<'ssid' | 'key' | 'security' | 'customBssid', string>>;
type DriverErrors = Partial<Record<AirtimeBandKey, string>>;

export function validateNetwork(f: RadioForm): NetworkErrors {
  const errors: NetworkErrors = {};
  const bytes = new TextEncoder().encode(f.ssid).length;
  if (f.enabled && f.iface !== undefined && (bytes < 1 || bytes > 32)) errors.ssid = tr('Enter a network name of 1 to 32 bytes.');
  if (f.enabled && f.iface !== undefined && f.band === '6g' && !sixGhzSecurity(f.encryption, f.cipher))
    errors.security = tr(SIX_GHZ_ERROR);
  const keyBad = f.iface === undefined || !f.enabled ? undefined : keyError(f.encryption, f.key);
  if (keyBad !== undefined) errors.key = keyBad;
  const bssid = (f.customBssid ?? '').trim();
  if (f.iface !== undefined && bssid !== '' && !isValidUnicastMac(bssid)) {
    errors.customBssid = tr('Enter a valid unicast MAC address like 02:11:22:33:44:55, or leave blank.');
  }
  return errors;
}

export function validateDriver(f: RadioForm): DriverErrors {
  // the policy's settings only show, and are only saved, with the policy on
  return f.airtime ? airtimeBandsErrors(f.airtimeBands) : {};
}

function pick<K extends keyof RadioForm>(f: RadioForm, keys: readonly K[]): Pick<RadioForm, K> {
  return Object.fromEntries(keys.map((k) => [k, f[k]])) as Pick<RadioForm, K>;
}

/** Whether the band's network or radio settings were changed (Networks & radios' part). */
export function networkChanged(f: RadioForm, before: RadioForm | undefined): boolean {
  return before === undefined || JSON.stringify(pick(f, NETWORK_FIELDS)) !== JSON.stringify(pick(before, NETWORK_FIELDS));
}

/** Whether the band's driver settings were changed (the Wi-Fi driver page's part). */
export function driverChanged(f: RadioForm, before: RadioForm | undefined): boolean {
  return before === undefined || JSON.stringify(pick(f, DRIVER_FIELDS)) !== JSON.stringify(pick(before, DRIVER_FIELDS));
}

/** A change's set and unset parts, from options where undefined means unset. */
function setAndUnset(config: string, section: string, options: Record<string, string | undefined>): Change[] {
  const values = Object.fromEntries(Object.entries(options).filter((e): e is [string, string] => e[1] !== undefined));
  const unset = Object.keys(options).filter((k) => options[k] === undefined);
  const changes: Change[] = [];
  if (Object.keys(values).length > 0) changes.push({ op: 'set', config, section, values });
  if (unset.length > 0) changes.push({ op: 'unset', config, section, options: unset });
  return changes;
}

/**
 * What saving a band's network and radio settings writes: its on/off,
 * channel and mode always (so the network starts as shown), the rest only
 * where it changed, so options set in LuCI stay as they are. radioNeeded:
 * the Multi-Link network links this band, so its radio stays on while the
 * band's own network is off (only the network's wifi-iface turns off).
 */
export function networkChanges(f: RadioForm, before: RadioForm, radioNeeded = false): Change[] {
  const changes: Change[] = [];
  changes.push({
    op: 'set',
    config: 'wireless',
    section: f.radio,
    values: {
      disabled: f.enabled || radioNeeded ? '0' : '1',
      channel: f.channel,
      htmode: f.modePrefix === 'NOHT' ? 'NOHT' : `${f.modePrefix}${f.width}`,
    },
  });
  if (f.requireMode !== before.requireMode) {
    changes.push(
      f.requireMode === ''
        ? { op: 'unset', config: 'wireless', section: f.radio, options: ['require_mode'] }
        : { op: 'set', config: 'wireless', section: f.radio, values: { require_mode: f.requireMode } },
    );
  }
  if (f.band === '5g' && f.allowDfs !== before.allowDfs) {
    // An explicit choice must survive the first-boot / upgrade defaults.
    changes.push({ op: 'set', config: 'wireless', section: f.radio, values: { acs_exclude_dfs: f.allowDfs ? '0' : '1' } });
  }
  if (f.txpower === '') {
    if (before.txpower !== '') changes.push({ op: 'unset', config: 'wireless', section: f.radio, options: ['txpower'] });
  } else {
    changes.push({ op: 'set', config: 'wireless', section: f.radio, values: { txpower: f.txpower } });
  }
  // only when switched: on is OpenWrt's default, so it's left unset
  if (f.beamforming !== before.beamforming) {
    changes.push(
      f.beamforming
        ? {
            op: 'unset',
            config: 'wireless',
            section: f.radio,
            options: ['su_beamformer', 'he_su_beamformer', 'eht_su_beamformer'],
          }
        : {
            op: 'set',
            config: 'wireless',
            section: f.radio,
            values: { su_beamformer: '0', he_su_beamformer: '0', eht_su_beamformer: '0' },
          },
    );
  }
  if (f.muMimo !== before.muMimo) {
    changes.push(
      f.muMimo
        ? {
            op: 'unset',
            config: 'wireless',
            section: f.radio,
            options: ['mu_beamformer', 'he_mu_beamformer', 'eht_mu_beamformer', 'mu_beamformee'],
          }
        : {
            op: 'set',
            config: 'wireless',
            section: f.radio,
            values: { mu_beamformer: '0', he_mu_beamformer: '0', eht_mu_beamformer: '0', mu_beamformee: '0' },
          },
    );
  }
  if (f.iface !== undefined) {
    changes.push({
      op: 'set',
      config: 'wireless',
      section: f.iface,
      values: {
        disabled: f.enabled ? '0' : '1',
        ssid: f.ssid,
        encryption: f.cipher === '' ? f.encryption : `${f.encryption}+${f.cipher}`,
        hidden: f.hidden ? '1' : '0',
        ...(personalKey(f.encryption) ? { key: f.key } : {}),
      },
    });
    if (passwordless(f.encryption) && before.key !== '') {
      changes.push({ op: 'unset', config: 'wireless', section: f.iface, options: ['key'] });
    }
    const mac = (f.customBssid ?? '').trim();
    const beforeMac = (before.customBssid ?? '').trim();
    const macNorm = mac === '' ? '' : (normalizeMac(mac) ?? mac);
    const beforeMacNorm = beforeMac === '' ? '' : (normalizeMac(beforeMac) ?? beforeMac);
    if (before.randomBssid || macNorm !== beforeMacNorm) {
      changes.push(
        macNorm === ''
          ? { op: 'unset', config: 'wireless', section: f.iface, options: ['macaddr'] }
          : { op: 'set', config: 'wireless', section: f.iface, values: { macaddr: macNorm } },
      );
    }
  }
  return changes;
}

/**
 * What saving a band's driver settings writes to the wireless config (the
 * milkflint.wifi part is driverSection's): only what changed, so periods,
 * thresholds and maps set elsewhere stay as they are.
 */
export function driverChanges(f: RadioForm, before: RadioForm): Change[] {
  const changes: Change[] = [];
  if (JSON.stringify(sprRadioOptions(f.spr)) !== JSON.stringify(sprRadioOptions(before.spr))) {
    changes.push(...setAndUnset('wireless', f.radio, sprRadioOptions(f.spr)));
  }
  // only when chosen: periods set elsewhere stay as they are
  const holdBack = f.holdBack === before.holdBack ? undefined : holdBackValues(f.holdBack);
  if (holdBack !== undefined) changes.push(...setAndUnset('wireless', f.radio, holdBack));
  if (twtRestarts(f.twt, before.twt)) {
    changes.push(
      twtRadioOptions(f.twt).he_twt_responder === undefined
        ? { op: 'unset', config: 'wireless', section: f.radio, options: ['he_twt_responder'] }
        : { op: 'set', config: 'wireless', section: f.radio, values: { he_twt_responder: '0' } },
    );
  }
  if (f.iface !== undefined) {
    if (f.multicastToUnicast !== before.multicastToUnicast) {
      changes.push(
        f.multicastToUnicast
          ? { op: 'set', config: 'wireless', section: f.iface, values: { multicast_to_unicast: '1' } }
          : { op: 'unset', config: 'wireless', section: f.iface, options: ['multicast_to_unicast'] },
      );
    }
    if (f.qosMap !== before.qosMap) {
      changes.push(
        f.qosMap === ''
          ? { op: 'unset', config: 'wireless', section: f.iface, options: ['qos_map_set'] }
          : { op: 'set', config: 'wireless', section: f.iface, values: { qos_map_set: f.qosMap } },
      );
    }
  }
  return changes;
}

// The network switch also controls downlink MU-MIMO on supported radios.
// Leave the other driver settings, including OFDMA, alone.
export function networkDriverSection(
  forms: readonly RadioForm[],
  saved: readonly RadioForm[],
  options: Readonly<Record<string, Pick<RadioOptions, 'muru'>>>,
): Record<string, string | undefined> {
  const values: Record<string, string | undefined> = {};
  for (const f of forms) {
    const before = saved.find((s) => s.radio === f.radio);
    if (before === undefined || before.muMimo === f.muMimo || options[f.radio]?.muru?.supported !== true) continue;
    values[muruOption(f.band, 'mimo_dl')] = f.muMimo ? undefined : '0';
  }
  return values;
}

// Only include settings the operator changed and this driver supports.
// An absent option in this object preserves the existing UCI value.
export function driverSection(
  forms: readonly RadioForm[],
  saved: readonly RadioForm[],
  options: Readonly<Record<string, Pick<RadioOptions, 'twtLimits' | 'spr' | 'muru'>>>,
): Record<string, string | undefined> {
  const values: Record<string, string | undefined> = {};
  for (const f of forms) {
    const before = saved.find((s) => s.radio === f.radio);
    if (before === undefined) continue;
    const caps = options[f.radio];
    const he = f.modePrefix === 'HE' || f.modePrefix === 'EHT';
    if (he && (caps?.spr?.mode ?? null) !== null && sprDriverMode(before.spr) !== sprDriverMode(f.spr))
      values[sprOption(f.band)] = sprDriverMode(f.spr);
    if (he && caps?.twtLimits === true && JSON.stringify(f.twt) !== JSON.stringify(before.twt))
      Object.assign(values, twtDriverOptions(f.band, f.twt));
    if (
      (he || f.modePrefix === 'VHT') &&
      caps?.muru?.supported === true &&
      JSON.stringify(f.muru) !== JSON.stringify(before.muru)
    )
      Object.assign(values, muruDriverOptions(f.band, f.muru));
    if (before.airtime !== f.airtime) values[airtimeOption(f.band)] = airtimeValue(f.airtime);
    if (f.airtime && JSON.stringify(f.airtimeBands) !== JSON.stringify(before.airtimeBands))
      Object.assign(values, airtimeBandValues(f.band, f.airtimeBands));
  }
  return values;
}

/**
 * What a save does to the devices on a band: it turns the band off, its
 * devices have to join again (a new name or password, or new security), or
 * its radio restarts and they reconnect by themselves. radarS: how long a
 * radar check then keeps it off.
 */
export interface Impact {
  /** The band, or MLO_BAND for the Multi-Link network (see mloImpacts) */
  band: string;
  kind: 'off' | 'rejoin' | 'restart';
  /** For 'rejoin': what changed that devices must know */
  changed: ('name' | 'password' | 'security')[];
  radarS: number;
}

/**
 * The bands a Networks & radios save drops devices from. Every change to a
 * band's settings restarts its radio, and a new country restarts every band;
 * a band that was off has no devices to drop.
 */
export function networkImpacts(
  forms: readonly RadioForm[],
  saved: readonly RadioForm[],
  countryChanged: boolean,
  options: Readonly<Record<string, Pick<RadioOptions, 'dfs' | 'cacMs'>>>,
): Impact[] {
  return forms.flatMap((f, i): Impact[] => {
    const before = saved[i];
    if (before?.enabled !== true) return [];
    if (!f.enabled) return [{ band: f.band, kind: 'off', changed: [], radarS: 0 }];
    const changed: Impact['changed'] = [];
    if (f.iface !== undefined) {
      if (f.ssid !== before.ssid) changed.push('name');
      if (personalKey(f.encryption) && f.key !== before.key) changed.push('password');
      if (f.encryption !== before.encryption || f.cipher !== before.cipher) changed.push('security');
    }
    if (!countryChanged && !networkChanged(f, before)) return [];
    const radarS = radarCheckSeconds(f, options[f.radio]);
    return [{ band: f.band, kind: changed.length > 0 ? 'rejoin' : 'restart', changed, radarS }];
  });
}

/** The bands a Wi-Fi driver save restarts: those whose wireless config it changes. */
export function driverImpacts(
  forms: readonly RadioForm[],
  saved: readonly RadioForm[],
  options: Readonly<Record<string, Pick<RadioOptions, 'dfs' | 'cacMs'>>>,
): Impact[] {
  return forms.flatMap((f, i): Impact[] => {
    const before = saved[i];
    if (before?.enabled !== true || driverChanges(f, before).length === 0) return [];
    return [{ band: f.band, kind: 'restart', changed: [], radarS: radarCheckSeconds(f, options[f.radio]) }];
  });
}

function list(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : tr('{0} and {1}', items.slice(0, -1).join(', '), String(items.at(-1)));
}

/**
 * The warning beside Save, a line per kind of effect: which band's devices
 * lose Wi-Fi, must join again or reconnect, with the viewer's own device
 * among them if it's on that band (the page can't tell which band, if any,
 * the browser is on). `allOff`: every band is off after the save.
 */
export function impactLines(impacts: readonly Impact[], allOff = false): string[] {
  const groups = new Map<string, Impact[]>();
  for (const im of impacts) {
    const key = `${im.kind}:${im.changed.join('+')}`;
    groups.set(key, [...(groups.get(key) ?? []), im]);
  }
  const lines: string[] = [];
  for (const group of groups.values()) {
    const first = group[0];
    if (first === undefined) continue;
    const bands = list(group.map((g) => bandLabel(g.band)));
    const one = group.length === 1;
    const disconnect = tr(
      'Devices on {0} will disconnect, including this device if it uses {1}.',
      bands,
      one ? tr('that network') : tr('one of these networks'),
    );
    // only the bands on radar channels wait for a radar check
    const waiting = group.filter((g) => g.radarS > 0);
    const radar =
      waiting.length === 0
        ? ''
        : ' ' +
          tr(
            'The radar check on {0} takes {1}.',
            list(waiting.map((g) => bandLabel(g.band))),
            radarWait(Math.max(...waiting.map((g) => g.radarS))),
          );
    switch (first.kind) {
      case 'off':
        lines.push(
          allOff
            ? tr('All Wi-Fi networks will turn off. Connect by Ethernet to keep access to the router.')
            : tr('{0} will turn off. {1}', bands, disconnect),
        );
        break;
      case 'rejoin': {
        const what = first.changed.filter((c) => c !== 'security');
        lines.push(
          what.length > 0
            ? tr('{0} Reconnect with the new {1}.{2}', disconnect, what.join(' ' + tr('and') + ' '), radar)
            : tr('{0} Some devices may need to rejoin after the security change.{1}', disconnect, radar),
        );
        break;
      }
      case 'restart':
        lines.push(tr('{0} They should reconnect automatically after the radio restarts.{1}', disconnect, radar));
        break;
    }
  }
  return lines;
}
