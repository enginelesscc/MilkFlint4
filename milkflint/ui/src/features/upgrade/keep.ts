// Filenames only guide the initial switch position. The router checks
// whether the image fits this board and whether it can keep settings.
import { tr } from '@/lib/i18n';
export type ImageKind = 'milkflint' | 'openwrt' | 'glinet' | 'unknown';

// The build can include a revision between the version and the target.
const MILKFLINT_IMAGE =
  /^milkflint4?-(\d+)\.\d+(?:\.\d+)?(?:-[\w.]+)*-mediatek-filogic-glinet_gl-be14000-squashfs-sysupgrade\.bin$/i;

export function imageKind(name: string): ImageKind {
  const n = name.trim().toLowerCase();
  if (MILKFLINT_IMAGE.test(n)) return 'milkflint';
  if (/^(?:openwrt-)?(?:gl-)?be14000-\d+\.\d+/.test(n)) return 'glinet';
  if (n.startsWith('openwrt-')) return 'openwrt';
  return 'unknown';
}

export interface KeepChoice {
  /** what the switch starts at */
  keep: boolean;
  /** the image can keep settings at all */
  allowed: boolean;
  kind: ImageKind;
  /** Explain the default before installation. */
  reason: string;
}

export function keepChoice({
  running,
  version,
  image,
  allowBackup,
}: {
  running: string | undefined;
  version?: string | undefined;
  image: string;
  allowBackup: boolean | undefined;
}): KeepChoice {
  const kind = imageKind(image);
  if (allowBackup === false)
    return { keep: false, allowed: false, kind, reason: tr('This image can’t keep the current settings.') };
  const fromMilkFlint = /^milkflint4?$/i.test(running?.trim() ?? '');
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
    case 'milkflint': {
      const series = /^([23])\.\d+(?:\.\d+)?(?:$|[-+\s])/.exec(version?.trim() ?? '')?.[1];
      if (series === undefined || MILKFLINT_IMAGE.exec(image.trim())?.[1] !== series) {
        return {
          keep: false,
          allowed: true,
          kind,
          reason: tr('This upgrade may need a fresh setup. Back up your settings before you install it.'),
        };
      }
      return {
        keep: true,
        allowed: true,
        kind,
        reason: tr('MilkFlint4 keeps your settings by default for this upgrade.'),
      };
    }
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
