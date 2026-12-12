// A band's hold-back period (Wi-Fi 6): after the router has scheduled a
// device's turn to send, the device may not try to send on its own again for
// this long. It is the MU EDCA timer the access point announces, one per kind
// of traffic: hostapd's he_mu_edca_ac_{be,bk,vi,vo}_timer on the radio, in
// steps of 8 ms. OpenWrt's own is the longest there is, about 2 seconds, and
// with the router keeping the air busy a device's sending can then be stuck
// for a moment at a time. MilkFlint sets the shortest on first boot
// (uci-defaults.sh); the Wi-Fi driver page offers the two.

/**
 * What a band has: the shortest period, OpenWrt's own (the options unset, or
 * set to its value), or something else set outside this page, which the page
 * shows and leaves alone.
 */
import { tr } from '@/lib/i18n';
export type HoldBack = 'short' | 'openwrt' | 'custom';

/** The radio's options, one per kind of traffic: best effort, background, video, voice */
export const HOLD_BACK_OPTIONS = [
  'he_mu_edca_ac_be_timer',
  'he_mu_edca_ac_bk_timer',
  'he_mu_edca_ac_vi_timer',
  'he_mu_edca_ac_vo_timer',
] as const;

/** In steps of 8 ms: the shortest that is still a period at all, and OpenWrt's */
export const HOLD_BACK_SHORT = '1';
export const HOLD_BACK_OPENWRT = '255';

/** The choice a radio's four options amount to, in HOLD_BACK_OPTIONS' order (undefined: unset) */
export function holdBackOf(values: readonly (string | undefined)[]): HoldBack {
  if (values.length > 0 && values.every((v) => v === HOLD_BACK_SHORT)) return 'short';
  if (values.every((v) => v === undefined || v === HOLD_BACK_OPENWRT)) return 'openwrt';
  return 'custom';
}

/**
 * What a choice writes: every option's value, undefined to unset it (OpenWrt's
 * own is left to OpenWrt). undefined for 'custom': nothing is written.
 */
export function holdBackValues(choice: HoldBack): Record<string, string | undefined> | undefined {
  if (choice === 'custom') return undefined;
  return Object.fromEntries(HOLD_BACK_OPTIONS.map((o) => [o, choice === 'short' ? HOLD_BACK_SHORT : undefined]));
}

export const HOLD_BACK_LABELS: Record<HoldBack, string> = {
  get short(): string {
    return tr('Shortest (8 ms)');
  },
  get openwrt(): string {
    return tr('OpenWrt’s default (2 seconds)');
  },
  get custom(): string {
    return tr('Custom (set elsewhere)');
  },
};

/** The choices offered: the two, and what's set now if it is neither */
export function holdBackChoices(now: HoldBack): HoldBack[] {
  return now === 'custom' ? ['short', 'openwrt', 'custom'] : ['short', 'openwrt'];
}

/** What the period is, for the setting's "Why?" */
export const HOLD_BACK_WHAT =
  'This interval controls how long a device waits after a scheduled transmission before it can transmit independently.';

/** What a choice does, in a sentence */
export function holdBackChoiceHint(choice: HoldBack): string {
  switch (choice) {
    case 'short':
      return tr('A short interval can reduce delays on busy networks.');
    case 'openwrt':
      return tr('A longer interval may delay transmissions when the router is busy.');
    case 'custom':
      return tr('This radio uses a custom interval. It will stay unchanged unless you select another option.');
  }
}

export function holdBackHint(choice: HoldBack): string {
  return tr('{0} {1} Changing it restarts this band’s network.', tr(HOLD_BACK_WHAT), holdBackChoiceHint(choice));
}
