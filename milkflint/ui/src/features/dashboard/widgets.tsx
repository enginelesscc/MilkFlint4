// Every widget Home can show, by id: what the catalogue says of it (title,
// one line, icon, group), the sizes it offers (columns by rows; the first is
// its default) and how it draws. WidgetId comes from this record's keys, so
// adding a widget is one entry here. A widget with nothing to show on this
// router (no temperature sensors) says so with `hidden`: Home leaves it out,
// and the catalogue says why.
import { tr } from '@/lib/i18n';
import {
  ActivityIcon,
  ArrowDownUpIcon,
  CableIcon,
  CalendarClockIcon,
  ChartBarDecreasingIcon,
  ChartColumnIcon,
  CpuIcon,
  EthernetPortIcon,
  GaugeIcon,
  GlobeIcon,
  type LucideIcon,
  MemoryStickIcon,
  MonitorSmartphoneIcon,
  RadioTowerIcon,
  RouteIcon,
  RouterIcon,
  ShieldBanIcon,
  ShieldUserIcon,
  ShieldXIcon,
  SmartphoneIcon,
  ThermometerIcon,
  UsersIcon,
  WaypointsIcon,
  WifiIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';
import type { Poll } from '@/hooks/use-poll';
import type { Live } from '../network-quality/live';
import { ClientsCard } from './clients-card';
import { DeviceControlCard } from './device-control-card';
import { GuestCard } from './guest-card';
import { InternetDetailsCard } from './internet-details-card';
import { type Catalog, type Height, type Layout, parseLayout, type Size, type Width } from './layout';
import { PathCard } from './path-card';
import { PortsCard } from './ports-card';
import { RadiosCard } from './radios-card';
import { CpuCard, MemoryCard } from './resources-cards';
import { ResponsivenessCard } from './responsiveness-card';
import { ScheduleCard } from './schedule-card';
import { AdGuardCard, BanipCard } from './security-cards';
import { SqmCard } from './sqm-card';
import { SystemCard } from './system-card';
import { TemperaturesCard } from './temperatures-card';
import { BusiestTile, CpuTile, DevicesTile, InternetTile, ResponsivenessTile, SqmTile, TemperatureTile, WifiTile } from './tiles';
import { TrafficCard } from './traffic-card';
import { UsageCard } from './usage-card';
import type { Dashboard } from './use-dashboard';
import { RemoteAccessCard, VpnCard } from './vpn-cards';

/** What every widget is drawn from: Home's own poll, Network Quality's pings, and the router's mode. */
export interface HomeData {
  d: Dashboard;
  /** Network Quality's samples, shared by the widgets that show them. */
  live: Poll<Live>;
  /** Access point mode: the way out is the main router. */
  ap: boolean;
}

export interface WidgetProps extends HomeData {
  /** The size it's placed at: for what it shows, not how (its card adapts to its box by container queries). */
  size: Size;
}

/** The catalogue's groups, in its order. */
export const GROUPS = ['Internet', 'Wi-Fi', 'Devices', 'Security', 'VPN', 'Router'] as const;
export type Group = (typeof GROUPS)[number];

export interface WidgetDef {
  readonly title: string;
  /** One line for the catalogue: what it shows. */
  readonly description: string;
  /** Lucide, and no other widget's (DESIGN.md, "Signature: Home's widgets"). */
  readonly icon: LucideIcon;
  readonly group: Group;
  /** The sizes it looks right at, its default first. */
  readonly sizes: readonly [Size, ...Size[]];
  readonly render: (props: WidgetProps) => ReactElement;
  /** Nothing to show on this router (not a feature that's off: the widget says so itself). */
  readonly hidden?: (data: HomeData) => boolean;
}

const size = (w: Width, h: Height): Size => ({ w, h });

export const widgets = {
  responsiveness: {
    get title(): string {
      return tr('Responsiveness');
    },
    get description(): string {
      return tr('Compare latency at idle and under load over the past hour.');
    },
    icon: ActivityIcon,
    group: 'Internet',
    sizes: [size(2, 2), size(3, 2), size(4, 2), size(1, 1)],
    render: ({ live, size: s }) => (s.w === 1 ? <ResponsivenessTile live={live} /> : <ResponsivenessCard live={live} />),
  },
  internet: {
    title: 'Internet',
    get description(): string {
      return tr('Connection status, current speeds and addresses assigned by your provider.');
    },
    icon: GlobeIcon,
    group: 'Internet',
    sizes: [size(1, 1), size(2, 1)],
    render: ({ d, ap }) => <InternetTile d={d} ap={ap} />,
  },
  throughput: {
    get title(): string {
      return tr('Throughput');
    },
    get description(): string {
      return tr('Download and upload speeds over the last two minutes.');
    },
    icon: ArrowDownUpIcon,
    group: 'Internet',
    sizes: [size(4, 1), size(2, 1), size(3, 1), size(2, 2)],
    render: ({ d }) => <TrafficCard d={d} />,
  },
  'internet-details': {
    get title(): string {
      return tr('Internet connection');
    },
    get description(): string {
      return tr('Connection type, IP addresses, gateway and DNS servers.');
    },
    icon: EthernetPortIcon,
    group: 'Internet',
    sizes: [size(1, 2), size(2, 1)],
    render: ({ d, ap }) => <InternetDetailsCard d={d} ap={ap} />,
  },
  'smart-queue': {
    title: 'Smart Queue',
    get description(): string {
      return tr('CAKE speed limits, queue delay, dropped packets and congestion marks.');
    },
    icon: GaugeIcon,
    group: 'Internet',
    sizes: [size(2, 1), size(1, 2), size(1, 1), size(2, 2)],
    render: ({ d, ap, size: s }) => (s.w === 1 && s.h === 1 ? <SqmTile d={d} ap={ap} /> : <SqmCard d={d} ap={ap} />),
  },
  path: {
    get title(): string {
      return tr('Path');
    },
    get description(): string {
      return tr('Connection quality at each step between the internet and your devices.');
    },
    icon: WaypointsIcon,
    group: 'Internet',
    sizes: [size(4, 1), size(2, 2), size(4, 2)],
    render: ({ d, ap, live }) => <PathCard d={d} ap={ap} live={live} />,
  },
  wifi: {
    get title(): string {
      return tr('Wi-Fi');
    },
    get description(): string {
      return tr('Active Wi-Fi bands and device counts.');
    },
    icon: WifiIcon,
    group: 'Wi-Fi',
    sizes: [size(1, 1), size(2, 1)],
    render: ({ d }) => <WifiTile d={d} />,
  },
  radios: {
    get title(): string {
      return tr('Radios');
    },
    get description(): string {
      return tr('Network names, channels, transmit power and connected devices by band.');
    },
    icon: RadioTowerIcon,
    group: 'Wi-Fi',
    sizes: [size(1, 1), size(2, 1)],
    render: ({ d }) => <RadiosCard d={d} />,
  },
  'busiest-devices': {
    get title(): string {
      return tr('Busiest Wi-Fi devices');
    },
    get description(): string {
      return tr('The busiest Wi-Fi devices and their signal strength.');
    },
    icon: ChartBarDecreasingIcon,
    group: 'Devices',
    sizes: [size(3, 2), size(2, 2), size(4, 1), size(4, 2), size(1, 1)],
    render: ({ d, size: s }) => (s.w === 1 ? <BusiestTile d={d} /> : <ClientsCard d={d} rows={s.h} />),
  },
  devices: {
    get title(): string {
      return tr('Devices');
    },
    get description(): string {
      return tr('Wired and wireless devices currently online.');
    },
    icon: MonitorSmartphoneIcon,
    group: 'Devices',
    sizes: [size(1, 1), size(2, 1)],
    render: ({ d }) => <DevicesTile d={d} />,
  },
  'device-control': {
    get title(): string {
      return tr('Device control');
    },
    get description(): string {
      return tr('Check internet access for each group or device and pause it when needed.');
    },
    icon: ShieldUserIcon,
    group: 'Devices',
    sizes: [size(2, 1), size(1, 1), size(1, 2), size(2, 2)],
    render: () => <DeviceControlCard />,
    hidden: ({ ap }) => ap,
  },
  usage: {
    get title(): string {
      return tr('Data usage');
    },
    get description(): string {
      return tr('Download and upload totals by device for the current period.');
    },
    icon: ChartColumnIcon,
    group: 'Devices',
    sizes: [size(2, 1), size(1, 1)],
    render: ({ ap }) => <UsageCard ap={ap} />,
  },
  ports: {
    get title(): string {
      return tr('Ethernet ports');
    },
    get description(): string {
      return tr('Ethernet port status, link speeds and current traffic.');
    },
    icon: CableIcon,
    group: 'Devices',
    sizes: [size(2, 1), size(4, 1), size(1, 1)],
    render: ({ d }) => <PortsCard d={d} />,
  },
  cpu: {
    title: 'CPU',
    get description(): string {
      return tr('CPU load and per-core usage over the last two minutes.');
    },
    icon: CpuIcon,
    group: 'Router',
    sizes: [size(2, 1), size(1, 2), size(4, 1), size(1, 1)],
    render: ({ d, size: s }) => (s.w === 1 && s.h === 1 ? <CpuTile d={d} /> : <CpuCard d={d} />),
  },
  memory: {
    get title(): string {
      return tr('Memory');
    },
    get description(): string {
      return tr('Memory use, including reclaimable buffers and cache.');
    },
    icon: MemoryStickIcon,
    group: 'Router',
    sizes: [size(1, 1), size(2, 1)],
    render: ({ d }) => <MemoryCard d={d} />,
  },
  system: {
    title: 'System',
    get description(): string {
      return tr('Uptime, firmware version, storage and open connections.');
    },
    icon: RouterIcon,
    group: 'Router',
    sizes: [size(1, 1), size(2, 1)],
    render: ({ d }) => <SystemCard d={d} />,
  },
  temperatures: {
    get title(): string {
      return tr('Temperatures');
    },
    get description(): string {
      return tr('Current, lowest and highest temperatures for each sensor.');
    },
    icon: ThermometerIcon,
    group: 'Router',
    sizes: [size(4, 1), size(2, 1), size(1, 2), size(1, 1)],
    render: ({ d, size: s }) => (s.w === 1 && s.h === 1 ? <TemperatureTile d={d} /> : <TemperaturesCard d={d} />),
    // a router (or VM) without sensors
    hidden: ({ d }) => d.stats.temperatures.length === 0,
  },
  schedules: {
    get title(): string {
      return tr('Scheduled tasks');
    },
    get description(): string {
      return tr('Upcoming tasks in the router’s local time.');
    },
    icon: CalendarClockIcon,
    group: 'Router',
    sizes: [size(1, 1)],
    render: ({ d }) => <ScheduleCard d={d} />,
  },
  'guest-wifi': {
    get title(): string {
      return tr('Guest Wi-Fi');
    },
    get description(): string {
      return tr('Guest network status and devices. Select Show to reveal the password and QR code.');
    },
    icon: UsersIcon,
    group: 'Wi-Fi',
    sizes: [size(2, 1), size(1, 1)],
    render: () => <GuestCard />,
    // a router-mode page: the main router has the guest network
    hidden: ({ ap }) => ap,
  },
  banip: {
    title: 'banIP',
    get description(): string {
      return tr('Addresses on banIP lists and connections blocked in the past hour.');
    },
    icon: ShieldXIcon,
    group: 'Security',
    sizes: [size(1, 1), size(2, 1)],
    render: () => <BanipCard />,
    // the main router faces the internet
    hidden: ({ ap }) => ap,
  },
  adguardhome: {
    title: 'AdGuard Home',
    get description(): string {
      return tr('Percentage of DNS requests blocked and average response time.');
    },
    icon: ShieldBanIcon,
    group: 'Security',
    sizes: [size(1, 1)],
    render: () => <AdGuardCard />,
    // the main router answers lookups
    hidden: ({ ap }) => ap,
  },
  vpn: {
    get title(): string {
      return tr('WireGuard client');
    },
    get description(): string {
      return tr('WireGuard client status and traffic totals.');
    },
    icon: RouteIcon,
    group: 'VPN',
    sizes: [size(1, 1)],
    render: () => <VpnCard />,
    // no internet port of its own to send traffic from
    hidden: ({ ap }) => ap,
  },
  'remote-access': {
    get title(): string {
      return tr('WireGuard server');
    },
    get description(): string {
      return tr('Devices connected to your home network over WireGuard.');
    },
    icon: SmartphoneIcon,
    group: 'VPN',
    sizes: [size(1, 1)],
    render: () => <RemoteAccessCard />,
    // a router-mode page: the main router faces the internet
    hidden: ({ ap }) => ap,
  },
} as const satisfies Record<string, WidgetDef>;

export type WidgetId = keyof typeof widgets;

/** The widgets as the layout functions need them. */
export const catalog: Catalog<WidgetId> = widgets;

/** A layout from anywhere (the router, a theme), as Home can show it. */
export function parseHome(raw: unknown): Layout<WidgetId> {
  return parseLayout(raw, catalog);
}

/** A widget's entry, as every entry's common shape. */
export function definition(id: WidgetId): WidgetDef {
  return widgets[id];
}

export function isWidgetId(id: string): id is WidgetId {
  return Object.hasOwn(widgets, id);
}

/** Every widget's id, in the registry's order. */
export const WIDGET_IDS: readonly WidgetId[] = Object.keys(widgets).filter(isWidgetId);
