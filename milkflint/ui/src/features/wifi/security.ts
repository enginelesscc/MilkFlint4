// The security modes the Wi-Fi pages offer: the stock firmware's choices
// (OpenWrt's `encryption` values, before any '+cipher').
import { tr } from '@/lib/i18n';
export const securityOptions = [
  {
    value: 'sae-mixed',
    label: 'WPA2-PSK/WPA3-SAE',
    get hint(): string {
      return tr('Use WPA3 when supported and WPA2 for older devices.');
    },
  },
  {
    value: 'sae',
    label: 'WPA3-SAE',
    get hint(): string {
      return tr('Requires WPA3 support on every connecting device.');
    },
  },
  {
    value: 'psk2',
    label: 'WPA2-PSK',
    get hint(): string {
      return tr('Use this for devices that support WPA2 only.');
    },
  },
  {
    value: 'psk-mixed',
    label: 'WPA/WPA2-PSK',
    get hint(): string {
      return tr('Legacy support for devices that require WPA. Prefer WPA2 or WPA3 when possible.');
    },
  },
  {
    value: 'none',
    get label(): string {
      return tr('Open');
    },
    get hint(): string {
      return tr('No password or encryption. Anyone nearby can connect.');
    },
  },
] as const;

const sixGhzOptions = [
  {
    value: 'sae',
    label: 'WPA3-SAE',
    get hint(): string {
      return tr('Password protection for 6 GHz.');
    },
  },
  {
    value: 'owe',
    label: 'Enhanced Open (OWE)',
    get hint(): string {
      return tr('Encrypted without a password. Anyone nearby can join.');
    },
  },
] as const;

export function securityFor(sixGhz: boolean): typeof sixGhzOptions | typeof securityOptions {
  return sixGhz ? sixGhzOptions : securityOptions;
}

export function passwordless(mode: string): boolean {
  return mode === 'none' || mode === 'owe';
}

// Also recognize WPA3 configurations set outside this page.
export function sixGhzSecurity(mode: string, cipher = ''): boolean {
  return ['sae', 'psk3', 'owe', 'wpa3', 'wpa3-192'].includes(mode) && !cipher.toLowerCase().includes('tkip');
}

export const SIX_GHZ_ERROR = '6 GHz requires WPA3 or Enhanced Open (OWE).';

// The `encryption` values that use WPA3-SAE, the ones set in LuCI included:
// wifi-scripts' iface.uc makes them auth_type sae, psk-sae or psk-sae-compat.
const saeModes: readonly string[] = ['sae', 'psk3', 'sae-mixed', 'psk3-mixed', 'sae-compat'];

// Enterprise networks use RADIUS credentials, and may have been set up
// outside these pages. Never ask for or overwrite a PSK on one.
export function personalKey(mode: string): boolean {
  return saeModes.includes(mode) || ['psk', 'psk2', 'psk-mixed'].includes(mode);
}

/**
 * What's wrong with a Wi-Fi password for a security mode, if anything. A
 * 64-digit hex key is a raw WPA2 key. wifi-scripts requires a passphrase
 * for SAE and counts its length in bytes.
 */
export function keyError(encryption: string, key: string): string | undefined {
  if (!personalKey(encryption)) return undefined;
  const bytes = new TextEncoder().encode(key).length;
  if (/[\r\n\0]/.test(key)) return tr('Remove line breaks and null characters.');
  if (bytes >= 8 && bytes <= 63) return undefined;
  if (bytes !== key.length) return tr('Use 8 to 63 bytes in UTF-8.');
  if (!/^[0-9a-fA-F]{64}$/.test(key)) return tr('Use 8 to 63 characters.');
  if (saeModes.includes(encryption))
    return tr('WPA3 requires a passphrase of 8 to 63 bytes. A 64-digit hex key only works with WPA2.');
  return undefined;
}
