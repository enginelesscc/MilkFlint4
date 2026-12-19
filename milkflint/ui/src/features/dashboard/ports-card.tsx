// The compact layout keeps all ten Flint 4 sockets visible on one tile.
import { tr } from '@/lib/i18n';
import { EthernetPortIcon } from 'lucide-react';
import type { CSSProperties, ReactElement } from 'react';
import { formatBitrate } from '@/lib/format';
import { useDecorativeIcons } from '@/lib/presentation';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';
import { type Port, speedText } from './ports';
import type { Dashboard } from './use-dashboard';
import { Dot, OffNote, Way, Widget, WidgetLink } from './widget';
import { useWidgetInfo } from './widget-info';

/** "2.5G": a speed where a port's cell is narrow. */
function shortSpeed(mbit: number): string {
  return mbit >= 1000 ? `${String(mbit / 1000)}G` : `${String(mbit)}M`;
}

/** What the port carries, when it isn't what its label says. */
function unusual(p: Port): string | undefined {
  if (p.networks.length === 0) return p.link === undefined ? undefined : tr('Not used');
  const usual = p.wan ? 'Internet' : 'LAN';
  return p.networks.length === 1 && p.networks[0] === usual ? undefined : p.networks.join(', ');
}

/** A port's whole state in words, for a screen reader and a pointer's hover. */
function described(p: Port): string {
  const link =
    p.link === undefined
      ? tr('Link status unavailable')
      : !p.link
        ? tr('No link')
        : p.mbit === undefined
          ? tr('Connected')
          : tr('connected at {0}{1}', speedText(p.mbit), p.half ? tr(', half duplex') : '');
  const max = p.maxMbit === undefined ? undefined : tr('Up to {0}', speedText(p.maxMbit));
  return [p.label, link, max, unusual(p)].filter(Boolean).join(' · ');
}

function Traffic({ p, show }: { p: Port; show: string }): ReactElement | null {
  if (p.link !== true || p.down === undefined) return null;
  return (
    <span data-fit className={cn('hidden flex-col text-xs text-muted-foreground tabular', show)}>
      <span className="truncate">
        <Way dir="down" /> {formatBitrate(p.down)}
      </span>
      <span className="truncate">
        <Way dir="up" /> {formatBitrate(p.up ?? 0)}
      </span>
    </span>
  );
}

// A full label and live traffic fit in a five-column grid on wider cards.
// On the smallest tile, show the current role and socket number.
function DenseCell({ p }: { p: Port }): ReactElement {
  const net = unusual(p);
  const number = /^WAN\/LAN (\d+)$/.exec(p.label)?.[1];
  const short = number === undefined ? p.label : `${p.wan ? 'WAN' : 'LAN'} ${number}`;
  const speed = p.link === undefined ? '?' : !p.link ? '—' : p.mbit === undefined ? tr('On') : shortSpeed(p.mbit);
  return (
    <li title={described(p)} className="flex min-w-0 items-start gap-1 text-xs @sm:gap-1.5">
      <span className="sr-only">{described(p)}</span>
      <Dot tone={p.link === true ? 'success' : 'off'} className="mt-1 @sm:mt-1.5" />
      <div className="min-w-0 flex-1">
        <div aria-hidden="true" className="flex items-center justify-between gap-0.5 @2xl:flex-col @2xl:items-start">
          <span className="truncate font-medium @sm:text-sm">
            <span className="@xs:hidden">{short}</span>
            <span className="hidden @xs:inline">{p.label}</span>
          </span>
          <span className={cn('shrink-0 tabular', p.half ? 'text-warning' : 'text-muted-foreground')}>
            <span className="@2xl:hidden">{speed}</span>
            <span className="hidden @2xl:inline">{p.mbit === undefined ? speed : speedText(p.mbit)}</span>
          </span>
        </div>
        {net !== undefined && (
          <span aria-hidden="true" data-fit="2" className="hidden truncate text-muted-foreground @2xl:block">
            {net}
          </span>
        )}
        <Traffic p={p} show="@2xl:flex" />
      </div>
    </li>
  );
}

function TinyCell({ p, icons }: { p: Port; icons: boolean }): ReactElement {
  return (
    <li className="flex min-w-0 flex-col items-start" title={described(p)}>
      <span className="sr-only">{described(p)}</span>
      {icons ? (
        <EthernetPortIcon
          aria-hidden="true"
          className={cn('size-4 shrink-0', p.link === true ? 'text-success' : 'text-muted-foreground/60')}
        />
      ) : (
        <Dot tone={p.link === true ? 'success' : 'off'} className="my-1" />
      )}
      <span aria-hidden="true" className="max-w-full truncate text-sm font-medium">
        {p.label}
      </span>
      <span
        aria-hidden="true"
        className={cn('max-w-full truncate text-xs tabular', p.half ? 'text-warning' : 'text-muted-foreground')}
      >
        {p.link === undefined ? '—' : !p.link ? tr('No link') : p.mbit === undefined ? tr('On') : shortSpeed(p.mbit)}
      </span>
    </li>
  );
}

function PortCell({ p, icons }: { p: Port; icons: boolean }): ReactElement {
  const net = unusual(p);
  return (
    <li className="flex min-w-0 items-start gap-2" title={described(p)}>
      {icons ? (
        <EthernetPortIcon
          aria-hidden="true"
          className={cn('mt-0.5 size-4 shrink-0', p.link === true ? 'text-success' : 'text-muted-foreground/60')}
        />
      ) : (
        <Dot tone={p.link === true ? 'success' : 'off'} className="mt-1.5" />
      )}
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium">{p.label}</span>
        <span className={cn('truncate text-xs tabular', p.half ? 'text-warning' : 'text-muted-foreground')}>
          {p.link === undefined ? (
            '—'
          ) : !p.link ? (
            tr('No link')
          ) : p.mbit === undefined ? (
            tr('Connected')
          ) : (
            <>
              <span className="@sm:hidden">{shortSpeed(p.mbit)}</span>
              <span className="hidden @sm:inline">{speedText(p.mbit)}</span>
              {p.half && tr(', half duplex')}
            </>
          )}
        </span>
        {net !== undefined && (
          <span data-fit="2" className="truncate text-xs text-muted-foreground">
            {net}
          </span>
        )}
        <Traffic p={p} show="@sm:flex" />
      </div>
    </li>
  );
}

export function PortsCard({ d }: { d: Dashboard }): ReactElement {
  const icons = useDecorativeIcons();
  const size = useWidgetInfo().size;
  const tiny = size.w === 1 && size.h === 1;
  const ports = d.ports;
  const linked = ports.filter((p) => p.link === true).length;
  const dense = ports.length > 6;
  const unknown = ports.some((p) => p.link === undefined);
  const link = <WidgetLink href={href('lan')}>LAN</WidgetLink>;
  if (ports.length === 0) {
    return (
      <Widget>
        <OffNote action={link}>{tr('Couldn’t load the Ethernet port list.')}</OffNote>
      </Widget>
    );
  }
  return (
    <Widget
      status={
        tiny || (unknown && linked === 0)
          ? undefined
          : unknown
            ? tr('{0} connected', String(linked))
            : linked === 0
              ? tr('None connected')
              : tr('{0} of {1} connected', String(linked), String(ports.length))
      }
      aside={link}
    >
      {dense ? (
        <ul
          aria-label={tr('Ethernet ports')}
          className="grid grid-cols-2 content-start gap-x-2 gap-y-3 px-3 @xs:gap-x-4 @xs:px-5 @2xl:grid-cols-5 @7xl:grid-cols-10"
        >
          {ports.map((p) => (
            <DenseCell key={p.device} p={p} />
          ))}
        </ul>
      ) : tiny ? (
        <ul aria-label={tr('Ethernet ports')} className="grid grid-cols-3 content-start gap-x-3 gap-y-1.5 px-5">
          {ports.map((p) => (
            <TinyCell key={p.device} p={p} icons={icons} />
          ))}
        </ul>
      ) : (
        <ul
          aria-label={tr('Ethernet ports')}
          // all in a row from 48rem: as many columns as there are ports
          style={{ '--ports': ports.length } as CSSProperties}
          className="grid grid-cols-2 content-start gap-x-3 gap-y-3 px-5 @sm:grid-cols-3 @sm:gap-y-4 @3xl:grid-cols-[repeat(var(--ports),minmax(0,1fr))]"
        >
          {ports.map((p) => (
            <PortCell key={p.device} p={p} icons={icons} />
          ))}
        </ul>
      )}
    </Widget>
  );
}
