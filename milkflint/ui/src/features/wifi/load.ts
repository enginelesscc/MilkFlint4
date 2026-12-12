// Reads the Wi-Fi settings for both Wi-Fi pages. Each asks the radios only
// for what it shows: Networks & radios their channels, powers and countries,
// the Wi-Fi driver page spatial reuse and TWT now (queries to the Wi-Fi
// firmware); both what a radar check would take, for the warning beside Save.
import { bool, getConfig, type Section, str } from '@/lib/api/uci';
import {
  type Country,
  getCountries,
  getDfsFrequencies,
  getFrequencies,
  getMuru,
  getRadar,
  getRegulatedCountries,
  getSpatialReuse,
  getTwt,
  getTxPowers,
  getWirelessStatus,
} from '@/lib/api/wireless';
import { ifaceOnRadio, ifaceRadios, isMloIface } from '@/lib/wifi-iface';
import { isGuestIface } from '../wifi-guest/guest';
import { airtimeBandsOf, airtimeOf, airtimeOption } from './airtime';
import { HOLD_BACK_OPTIONS, holdBackOf } from './hold-back';
import { type MloForm, mloOf } from './mlo';
import { inBand, type RadioForm, type RadioOptions, radiosCountry, type WifiData } from './model';
import { muruOf, muruOption } from './muru';
import { sprOf, sprOption } from './spatial-reuse';
import { twtOf, twtOption } from './twt';

/** If the radio can't list them: the likeliest ones. */
const fallbackCountries: Country[] = [
  { code: 'GB', name: 'United Kingdom' },
  { code: 'IE', name: 'Ireland' },
  { code: 'US', name: 'United States' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'ES', name: 'Spain' },
  { code: 'IT', name: 'Italy' },
  { code: 'AU', name: 'Australia' },
  { code: 'CA', name: 'Canada' },
];

/** The page asking: 'networks' (Networks & radios) or 'driver' (Wi-Fi driver). */
export type WifiPart = 'networks' | 'driver';

/**
 * One form per band as the wireless config (and milkflint.wifi) has it, and
 * the Multi-Link network. Guest networks have a page of their own, and the
 * Multi-Link network a card of its own: neither is ever a band's network.
 */
export function wirelessForms(sections: readonly Section[], milkflint: readonly Section[]): { forms: RadioForm[]; mlo: MloForm } {
  const wifiSection = milkflint.find((s) => s['.name'] === 'wifi');
  const radios = sections.filter((s) => s['.type'] === 'wifi-device');
  // the guest network's access points have a page of their own (Guest Wi-Fi)
  const ifaces = sections.filter((s) => s['.type'] === 'wifi-iface' && !isGuestIface(s));
  const aps = ifaces.filter((i) => (str(i, 'mode') ?? 'ap') === 'ap');
  // the Multi-Link network has a card of its own (mloOf): never a band's network
  const mloAps = aps.filter(isMloIface);

  // Radios that are off and have no access point (unused, or lent to
  // something else) aren't Wi-Fi networks to manage here; one only the
  // Multi-Link network uses is.
  const used = radios.filter((r) => !bool(r, 'disabled') || aps.some((i) => ifaceOnRadio(i, r['.name'])));
  const forms = used.map((r): RadioForm => {
    const name = r['.name'];
    const band = str(r, 'band') ?? '2g';
    // the band's own network names this radio alone (`device` as a string or a one-item list)
    const iface = aps.find((i) => {
      if (isMloIface(i)) return false;
      const on = ifaceRadios(i);
      return on.length === 1 && on[0] === name;
    });
    const htmode = str(r, 'htmode') ?? 'HE20';
    const m = /^(NOHT|[A-Z]+?)(\d*)$/.exec(htmode);
    const [security = 'none', ...cipher] = (str(iface, 'encryption') ?? 'none').split('+');
    const rawMac = str(iface, 'macaddr');
    return {
      radio: name,
      band,
      // OpenWrt 25.12 ships the radio on and its access point off, so
      // either one being disabled means nothing is broadcasting. A radio
      // with no network of its own that's on for the Multi-Link network
      // alone has its own network off.
      enabled:
        !bool(r, 'disabled') && (iface === undefined ? !mloAps.some((i) => ifaceOnRadio(i, name)) : !bool(iface, 'disabled')),
      channel: str(r, 'channel') ?? 'auto',
      modePrefix: m?.[1] ?? 'HE',
      width: m?.[2] ?? '',
      requireMode: str(r, 'require_mode') ?? '',
      txpower: str(r, 'txpower') ?? '',
      allowDfs: !bool(r, 'acs_exclude_dfs'),
      iface: iface?.['.name'],
      ssid: str(iface, 'ssid') ?? '',
      encryption: security,
      cipher: cipher.join('+'),
      key: str(iface, 'key') ?? '',
      hidden: bool(iface, 'hidden'),
      randomBssid: rawMac === 'random',
      customBssid: rawMac !== undefined && rawMac !== 'random' ? rawMac : '',
      beamforming: str(r, 'su_beamformer') !== '0' && str(r, 'he_su_beamformer') !== '0' && str(r, 'eht_su_beamformer') !== '0',
      muMimo: str(r, 'mu_beamformer') !== '0' && str(r, 'he_mu_beamformer') !== '0' && str(r, 'eht_mu_beamformer') !== '0',
      spr: sprOf(str(r, 'he_spr_sr_control'), str(r, 'he_spr_non_srg_obss_pd_max_offset'), str(wifiSection, sprOption(band))),
      qosMap: str(iface, 'qos_map_set') ?? '',
      twt: twtOf(str(r, 'he_twt_responder'), (n) => str(wifiSection, twtOption(band, n))),
      holdBack: holdBackOf(HOLD_BACK_OPTIONS.map((o) => str(r, o))),
      airtime: airtimeOf(str(wifiSection, airtimeOption(band))),
      airtimeBands: airtimeBandsOf((o) => str(wifiSection, o), band),
      multicastToUnicast: bool(iface, 'multicast_to_unicast'),
      muru: muruOf((n) => str(wifiSection, muruOption(band, n))),
    };
  });
  return { forms, mlo: mloOf(ifaces, forms) };
}

export async function loadWifi(part: WifiPart): Promise<WifiData> {
  const [sections, status, milkflint] = await Promise.all([
    getConfig('wireless'),
    getWirelessStatus(),
    getConfig('milkflint').catch((): Section[] => []),
  ]);
  const radios = sections.filter((s) => s['.type'] === 'wifi-device');
  const { forms, mlo } = wirelessForms(sections, milkflint);
  // the Multi-Link network's interface is on several radios: ask each radio by one of its own
  const mloSections = new Set(sections.filter((s) => s['.type'] === 'wifi-iface' && isMloIface(s)).map((s) => s['.name']));

  const networks = part === 'networks';
  const options: Record<string, RadioOptions> = {};
  await Promise.all(
    forms.map(async (f) => {
      const htmodes = status[f.radio]?.iwinfo?.htmodes;
      // a Wi-Fi interface, or the radio's phy while its network is off (a fresh install)
      const device =
        status[f.radio]?.interfaces?.find((i) => i.ifname !== undefined && !mloSections.has(i.section ?? ''))?.ifname ??
        status[f.radio]?.iwinfo?.phy;
      if (device === undefined) {
        options[f.radio] = {
          channels: [],
          txpowers: [],
          htmodes,
          dfs: [],
          cacMs: {},
          spr: undefined,
          twtLimits: false,
          muru: undefined,
        };
        return;
      }
      const [channels, txpowers, dfs, radar, spr, twt, muru] = await Promise.all([
        networks ? getFrequencies(device).catch(() => []) : [],
        networks ? getTxPowers(device).catch(() => []) : [],
        getDfsFrequencies(device).catch((): number[] => []),
        f.band === '5g' ? getRadar(device).catch(() => undefined) : undefined,
        networks ? undefined : getSpatialReuse(device, status[f.radio]?.config?.radio).catch(() => undefined),
        networks ? undefined : getTwt(device, status[f.radio]?.config?.radio).catch(() => undefined),
        networks ? undefined : getMuru(device, status[f.radio]?.config?.radio).catch(() => undefined),
      ]);
      options[f.radio] = {
        // all of them: which may be used goes by the country's rules (see usable)
        channels: channels.filter((c) => inBand(c.mhz, f.band)),
        txpowers: txpowers.map((t) => t.dbm),
        htmodes,
        dfs,
        cacMs: Object.fromEntries((radar?.channels ?? []).flatMap((c) => (c.cac_ms === undefined ? [] : [[c.mhz, c.cac_ms]]))),
        spr,
        twtLimits: twt?.supported === true,
        muru,
      };
    }),
  );
  const { country, fill, mixed } = radiosCountry(
    radios.map((r) => ({ band: str(r, 'band') ?? '', code: str(r, 'country') ?? '' })),
  );
  if (!networks) {
    return { forms, milkflint, options, radios: radios.map((r) => r['.name']), country, fill, mixed, countries: [], mlo };
  }

  // countries: ask any radio, by an interface or by its phy (no interface while Wi-Fi is off)
  const device =
    Object.values(status)
      .flatMap((r) => r.interfaces ?? [])
      .find((i) => i.ifname !== undefined)?.ifname ??
    Object.values(status).find((r) => r.iwinfo?.phy !== undefined)?.iwinfo?.phy ??
    'phy0';
  const [named, regulated] = await Promise.all([
    getCountries(device).catch((): Country[] => []),
    getRegulatedCountries().catch((): string[] => []),
  ]);
  // only countries with rules: the radio ignores any other (and keeps the rules it had)
  const countries =
    regulated.length === 0
      ? named
      : regulated.map(
          (code) => named.find((c) => c.code === code) ?? fallbackCountries.find((c) => c.code === code) ?? { code, name: code },
        );
  return {
    forms,
    milkflint,
    options,
    radios: radios.map((r) => r['.name']),
    country,
    fill,
    mixed,
    countries: countries.length > 0 ? countries : fallbackCountries,
    mlo,
  };
}
