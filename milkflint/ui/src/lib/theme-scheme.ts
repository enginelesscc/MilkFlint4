/** Light, dark, or follow the device. */
export type SchemeChoice = 'light' | 'dark' | 'system';

/** localStorage key shared with index.html's boot script. */
export const SCHEME_KEY = 'milkflint.theme';
/** Set once when 1.7+ scheme rules have been applied on this browser. */
export const SCHEME_MIGRATION_KEY = 'milkflint.theme-scheme-v2';

export interface SchemeResolution {
  scheme: SchemeChoice;
  /** Write this to SCHEME_KEY when non-null. */
  persist: SchemeChoice | null;
  /** Write SCHEME_MIGRATION_KEY when true. */
  markMigrated: boolean;
}

/**
 * Resolve the device's colour scheme.
 *
 * Pre-1.7 stored "Follow system" by *removing* the key. 1.7 defaults missing
 * keys to dark for new browsers, so a one-shot migration is required: if any
 * other `milkflint.*` key exists, treat null as legacy system; otherwise dark.
 */
export function resolveSchemeChoice(
  stored: string | null,
  localStorageKeys: readonly string[],
  migrated: boolean,
): SchemeResolution {
  if (stored === 'light' || stored === 'dark' || stored === 'system') {
    return { scheme: stored, persist: null, markMigrated: !migrated };
  }
  if (!migrated) {
    const returning = localStorageKeys.some((k) => k.startsWith('milkflint.') && k !== SCHEME_MIGRATION_KEY);
    const scheme: SchemeChoice = returning ? 'system' : 'dark';
    return { scheme, persist: scheme, markMigrated: true };
  }
  return { scheme: 'dark', persist: 'dark', markMigrated: false };
}
