// Custom themes: made on the Themes page from a built-in theme by changing
// some of its colours, and kept on the router with the theme in use. A
// custom theme stores only the colours it changed, as #rrggbb, so it takes
// everything else (type, shape, layout, Home's widgets, the colours it left
// alone) from its base.
//
// Plain data like the rest of src/theme: no browser APIs, so the tests run it.
import { tr } from '../lib/i18n.ts';
import { mix, shiftLightness, toHex } from './color.ts';
import type { ColorToken, Theme } from './contract.ts';
import { schemesOf } from './css.ts';
import {
  baseOf,
  type ColorChanges,
  CUSTOM_PREFIX,
  type CustomTheme,
  EDITABLE,
  isCustomId,
  MAX_CUSTOM,
  NAME_MAX,
  parseSettings,
  resolveCustom,
  type SchemeName,
  type ThemeSettings,
} from './custom-runtime.ts';

export {
  baseOf,
  type ColorChanges,
  CUSTOM_PREFIX,
  type CustomTheme,
  EDITABLE,
  isCustomId,
  MAX_CUSTOM,
  NAME_MAX,
  parseSettings,
  resolveCustom,
  type SchemeName,
  type ThemeSettings,
};

/** A new custom theme's id, from its name, unlike any taken. */
export function newCustomId(name: string, taken: readonly string[]): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const stem = slug === '' ? 'theme' : slug;
  let id = `${CUSTOM_PREFIX}${stem}`;
  for (let n = 2; taken.includes(id); n++) id = `${CUSTOM_PREFIX}${stem}-${String(n)}`;
  return id;
}

/** One scheme's colours with the changes made so far. */
export function colorsOf(base: Theme, scheme: SchemeName, changes: ColorChanges): Record<ColorToken, string> {
  return { ...schemesOf(base)[scheme].color, ...changes };
}

// The editor's main colours. Each sets its own role and the ones that go
// with it, so a theme changed in a few picks still hangs together: a new
// accent brings its hover, tints, focus rings and the "how much" ramp.
type Derive = (value: string, scheme: SchemeName, colors: Readonly<Record<ColorToken, string>>) => ColorChanges;

export interface MainColor {
  token: ColorToken;
  label: string;
  hint: string;
  derive: Derive;
}

const light = (s: SchemeName): boolean => s === 'light';

const accent: Derive = (v, s, c) => {
  const subtle = mix(v, c.card, light(s) ? 0.9 : 0.78);
  const subtleText = shiftLightness(v, light(s) ? -0.14 : 0.15);
  return {
    primary: v,
    'primary-hover': shiftLightness(v, light(s) ? -0.06 : 0.05),
    'primary-subtle': subtle,
    'primary-subtle-foreground': subtleText,
    ring: v,
    'sidebar-ring': v,
    'sidebar-primary': mix(v, c.sidebar, light(s) ? 0.9 : 0.78),
    'sidebar-primary-foreground': subtleText,
    selection: mix(v, c.card, light(s) ? 0.8 : 0.62),
    // from barely there to deep, on the panel's side of the scale first
    'ramp-1': mix(v, c.card, 0.8),
    'ramp-2': mix(v, c.card, 0.6),
    'ramp-3': mix(v, c.card, 0.3),
    'ramp-4': v,
    'ramp-5': shiftLightness(v, light(s) ? -0.14 : 0.15),
  };
};

const status =
  (token: 'success' | 'warning' | 'destructive' | 'info'): Derive =>
  (v, s, c) => ({ [token]: v, [`${token}-subtle`]: mix(v, c.card, light(s) ? 0.9 : 0.8) });

export const MAIN_COLORS: readonly MainColor[] = [
  {
    token: 'primary',
    get label(): string {
      return tr('Accent');
    },
    get hint(): string {
      return tr('Buttons, links, the page you’re on, focus rings.');
    },
    derive: accent,
  },
  {
    token: 'background',
    get label(): string {
      return tr('Page');
    },
    get hint(): string {
      return tr('Behind the panels.');
    },
    derive: (v) => ({ background: v }),
  },
  {
    token: 'card',
    get label(): string {
      return tr('Panels');
    },
    get hint(): string {
      return tr('Cards, menus and sheets.');
    },
    derive: (v) => ({ card: v, popover: v }),
  },
  {
    token: 'muted',
    get label(): string {
      return tr('Quiet surfaces');
    },
    get hint(): string {
      return tr('Table headings, hovered rows, wells.');
    },
    derive: (v) => ({ muted: v, secondary: v, accent: v }),
  },
  {
    token: 'foreground',
    label: 'Text',
    get hint(): string {
      return tr('Headings and the main text.');
    },
    derive: (v) => ({
      foreground: v,
      'card-foreground': v,
      'popover-foreground': v,
      'secondary-foreground': v,
      'accent-foreground': v,
      'sidebar-accent-foreground': v,
    }),
  },
  {
    token: 'muted-foreground',
    get label(): string {
      return tr('Secondary text');
    },
    get hint(): string {
      return tr('Hints, labels and chart axes.');
    },
    derive: (v) => ({ 'muted-foreground': v, 'chart-axis': v, 'sidebar-muted-foreground': v }),
  },
  {
    token: 'sidebar',
    get label(): string {
      return tr('Menu');
    },
    get hint(): string {
      return tr('The menu’s own surface.');
    },
    derive: (v) => ({ sidebar: v }),
  },
  {
    token: 'sidebar-foreground',
    get label(): string {
      return tr('Menu text');
    },
    get hint(): string {
      return tr('The menu’s items.');
    },
    derive: (v) => ({ 'sidebar-foreground': v }),
  },
  {
    token: 'border',
    get label(): string {
      return tr('Lines');
    },
    get hint(): string {
      return tr('Card edges, dividers, chart grids.');
    },
    derive: (v) => ({ border: v, 'sidebar-border': v, 'chart-grid': v }),
  },
  {
    token: 'input',
    get label(): string {
      return tr('Form borders');
    },
    get hint(): string {
      return tr('Around fields and switches.');
    },
    derive: (v) => ({ input: v }),
  },
];

export const STATUS_COLORS: readonly MainColor[] = [
  {
    token: 'success',
    get label(): string {
      return tr('Good');
    },
    get hint(): string {
      return tr('Online, on, passed.');
    },
    derive: status('success'),
  },
  {
    token: 'warning',
    get label(): string {
      return tr('Warning');
    },
    get hint(): string {
      return tr('Needs a look.');
    },
    derive: status('warning'),
  },
  {
    token: 'destructive',
    label: 'Problem',
    get hint(): string {
      return tr('Down, failed, delete.');
    },
    derive: status('destructive'),
  },
  {
    token: 'info',
    label: 'Information',
    get hint(): string {
      return tr('Notes and tips.');
    },
    derive: status('info'),
  },
];

/** What each colour role is, for the editor's full list and its contrast report. */
export const TOKEN_LABELS: Readonly<Record<ColorToken, string>> = {
  get background(): string {
    return tr('Page');
  },
  foreground: 'Text',
  get card(): string {
    return tr('Panels');
  },
  get 'card-foreground'(): string {
    return tr('Text on panels');
  },
  get popover(): string {
    return tr('Menus and sheets');
  },
  get 'popover-foreground'(): string {
    return tr('Text on menus');
  },
  get muted(): string {
    return tr('Quiet surfaces');
  },
  get 'muted-foreground'(): string {
    return tr('Secondary text');
  },
  get secondary(): string {
    return tr('Quiet buttons');
  },
  get 'secondary-foreground'(): string {
    return tr('Text on quiet buttons');
  },
  get accent(): string {
    return tr('Hovered rows');
  },
  get 'accent-foreground'(): string {
    return tr('Text on hovered rows');
  },
  get primary(): string {
    return tr('Accent');
  },
  get 'primary-hover'(): string {
    return tr('Accent, hovered');
  },
  get 'primary-foreground'(): string {
    return tr('Text on the accent');
  },
  get 'primary-subtle'(): string {
    return tr('Accent tint');
  },
  get 'primary-subtle-foreground'(): string {
    return tr('Text on the accent tint');
  },
  get success(): string {
    return tr('Good');
  },
  get 'success-foreground'(): string {
    return tr('Text on good');
  },
  get 'success-subtle'(): string {
    return tr('Good tint');
  },
  get warning(): string {
    return tr('Warning');
  },
  get 'warning-foreground'(): string {
    return tr('Text on warning');
  },
  get 'warning-subtle'(): string {
    return tr('Warning tint');
  },
  destructive: 'Problem',
  get 'destructive-foreground'(): string {
    return tr('Text on problem');
  },
  get 'destructive-subtle'(): string {
    return tr('Problem tint');
  },
  info: 'Information',
  get 'info-foreground'(): string {
    return tr('Text on information');
  },
  get 'info-subtle'(): string {
    return tr('Information tint');
  },
  get border(): string {
    return tr('Lines');
  },
  get rule(): string {
    return tr('Strong lines');
  },
  get input(): string {
    return tr('Form borders');
  },
  get ring(): string {
    return tr('Focus ring');
  },
  get selection(): string {
    return tr('Selected text');
  },
  get scrim(): string {
    return tr('Dimming behind dialogs');
  },
  get sidebar(): string {
    return tr('Menu');
  },
  get 'sidebar-foreground'(): string {
    return tr('Menu text');
  },
  get 'sidebar-muted-foreground'(): string {
    return tr('Menu secondary text');
  },
  get 'sidebar-accent'(): string {
    return tr('Menu, hovered');
  },
  get 'sidebar-accent-foreground'(): string {
    return tr('Menu text, hovered');
  },
  get 'sidebar-primary'(): string {
    return tr('Menu, current page');
  },
  get 'sidebar-primary-foreground'(): string {
    return tr('Menu text, current page');
  },
  get 'sidebar-border'(): string {
    return tr('Menu lines');
  },
  get 'sidebar-ring'(): string {
    return tr('Menu focus ring');
  },
  get 'chart-1'(): string {
    return tr('Chart 1 (upload)');
  },
  get 'chart-2'(): string {
    return tr('Chart 2 (download)');
  },
  get 'chart-3'(): string {
    return tr('Chart 3');
  },
  get 'chart-4'(): string {
    return tr('Chart 4');
  },
  get 'chart-5'(): string {
    return tr('Chart 5');
  },
  get 'chart-6'(): string {
    return tr('Chart 6');
  },
  get 'chart-grid'(): string {
    return tr('Chart grid');
  },
  get 'chart-axis'(): string {
    return tr('Chart axis text');
  },
  get 'ramp-1'(): string {
    return tr('Amount, least');
  },
  get 'ramp-2'(): string {
    return tr('Amount, low');
  },
  get 'ramp-3'(): string {
    return tr('Amount, middle');
  },
  get 'ramp-4'(): string {
    return tr('Amount, high');
  },
  get 'ramp-5'(): string {
    return tr('Amount, most');
  },
  get 'brand-stone'(): string {
    return tr('Logo stone');
  },
  get 'brand-milk'(): string {
    return tr('Logo milk');
  },
};

/** The full list in groups, in the order a person thinks of them. */
export const TOKEN_GROUPS: readonly { title: string; tokens: readonly ColorToken[] }[] = [
  {
    get title(): string {
      return tr('Surfaces and text');
    },
    tokens: [
      'background',
      'foreground',
      'card',
      'card-foreground',
      'popover',
      'popover-foreground',
      'muted',
      'muted-foreground',
      'secondary',
      'secondary-foreground',
      'accent',
      'accent-foreground',
      'selection',
    ],
  },
  {
    get title(): string {
      return tr('Accent');
    },
    tokens: ['primary', 'primary-hover', 'primary-foreground', 'primary-subtle', 'primary-subtle-foreground', 'ring'],
  },
  {
    get title(): string {
      return tr('States');
    },
    tokens: [
      'success',
      'success-foreground',
      'success-subtle',
      'warning',
      'warning-foreground',
      'warning-subtle',
      'destructive',
      'destructive-foreground',
      'destructive-subtle',
      'info',
      'info-foreground',
      'info-subtle',
    ],
  },
  {
    get title(): string {
      return tr('Lines');
    },
    tokens: ['border', 'rule', 'input'],
  },
  {
    get title(): string {
      return tr('Menu');
    },
    tokens: [
      'sidebar',
      'sidebar-foreground',
      'sidebar-muted-foreground',
      'sidebar-accent',
      'sidebar-accent-foreground',
      'sidebar-primary',
      'sidebar-primary-foreground',
      'sidebar-border',
      'sidebar-ring',
    ],
  },
  {
    get title(): string {
      return tr('Charts');
    },
    tokens: [
      'chart-1',
      'chart-2',
      'chart-3',
      'chart-4',
      'chart-5',
      'chart-6',
      'chart-grid',
      'chart-axis',
      'ramp-1',
      'ramp-2',
      'ramp-3',
      'ramp-4',
      'ramp-5',
    ],
  },
  { title: 'Logo', tokens: ['brand-stone', 'brand-milk'] },
];

/**
 * The changes after picking `value` for a main colour: its own role and the
 * ones that go with it, worked out from the scheme as it stands. Values that
 * end up the same as the base drop out, so "changed" stays honest.
 */
export function pickMain(main: MainColor, value: string, scheme: SchemeName, base: Theme, changes: ColorChanges): ColorChanges {
  const now = colorsOf(base, scheme, changes);
  const next: ColorChanges = { ...changes, ...main.derive(value, scheme, now) };
  return withoutUnchanged(base, scheme, next);
}

/** One role set directly (the full list). */
export function pickOne(token: ColorToken, value: string, scheme: SchemeName, base: Theme, changes: ColorChanges): ColorChanges {
  return withoutUnchanged(base, scheme, { ...changes, [token]: value });
}

function withoutUnchanged(base: Theme, scheme: SchemeName, changes: ColorChanges): ColorChanges {
  const original = schemesOf(base)[scheme].color;
  return Object.fromEntries(
    Object.entries(changes).filter(([token, value]) => toHex(original[token as ColorToken]) !== value.toLowerCase()),
  );
}
