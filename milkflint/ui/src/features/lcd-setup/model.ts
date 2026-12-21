// Settings supported by OpenWrt's glinet-panel-ui controller, presented in
// MilkFlint. Keep the upstream UCI schema and its safe ranges explicit here.
import { tr } from '@/lib/i18n';
import { bool, type Change, list, type Section, str } from '@/lib/api/uci';

export type PanelPageId =
  | 'traffic'
  | 'weather'
  | 'wifi'
  | 'wifitoggles'
  | 'radio'
  | 'qrcodes'
  | 'clients'
  | 'interfaces'
  | 'ports'
  | 'system'
  | 'brightness'
  | 'reboot';
export type IdleMode = 'on' | 'blank';

export const PANEL_PAGES: readonly { id: PanelPageId; label: string; help: string }[] = [
  {
    id: 'traffic',
    get label(): string {
      return tr('Traffic');
    },
    get help(): string {
      return tr('Live upload and download activity.');
    },
  },
  {
    id: 'weather',
    get label(): string {
      return tr('Weather');
    },
    get help(): string {
      return tr('Current conditions and forecast for the coordinates below.');
    },
  },
  {
    id: 'wifi',
    get label(): string {
      return tr('Wi-Fi networks');
    },
    get help(): string {
      return tr('Wireless network names and their status.');
    },
  },
  {
    id: 'wifitoggles',
    get label(): string {
      return tr('Wi-Fi switches');
    },
    get help(): string {
      return tr('Lets someone at the router turn wireless networks on or off.');
    },
  },
  {
    id: 'radio',
    get label(): string {
      return tr('Radios');
    },
    get help(): string {
      return tr('Radio band and channel information.');
    },
  },
  {
    id: 'qrcodes',
    get label(): string {
      return tr('Wi-Fi QR codes');
    },
    get help(): string {
      return tr('Displays QR codes that can reveal wireless credentials to nearby people.');
    },
  },
  {
    id: 'clients',
    get label(): string {
      return tr('Connected devices');
    },
    get help(): string {
      return tr('Show connected Wi-Fi devices and their DHCP names. This page requires the dhcpsnoop service.');
    },
  },
  {
    id: 'interfaces',
    get label(): string {
      return tr('Interfaces');
    },
    get help(): string {
      return tr('Network interface addresses and link state.');
    },
  },
  {
    id: 'ports',
    get label(): string {
      return tr('Ethernet ports');
    },
    get help(): string {
      return tr('Wired port link status and negotiated speed.');
    },
  },
  {
    id: 'system',
    label: 'System',
    get help(): string {
      return tr('Router load, memory, uptime, and temperature.');
    },
  },
  {
    id: 'brightness',
    get label(): string {
      return tr('Brightness');
    },
    get help(): string {
      return tr('A touchscreen brightness control.');
    },
  },
  {
    id: 'reboot',
    get label(): string {
      return tr('Reboot');
    },
    get help(): string {
      return tr('Allows a physical reboot from the touchscreen.');
    },
  },
];

export interface LcdForm {
  brightness: number;
  autoLock: number;
  idleMode: IdleMode;
  background: number;
  listOpacity: number | null;
  scroll: boolean;
  testPages: boolean;
  latitude: string;
  longitude: string;
  /** Enabled physical panel pages, in swipe order. */
  pages: PanelPageId[];
  pinEnabled: boolean;
  pinIsSet: boolean;
  /** A replacement PIN typed in this session; the stored PIN is never returned. */
  pinValue: string;
}

export const defaults: LcdForm = {
  brightness: 100,
  autoLock: 5,
  idleMode: 'on',
  background: 7,
  listOpacity: null,
  scroll: true,
  testPages: false,
  latitude: '',
  longitude: '',
  pages: PANEL_PAGES.map((page) => page.id),
  pinEnabled: false,
  pinIsSet: false,
  pinValue: '',
};

const validPage = (v: string): v is PanelPageId => PANEL_PAGES.some((page) => page.id === v);
const clamp = (n: number, min: number, max: number, fallback: number): number =>
  Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;

/** Parse the anonymous upstream panel section without ever exposing its PIN. */
export function parseLcd(section: Section | undefined): LcdForm {
  if (section === undefined) return { ...defaults, pages: [...defaults.pages] };
  const rawPages = list(section, 'pages').filter(validPage);
  const rawOpacity = str(section, 'list_opacity')?.trim();
  const opacity = rawOpacity === '' ? NaN : Number(rawOpacity);
  const rawIdle = str(section, 'idle_mode');
  return {
    brightness: clamp(Number(str(section, 'brightness') ?? defaults.brightness), 10, 100, defaults.brightness),
    autoLock: clamp(Number(str(section, 'auto_lock') ?? defaults.autoLock), 1, 30, defaults.autoLock),
    idleMode: rawIdle === 'blank' ? 'blank' : 'on',
    background: clamp(Number(str(section, 'background') ?? defaults.background), 0, 8, defaults.background),
    listOpacity: opacity >= 0 && opacity <= 100 ? Math.round(opacity) : null,
    scroll: bool(section, 'scroll', true),
    testPages: bool(section, 'test_pages'),
    latitude: str(section, 'latitude') ?? '',
    longitude: str(section, 'longitude') ?? '',
    pages: rawPages.length > 0 ? rawPages : [...defaults.pages],
    pinEnabled: str(section, 'pin') !== undefined,
    pinIsSet: str(section, 'pin') !== undefined,
    pinValue: '',
  };
}

export function pageOn(form: LcdForm, id: PanelPageId): boolean {
  return form.pages.includes(id);
}

export function withPage(form: LcdForm, id: PanelPageId, on: boolean): LcdForm {
  if (on === pageOn(form, id)) return form;
  const pages = on ? [...form.pages, id] : form.pages.filter((page) => page !== id);
  return { ...form, pages };
}

export function movePage(form: LcdForm, id: PanelPageId, direction: -1 | 1): LcdForm {
  const index = form.pages.indexOf(id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= form.pages.length) return form;
  const pages = [...form.pages];
  const here = pages[index];
  const there = pages[target];
  if (here === undefined || there === undefined) return form;
  pages[index] = there;
  pages[target] = here;
  return { ...form, pages };
}

function coordinate(value: string, min: number, max: number): boolean {
  if (value.trim() === '') return false;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max;
}

export function validateLcd(form: LcdForm): string | undefined {
  if (!Number.isInteger(form.brightness) || form.brightness < 10 || form.brightness > 100)
    return tr('For brightness, enter a whole number from 10 to 100.');
  if (!Number.isInteger(form.autoLock) || form.autoLock < 1 || form.autoLock > 30)
    return tr('Set the idle timer to a whole number of minutes from 1 to 30.');
  if (!Number.isInteger(form.background) || form.background < 0 || form.background > 8)
    return tr('Choose a background pattern from 0 to 8.');
  if (form.listOpacity !== null && (!Number.isInteger(form.listOpacity) || form.listOpacity < 0 || form.listOpacity > 100))
    return tr('For opacity, enter a whole number from 0 to 100 or leave the field blank.');
  if (form.pages.length === 0) return tr('Keep at least one touchscreen page enabled.');
  if (form.pages.includes('weather')) {
    const latitudeSet = form.latitude.trim() !== '';
    const longitudeSet = form.longitude.trim() !== '';
    if (
      latitudeSet !== longitudeSet ||
      (latitudeSet && !coordinate(form.latitude, -90, 90)) ||
      (longitudeSet && !coordinate(form.longitude, -180, 180))
    ) {
      return tr('Weather needs a valid latitude (−90 to 90) and longitude (−180 to 180).');
    }
  }
  if (form.pinEnabled && !form.pinIsSet && !/^\d{6}$/.test(form.pinValue)) {
    return tr('Enter a six-digit PIN to enable the panel lock.');
  }
  if (form.pinValue !== '' && !/^\d{6}$/.test(form.pinValue)) return tr('Use exactly six digits for the panel PIN.');
  return undefined;
}

/** UCI changes to the first upstream `config panel` section. */
export function toChanges(form: LcdForm, sections: readonly Section[]): Change[] {
  const section = sections.find((item) => item['.type'] === 'panel');
  const values: Record<string, string | string[]> = {
    brightness: String(clamp(form.brightness, 10, 100, defaults.brightness)),
    auto_lock: String(clamp(form.autoLock, 1, 30, defaults.autoLock)),
    idle_mode: form.idleMode,
    background: String(clamp(form.background, 0, 8, defaults.background)),
    ...(form.listOpacity === null ? {} : { list_opacity: String(clamp(form.listOpacity, 0, 100, 0)) }),
    scroll: form.scroll ? '1' : '0',
    test_pages: form.testPages ? '1' : '0',
    pages: form.pages,
  };
  const nextLatitude = form.latitude.trim();
  const nextLongitude = form.longitude.trim();
  if (nextLatitude !== '') values['latitude'] = nextLatitude;
  if (nextLongitude !== '') values['longitude'] = nextLongitude;

  const changes: Change[] = [
    section === undefined
      ? { op: 'add', config: 'glinet_panel', type: 'panel', name: 'panel', values }
      : { op: 'set', config: 'glinet_panel', section: section['.name'], values },
  ];
  if (section !== undefined) {
    const unset = ['latitude', 'longitude', 'list_opacity'].filter(
      (key) => values[key] === undefined && section[key] !== undefined,
    );
    if (unset.length > 0) changes.push({ op: 'unset', config: 'glinet_panel', section: section['.name'], options: unset });
    const oldPin = str(section, 'pin');
    if (!form.pinEnabled && oldPin !== undefined) {
      changes.push({ op: 'unset', config: 'glinet_panel', section: section['.name'], options: ['pin'] });
    } else if (form.pinEnabled && form.pinValue !== '') {
      changes.push({ op: 'set', config: 'glinet_panel', section: section['.name'], values: { pin: form.pinValue } });
    }
  } else if (form.pinEnabled && form.pinValue !== '') {
    changes.push({ op: 'set', config: 'glinet_panel', section: 'panel', values: { pin: form.pinValue } });
  }
  return changes;
}
