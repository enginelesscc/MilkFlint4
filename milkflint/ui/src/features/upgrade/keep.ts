// Whether an upgrade keeps the settings, to start with. Upgrading from an
// earlier MilkFlint keeps them (the release notes say so); coming from or
// going to another firmware starts afresh. The router's check of the image
// (rpcd's validate_firmware_image, sysupgrade --test) says whether it fits
// and whether it can keep settings, not which firmware it is, so that is
// told from the file's name: MilkFlint's images are named
// milkflint-<version>-…-sysupgrade.bin. Anything the name doesn't settle
// keeps nothing unless the user turns keeping on.
// No imports from the app, so the tests (ui/tests) load it as it is.

import { tr } from '@/lib/i18n';
export type ImageKind = 'milkflint' | 'openwrt' | 'glinet' | 'unknown';

/** Which firmware an image is, from its file name. */
export function imageKind(name: string): ImageKind {
  const n = name.trim().toLowerCase();
  if (n.includes('milkflint')) return 'milkflint';
  // GL.iNet's own: openwrt-be14000-4.7.0-….bin / openwrt-mt6000-4.7.4-0925-….bin;
  // stock OpenWrt's name the model after the target instead (openwrt-25.12.0-mediatek-filogic-glinet_gl-be14000-…)
  if (/^(?:openwrt-)?(?:gl-)?(?:be14000|mt6000)-\d+\.\d+/.test(n)) return 'glinet';
  if (n.startsWith('openwrt-')) return 'openwrt';
  return 'unknown';
}

export interface KeepChoice {
  /** what the switch starts at */
  keep: boolean;
  /** the image can keep settings at all */
  allowed: boolean;
  kind: ImageKind;
  /** why it starts where it does, one sentence */
  reason: string;
}

/**
 * Keeping settings, to start with, for an image of this name. `running` is
 * the firmware the router runs now (board's release.distribution, "MilkFlint" / "MilkFlint4"),
 * undefined while it isn't known; `allowBackup` is the image check's
 * allow_backup.
 */
export function keepChoice({
  running,
  image,
  allowBackup,
}: {
  running: string | undefined;
  image: string;
  allowBackup: boolean | undefined;
}): KeepChoice {
  const kind = imageKind(image);
  if (allowBackup === false)
    return { keep: false, allowed: false, kind, reason: tr('This image can’t keep the current settings.') };
  const fromMilkFlint = running?.trim().toLowerCase().startsWith('milkflint') === true;
  if (!fromMilkFlint) {
    return {
      keep: false,
      allowed: true,
      kind,
      reason:
        running === undefined
          ? tr('Current firmware unknown. Settings will be erased unless you choose to keep them.')
          : tr('This router runs {0}. Check whether the new firmware supports your settings before keeping them.', running),
    };
  }
  switch (kind) {
    case 'milkflint':
      return {
        keep: true,
        allowed: true,
        kind,
        reason: tr('A MilkFlint upgrade keeps your settings by default. Check the release notes for exceptions.'),
      };
    case 'openwrt':
      return {
        keep: false,
        allowed: true,
        kind,
        reason: tr('OpenWrt may be incompatible with your MilkFlint settings. A clean install is recommended.'),
      };
    case 'glinet':
      return {
        keep: false,
        allowed: true,
        kind,
        reason: tr('GL.iNet firmware may be incompatible with your MilkFlint settings. A clean install is recommended.'),
      };
    case 'unknown':
      return {
        keep: false,
        allowed: true,
        kind,
        reason: tr(
          'The filename does not identify the firmware. Check that the image supports your current settings before keeping them.',
        ),
      };
  }
}

/** What an upgrade that erases the settings leaves the router as. */
export function erasedText(kind: ImageKind): string {
  if (kind === 'unknown') return tr('Check the firmware documentation for the default address and sign-in instructions.');
  return kind === 'glinet'
    ? tr('The router will restart with GL.iNet’s factory settings.')
    : tr('After the reset, open http://192.168.1.1/ over Ethernet. Wi-Fi will be off and the admin password will be blank.');
}
