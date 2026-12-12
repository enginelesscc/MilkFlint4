// About this router: the full read-out Home's System card links to. It opens
// on the router's name, model, firmware and how long it's been up, then
// every figure it reports about itself: hardware and firmware in full, each
// core, memory in parts, storage, its addresses and every temperature
// sensor. Read every 3 s while the page is open; the Processor card opens
// the process list.
import { locale, tr, trNodes } from '@/lib/i18n';
import { SearchIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { ProcessesButton, ProcessesSheet } from '@/components/processes/processes-sheet';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import { getInterfaces, ipv4, type NetworkInterface, wanInterfaces, wanIpv6 } from '@/lib/api/network';
import { getStats, type Stats } from '@/lib/api/stats';
import {
  type Board,
  firmwareName,
  getBoard,
  getInfo,
  getInstalledPackages,
  memoryInUse,
  type SystemInfo,
} from '@/lib/api/system';
import { formatBytes, formatDuration, formatNumber, formatPercent } from '@/lib/format';
import { href, useSubPath } from '@/lib/router';
import { cn, errorMessage } from '@/lib/utils';

interface Overview {
  board: Board;
  info: SystemInfo;
  stats: Stats;
  interfaces: NetworkInterface[];
  cores: number[] | undefined;
}

const getTitle = () => tr('About this router');
const getDescription = () =>
  tr(
    'Everything the router reports about itself, read every 3 s: hardware, firmware, memory, storage, addresses and temperatures.',
  );

/** A label and its value on one line; a long value (`wrap`) wraps rather than running out of the card, a short one keeps together. */
function Row({ label, children, wrap = false }: { label: string; children: ReactNode; wrap?: boolean }): ReactElement {
  return (
    <div className="flex items-baseline justify-between gap-6 py-2.5 text-sm">
      <dt className={cn('text-muted-foreground', wrap ? 'shrink-0' : 'min-w-0')}>{label}</dt>
      <dd className={cn('text-right font-medium tabular', wrap ? 'min-w-0 break-words' : 'shrink-0 whitespace-nowrap')}>
        {children}
      </dd>
    </div>
  );
}

function Meter({
  label,
  used,
  total,
  format,
}: {
  label: string;
  used: number;
  total: number;
  format: (n: number) => string;
}): ReactElement {
  const pct = total > 0 ? (used / total) * 100 : 0;
  return (
    <div className="flex flex-col gap-1.5 py-3">
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span className="min-w-0 text-muted-foreground">{label}</span>
        <span className="shrink-0 font-medium whitespace-nowrap tabular">
          {format(used)} <span className="font-normal text-muted-foreground">{trNodes('of {0}', format(total))}</span>
        </span>
      </div>
      <Progress
        value={pct}
        aria-label={`${label}: ${formatPercent(pct / 100)}`}
        indicatorClassName={pct > 85 ? 'bg-destructive' : pct > 65 ? 'bg-warning' : 'bg-chart-1'}
      />
    </div>
  );
}

/** A cell of the opening answer: its label above its value, or beside it on a phone. */
function Cell({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-4 px-5 py-3 md:flex-col md:items-start md:justify-start md:gap-1 md:py-4">
      <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-sm font-medium break-words tabular md:text-left">{children}</dd>
    </div>
  );
}

/** What a temperature sensor measures: the port or radio it's on, else its own name. */
function sensorLabel(t: Stats['temperatures'][number], wan: NetworkInterface | undefined): string {
  if (typeof t.port === 'string') {
    if (t.port === wan?.device || t.port === wan?.l3_device) return tr('WAN port');
    const lan = /^lan(\d+)$/.exec(t.port);
    return lan === null ? `Port ${t.port}` : tr('LAN {0} port', lan[1] ?? '');
  }
  if (typeof t.wiphy === 'string') return tr('Wi-Fi radio {0}', t.wiphy);
  return /cpu/i.test(t.name) ? 'CPU' : t.name;
}

function tempBadge(c: number): ReactElement | null {
  if (c >= 85) return <Badge variant="destructive">{tr('Hot')}</Badge>;
  if (c >= 70) return <Badge variant="warning">Warm</Badge>;
  return null;
}

function InstalledPackagesCard(): ReactElement {
  const { data: packages, error, loading, reload } = useLoad(getInstalledPackages);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    if (packages === undefined) return [];
    const q = query.trim().toLowerCase();
    if (q === '') return packages;
    return packages.filter((p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q));
  }, [packages, query]);

  return (
    <Card id="packages">
      <CardHeading
        title={tr('Installed packages')}
        status={
          packages === undefined
            ? undefined
            : tr(packages.length === 1 ? '{0} package installed' : '{0} packages installed', formatNumber(packages.length))
        }
      />
      <CardContent className="flex flex-col gap-3">
        {error !== undefined && packages === undefined ? (
          <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <span>{trNodes('Couldn’t read installed packages: {0}', errorMessage(error))}</span>
            <button type="button" onClick={reload} className="cursor-pointer font-medium link">
              {tr('Retry')}
            </button>
          </div>
        ) : (
          <>
            <div className="relative max-w-sm">
              <SearchIcon
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={query}
                disabled={loading}
                placeholder={tr('Filter installed packages')}
                aria-label={tr('Filter installed packages by name or description')}
                className="pl-9"
                onChange={(e) => {
                  setQuery(e.target.value);
                }}
              />
            </div>
            <div className="max-h-96 overflow-auto rounded-md border">
              <table className="w-full border-separate border-spacing-0 text-sm">
                <caption className="sr-only">{tr('Installed firmware packages')}</caption>
                <thead>
                  <tr>
                    <th className="sticky top-0 z-10 border-b bg-popover px-3 py-2 text-left text-xs font-medium text-muted-foreground">
                      {tr('Package')}
                    </th>
                    <th className="sticky top-0 z-10 border-b bg-popover px-3 py-2 text-left text-xs font-medium text-muted-foreground">
                      Version
                    </th>
                    <th className="sticky top-0 z-10 hidden border-b bg-popover px-3 py-2 text-right text-xs font-medium text-muted-foreground sm:table-cell">
                      {tr('Size')}
                    </th>
                    <th className="sticky top-0 z-10 hidden border-b bg-popover px-3 py-2 text-left text-xs font-medium text-muted-foreground md:table-cell">
                      {tr('Description')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loading && packages === undefined ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">
                        {tr('Loading packages…')}
                      </td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">
                        {packages?.length === 0 ? tr('No package database found.') : tr('No matching packages.')}
                      </td>
                    </tr>
                  ) : (
                    filtered.map((pkg) => (
                      <tr key={pkg.name} className="hover:bg-muted/40">
                        <td className="border-b px-3 py-2 font-mono text-xs font-medium">{pkg.name}</td>
                        <td className="border-b px-3 py-2 font-mono text-xs text-muted-foreground">
                          {pkg.version !== '' ? pkg.version : '—'}
                        </td>
                        <td className="hidden border-b px-3 py-2 text-right text-xs text-muted-foreground tabular sm:table-cell">
                          {pkg.size > 0 ? formatBytes(pkg.size) : '—'}
                        </td>
                        <td className="hidden border-b px-3 py-2 text-xs text-muted-foreground md:table-cell">
                          {pkg.description !== '' ? pkg.description : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function SystemOverviewPage(): ReactElement {
  const sub = useSubPath();
  const [manualProcessesOpen, setManualProcessesOpen] = useState(false);
  const processesOpen = manualProcessesOpen || sub === 'processes';
  const prevCpu = useRef<Stats['cpu']>(undefined);
  const { data, error, refresh } = usePoll(async (): Promise<Overview> => {
    const [board, info, stats, interfaces] = await Promise.all([getBoard(), getInfo(), getStats(), getInterfaces()]);
    const before = new Map(prevCpu.current?.map((c) => [c.name, c]));
    const cores =
      prevCpu.current === undefined
        ? undefined
        : stats.cpu
            .filter((c) => c.name !== 'cpu')
            .map((c) => {
              const p = before.get(c.name);
              const total = c.total - (p?.total ?? c.total);
              return total > 0 ? 1 - (c.idle - (p?.idle ?? c.idle)) / total : 0;
            });
    prevCpu.current = stats.cpu;
    return { board, info, stats, interfaces, cores };
  }, 3000);

  const ready = data !== undefined;
  useEffect(() => {
    if (sub === 'packages' && ready) {
      document.getElementById('packages')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [sub, ready]);

  if (data === undefined) {
    return (
      <>
        <PageHeader title={getTitle()} description={getDescription()} />
        {error === undefined ? <FormSkeleton /> : <LoadError error={error} retry={refresh} />}
      </>
    );
  }

  const { board, info, stats, interfaces, cores } = data;
  const mem = info.memory;
  const used = memoryInUse(mem);
  const wan = interfaces.find((i) => i.interface === 'wan');
  const lan = interfaces.find((i) => i.interface === 'lan');
  const v6 = wanIpv6(wanInterfaces(interfaces));
  const coreRows = cores ?? stats.cpu.filter((c) => c.name !== 'cpu').map(() => undefined);
  const time = new Date(info.localtime * 1000);

  return (
    <>
      <PageHeader title={getTitle()} description={getDescription()} />
      <div className="flex flex-col gap-4">
        <Card className="gap-0 py-0">
          <dl className="grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] md:divide-x">
            <div className="flex min-w-0 flex-col gap-1 border-b px-5 py-4 md:border-b-0">
              <dt className="sr-only">Router</dt>
              <dd className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-lg font-semibold tracking-tight">{board.hostname}</span>
                <span className="text-sm text-muted-foreground">{board.model ?? 'Router'}</span>
              </dd>
            </div>
            <Cell label="Firmware">{firmwareName(board.release) ?? '—'}</Cell>
            <Cell label={tr('Up for')}>{formatDuration(info.uptime)}</Cell>
            <Cell label={tr('Router time')}>
              {time.toLocaleString(locale, { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'medium' })}
            </Cell>
          </dl>
        </Card>

        <div className="grid items-start gap-4 xl:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            <Card>
              <CardHeading
                title={tr('Hardware and firmware')}
                status={
                  <>
                    {trNodes(
                      'To install another firmware, see {0}.',
                      <a href={href('upgrade')} className="font-medium link">
                        {tr('Upgrade')}
                      </a>,
                    )}
                  </>
                }
              />
              <CardContent>
                <dl className="divide-y">
                  <Row label={tr('Model')} wrap>
                    {board.model ?? '—'}
                  </Row>
                  <Row label="Board" wrap>
                    {board.board_name ?? '—'}
                  </Row>
                  <Row label={tr('Processor')} wrap>
                    {board.system ?? '—'}
                  </Row>
                  <Row label="Firmware" wrap>
                    {firmwareName(board.release) ?? '—'}
                  </Row>
                  {board.release?.description !== undefined && board.release.description !== firmwareName(board.release) && (
                    <Row label={tr('OpenWrt release')} wrap>
                      {board.release.description}
                    </Row>
                  )}
                  <Row label="Kernel">{board.kernel ?? '—'}</Row>
                  {board.rootfs_type !== undefined && <Row label={tr('Root file system')}>{board.rootfs_type}</Row>}
                </dl>
              </CardContent>
            </Card>
            <Card>
              <CardHeading title={tr('Memory')} status={tr('{0} in all', formatBytes(mem.total))} />
              <CardContent>
                <Meter label={tr('In use')} used={used} total={mem.total} format={formatBytes} />
                <dl className="divide-y border-t">
                  <Row label={tr('Cached (freed when needed)')}>{formatBytes(mem.cached ?? 0)}</Row>
                  <Row label={tr('Buffered (freed when needed)')}>{formatBytes(mem.buffered)}</Row>
                  {mem.available !== undefined && <Row label={tr('Available')}>{formatBytes(mem.available)}</Row>}
                  <Row label={tr('Free')}>{formatBytes(mem.free)}</Row>
                  <Row label={tr('Shared')}>{formatBytes(mem.shared)}</Row>
                  {info.swap !== undefined && info.swap.total > 0 && (
                    <Row label={tr('Swap used')}>{formatBytes(info.swap.total - info.swap.free)}</Row>
                  )}
                </dl>
              </CardContent>
            </Card>
            <Card>
              <CardHeading
                title={tr('Temperatures')}
                description={stats.temperatures.length === 0 ? undefined : tr('Each sensor the router has, now.')}
              />
              <CardContent>
                {stats.temperatures.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{tr('This router reports no temperature sensors.')}</p>
                ) : (
                  <dl className="divide-y">
                    {stats.temperatures.map((t) => (
                      <div key={t.name} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                        <dt className="flex min-w-0 flex-col">
                          <span>{sensorLabel(t, wan)}</span>
                          <span className="truncate font-mono text-xs text-muted-foreground">{t.name}</span>
                        </dt>
                        <dd className="flex shrink-0 items-center gap-2">
                          {tempBadge(t.celsius)}
                          <span className="font-medium tabular">{t.celsius.toFixed(1)} °C</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </CardContent>
            </Card>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <Card>
              <CardHeading
                title={tr('Processor')}
                status={tr('{0} cores, over the last 3 s', String(coreRows.length))}
                action={<ProcessesButton look="card" />}
              />
              <CardContent className="flex flex-col gap-3">
                <ul className="flex flex-col gap-2.5">
                  {coreRows.map((c, i) => (
                    <li key={i} className="grid grid-cols-[4rem_minmax(0,1fr)_3rem] items-center gap-3 text-sm">
                      <span className="text-muted-foreground">{trNodes('Core {0}', i)}</span>
                      <Progress
                        value={(c ?? 0) * 100}
                        aria-label={tr('Core {0}: {1}', String(i), c === undefined ? tr('reading') : formatPercent(c))}
                        indicatorClassName="bg-chart-1"
                      />
                      <span className="text-right font-medium tabular">{c === undefined ? '—' : formatPercent(c)}</span>
                    </li>
                  ))}
                </ul>
                <dl className="divide-y border-t">
                  <Row label={tr('Load, 1 · 5 · 15 min')}>{info.load.map((l) => (l / 65536).toFixed(2)).join(' · ')}</Row>
                </dl>
              </CardContent>
            </Card>
            <Card>
              <CardHeading
                title={tr('Storage and connections')}
                description={tr('Installed packages and settings use the writable overlay.')}
              />
              <CardContent className="divide-y">
                {info.root !== undefined && (
                  <Meter label="Overlay (/)" used={info.root.used * 1024} total={info.root.total * 1024} format={formatBytes} />
                )}
                {info.tmp !== undefined && (
                  <Meter
                    label={tr('Temporary (/tmp, in memory)')}
                    used={info.tmp.used * 1024}
                    total={info.tmp.total * 1024}
                    format={formatBytes}
                  />
                )}
                {stats.conntrack.count !== null && stats.conntrack.max !== null && (
                  <Meter
                    label={tr('Tracked connections')}
                    used={stats.conntrack.count}
                    total={stats.conntrack.max}
                    format={(n) => formatNumber(n)}
                  />
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeading
                title={tr('Addresses')}
                status={
                  <>
                    {trNodes(
                      'Set on {0} and {1}.',
                      <a href={href('internet')} className="font-medium link">
                        Internet
                      </a>,
                      <a href={href('lan')} className="font-medium link">
                        LAN
                      </a>,
                    )}
                  </>
                }
              />
              <CardContent>
                <dl className="divide-y">
                  <Row label="LAN">{ipv4(lan) ?? '—'}</Row>
                  <Row label={tr('WAN IPv4')}>{ipv4(wan) ?? (wan?.up === true ? tr('none') : tr('not connected'))}</Row>
                  <Row label={tr('WAN IPv6')} wrap>
                    {v6.address ?? (v6.range === undefined ? '—' : tr('none of its own'))}
                  </Row>
                  {v6.range !== undefined && (
                    <Row label={tr('IPv6 range')} wrap>
                      {v6.range}
                    </Row>
                  )}
                  <Row label={tr('DNS servers')} wrap>
                    {wan?.['dns-server']?.join(', ') ?? '—'}
                  </Row>
                </dl>
              </CardContent>
            </Card>
          </div>
        </div>
        <InstalledPackagesCard />
      </div>
      <ProcessesSheet
        open={processesOpen}
        onOpenChange={(next) => {
          setManualProcessesOpen(next);
          if (!next && sub === 'processes') {
            window.location.hash = href('system-overview');
          }
        }}
      />
    </>
  );
}
