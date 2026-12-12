// Runtime helpers for reading and resolving custom themes without pulling
// OKLCH palette-derivation math (./color.ts) into the boot bundle.
import { tr } from '../lib/i18n.ts';
import { COLOR_TOKENS, type ColorToken, type Scheme, type Theme } from './contract.ts';
import { schemesOf } from './css.ts';

export type SchemeName = 'light' | 'dark';
export type ColorChanges = Partial<Record<ColorToken, string>>;

export interface CustomTheme {
  /** custom-…, unique among custom themes */
  id: string;
  name: string;
  /** The built-in theme it starts from. */
  base: string;
  colors: Record<SchemeName, ColorChanges>;
}

/** What the router keeps: the theme every device shows, and the custom themes. */
export interface ThemeSettings {
  /** null: the default */
  theme: string | null;
  custom: CustomTheme[];
}

export const CUSTOM_PREFIX = 'custom-';
export const MAX_CUSTOM = 24;
export const NAME_MAX = 40;
const HEX = /^#[0-9a-f]{6}$/i;
const CUSTOM_ID = /^custom-[a-z0-9-]{1,40}$/;
const THEME_ID = /^[a-z][a-z0-9-]{0,47}$/;

/** Every colour a custom theme may change: all but the dimming behind dialogs, which isn't a surface. */
export const EDITABLE: readonly ColorToken[] = COLOR_TOKENS.filter((t) => t !== 'scrim');
const editable = new Set<string>(EDITABLE);

export function isCustomId(id: string): boolean {
  return CUSTOM_ID.test(id);
}

function changesFrom(raw: unknown): ColorChanges {
  const out: ColorChanges = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  for (const [token, value] of Object.entries(raw)) {
    if (editable.has(token) && typeof value === 'string' && HEX.test(value)) out[token as ColorToken] = value.toLowerCase();
  }
  return out;
}

/**
 * The router's reply, as far as it makes sense: a custom theme with a bad id
 * or name is left out, and a colour that isn't #rrggbb is dropped, so nothing
 * odd reaches the CSS.
 */
export function parseSettings(raw: unknown): ThemeSettings {
  const o = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const theme = typeof o['theme'] === 'string' && THEME_ID.test(o['theme']) ? o['theme'] : null;
  const custom: CustomTheme[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(o['custom']) ? o['custom'] : []) {
    if (typeof item !== 'object' || item === null) continue;
    const c = item as Record<string, unknown>;
    const id = c['id'];
    const name = typeof c['name'] === 'string' ? c['name'].trim() : '';
    const base = c['base'];
    if (typeof id !== 'string' || !CUSTOM_ID.test(id) || seen.has(id)) continue;
    if (name === '' || name.length > NAME_MAX || typeof base !== 'string' || !THEME_ID.test(base)) continue;
    const colors = typeof c['colors'] === 'object' && c['colors'] !== null ? (c['colors'] as Record<string, unknown>) : {};
    seen.add(id);
    custom.push({ id, name, base, colors: { light: changesFrom(colors['light']), dark: changesFrom(colors['dark']) } });
    if (custom.length === MAX_CUSTOM) break;
  }
  return { theme, custom };
}

function withChanges(scheme: Scheme, changes: ColorChanges): Scheme {
  // a raised-contrast colour from the base would undo a change, so it's kept only for colours left alone
  const more = Object.fromEntries(Object.entries(scheme.more ?? {}).filter(([token]) => !(token in changes)));
  const color = { ...scheme.color, ...changes };
  return Object.keys(more).length > 0 ? { color, elevation: scheme.elevation, more } : { color, elevation: scheme.elevation };
}

/** The base theme to use: the one named, or the first built-in if it's gone. */
export function baseOf(custom: Pick<CustomTheme, 'base'>, builtIn: readonly Theme[]): Theme {
  const theme = builtIn.find((t) => t.id === custom.base) ?? builtIn[0];
  if (theme === undefined) throw new Error(tr('no built-in theme'));
  return theme;
}

/** The custom theme as a whole theme: its base with its colours changed. */
export function resolveCustom(custom: CustomTheme, builtIn: readonly Theme[]): Theme {
  const base = baseOf(custom, builtIn);
  const { light, dark } = schemesOf(base);
  return {
    ...base,
    id: custom.id,
    name: custom.name,
    description: tr('Your own, from {0}.', base.name),
    hidden: false,
    schemes: { light: withChanges(light, custom.colors.light), dark: withChanges(dark, custom.colors.dark) },
  };
}
