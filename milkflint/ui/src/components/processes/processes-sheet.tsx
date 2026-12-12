// What's running on the router, as top shows it: each process's user, name,
// share of the processor and memory, in a side sheet opened from Home's CPU
// card and About's Processor card. The router is read only while the sheet
// is open: once, again a second later (CPU use needs two readings), then
// every 3 s; never while it's paused or the tab is hidden. A row opens to
// its command line, parent, state, threads and age.
import { tr, trNodes } from '@/lib/i18n';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronRightIcon,
  ListIcon,
  PauseIcon,
  PlayIcon,
  SearchIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { type ReactElement, type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Note } from '@/components/note';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { getProcesses, type ProcessList, type ProcessSignal, signalProcess } from '@/lib/api/processes';
import { formatBytes, formatDuration, formatNumber, formatPercent } from '@/lib/format';
import { href } from '@/lib/router';
import { UbusError, UbusStatus } from '@/lib/ubus';
import { cn, errorMessage } from '@/lib/utils';
import {
  CLOCK_TICKS,
  firstDirection,
  formatShare,
  type ProcessRow,
  type ProcessView,
  shownRows,
  type Snapshot,
  snapshot,
  type Sort,
  type SortKey,
  stateLabel,
} from './model';

const EVERY_MS = 3000;
/** the second reading, so CPU use shows soon after opening */
const FIRST_MS = 1000;

/** A firmware whose rpcd plugin has no `processes` yet (the UI pushed onto an older image). */
const unsupported = (err: unknown): boolean =>
  err instanceof UbusError && (err.code === UbusStatus.methodNotFound || err.code === UbusStatus.notFound);

/**
 * Reads the list while mounted and not paused. Each (re)start takes a fresh
 * base reading and shows figures from the one after it, so a resume never
 * shows the average over the pause.
 */
function useProcesses(paused: boolean): { snap: Snapshot | undefined; error: unknown; retry: () => void } {
  const [snap, setSnap] = useState<Snapshot>();
  const [error, setError] = useState<unknown>();
  const [tick, setTick] = useState(0);
  const base = useRef<ProcessList>(undefined);

  useEffect(() => {
    if (paused) return;
    let cancelled = false;
    let timer: number | undefined;
    let fresh = true;
    let busy = false;

    const run = async (): Promise<void> => {
      timer = undefined;
      busy = true;
      try {
        const next = await getProcesses();
        if (cancelled) return;
        const prev = fresh ? undefined : base.current;
        base.current = next;
        // a restart keeps the figures on show until there are new ones
        setSnap((shown) => (prev === undefined && shown !== undefined ? shown : snapshot(prev, next)));
        setError(undefined);
        if (!document.hidden) timer = window.setTimeout(() => void run(), fresh ? FIRST_MS : EVERY_MS);
        fresh = false;
      } catch (err) {
        if (cancelled) return;
        setError(err);
        if (!unsupported(err) && !document.hidden) timer = window.setTimeout(() => void run(), EVERY_MS);
      } finally {
        busy = false;
      }
    };
    const onVisibility = (): void => {
      if (document.hidden) {
        window.clearTimeout(timer);
        timer = undefined;
      } else if (timer === undefined && !busy) {
        fresh = true;
        void run();
      }
    };

    void run();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [paused, tick]);

  const retry = useCallback(() => {
    setTick((n) => n + 1);
  }, []);
  return { snap, error, retry };
}

const views: readonly { value: ProcessView; label: string }[] = [
  {
    value: 'all',
    get label(): string {
      return tr('All');
    },
  },
  {
    value: 'programs',
    get label(): string {
      return tr('Programs');
    },
  },
  {
    value: 'kernel',
    get label(): string {
      return tr('Kernel threads');
    },
  },
];

function SortHead({
  label,
  sortKey,
  sort,
  onSort,
  className,
}: {
  label: string;
  sortKey: SortKey;
  sort: Sort;
  onSort: (key: SortKey) => void;
  className?: string;
}): ReactElement {
  const active = sort.key === sortKey;
  const Arrow = sort.desc ? ArrowDownIcon : ArrowUpIcon;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : undefined}
      className={cn(
        'sticky top-0 z-10 h-10 border-b bg-popover px-3 text-left align-middle text-xs font-medium whitespace-nowrap text-muted-foreground first:pl-5 last:pr-5',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => {
          onSort(sortKey);
        }}
        className={cn(
          'inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-sm hover:text-foreground',
          active && 'text-foreground',
        )}
      >
        {label}
        {active && <Arrow className="size-3" aria-hidden />}
      </button>
    </th>
  );
}

/** One of the figures above the list: a label over its value. */
function Figure({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-base font-semibold tabular">{children}</dd>
    </div>
  );
}

function Detail({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }): ReactElement {
  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', wide && 'col-span-2 sm:col-span-3')}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  );
}

/** A row opened: what top's other columns and `ps -f` would say, plus signal actions for user-space processes. */
function Details({
  r,
  snap,
  id,
  onSignaled,
}: {
  r: ProcessRow;
  snap: Snapshot;
  id: string;
  onSignaled: () => void;
}): ReactElement {
  const { p } = r;
  const parent = p.ppid === 0 ? undefined : snap.names.get(p.ppid);
  const age = Math.max(0, snap.uptime - p.start / CLOCK_TICKS);
  const [confirmSig, setConfirmSig] = useState<'TERM' | 'KILL'>();
  const [sending, setSending] = useState<ProcessSignal>();
  const [sigErr, setSigErr] = useState<string>();

  const send = async (sig: ProcessSignal): Promise<void> => {
    setSending(sig);
    setSigErr(undefined);
    try {
      const res = await signalProcess(p.pid, sig);
      if (!res.ok) {
        setSigErr(res.error ?? tr('Failed to send SIG{0}.', sig));
        return;
      }
      setConfirmSig(undefined);
      onSignaled();
    } catch (err) {
      setSigErr(errorMessage(err));
    } finally {
      setSending(undefined);
    }
  };

  return (
    <tr id={id}>
      <td colSpan={5} className="border-b bg-muted/50 px-5 py-3">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
          <Detail label={tr('Command')} wide>
            {p.kernel ? (
              <span className="text-muted-foreground">{tr('Kernel threads do not have a command line.')}</span>
            ) : (
              <span className="font-mono text-xs break-all whitespace-pre-wrap">{p.cmd === '' ? p.name : p.cmd}</span>
            )}
          </Detail>
          <Detail label={tr('User')}>{p.user}</Detail>
          <Detail label={tr('Process ID')}>
            <span className="tabular">{p.pid}</span>
          </Detail>
          <Detail label={tr('Started by')}>
            {p.ppid === 0 ? (
              <span className="text-muted-foreground">{tr('The kernel, at boot')}</span>
            ) : (
              <span className="tabular">
                {parent ?? tr('A process that has ended')} <span className="text-muted-foreground">({p.ppid})</span>
              </span>
            )}
          </Detail>
          <Detail label={tr('State')}>{stateLabel(p.state)}</Detail>
          <Detail label="Threads">
            <span className="tabular">{formatNumber(p.threads)}</span>
          </Detail>
          <Detail label={tr('Started')}>
            <span className="tabular">{age < 1 ? tr('Just now') : tr('{0} ago', formatDuration(age))}</span>
          </Detail>
          <Detail label={tr('CPU time so far')}>
            <span className="tabular">{formatDuration(p.ticks / CLOCK_TICKS)}</span>
          </Detail>
        </dl>
        {!p.kernel && p.pid > 1 && (
          <div className="mt-3 flex flex-col gap-2 border-t pt-3">
            {confirmSig !== undefined ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-foreground">
                  {tr('Send')} <code>SIG{confirmSig}</code> {tr('to')} <span className="font-medium">{r.name}</span> (PID{' '}
                  <span className="tabular">{p.pid}</span>)?
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={sending !== undefined}
                    onClick={() => {
                      setConfirmSig(undefined);
                    }}
                  >
                    {tr('Cancel')}
                  </Button>
                  <Button
                    type="button"
                    variant={confirmSig === 'KILL' ? 'destructive' : 'default'}
                    size="sm"
                    disabled={sending !== undefined}
                    onClick={() => {
                      void send(confirmSig);
                    }}
                  >
                    {sending === confirmSig ? tr('Sending…') : tr('Confirm {0}', confirmSig)}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-xs text-muted-foreground">{tr('Signals')}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={sending !== undefined}
                  onClick={() => {
                    void send('HUP');
                  }}
                >
                  {sending === 'HUP' ? tr('Sending…') : tr('Reload (HUP)')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={sending !== undefined}
                  onClick={() => {
                    setConfirmSig('TERM');
                  }}
                >
                  {tr('Terminate (TERM)')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={sending !== undefined}
                  onClick={() => {
                    setConfirmSig('KILL');
                  }}
                >
                  {tr('Kill (KILL)')}
                </Button>
              </div>
            )}
            {sigErr !== undefined && <p className="text-xs text-destructive">{sigErr}</p>}
          </div>
        )}
      </td>
    </tr>
  );
}

function Row({
  r,
  snap,
  open,
  onToggle,
  onSignaled,
}: {
  r: ProcessRow;
  snap: Snapshot;
  open: boolean;
  onToggle: () => void;
  onSignaled: () => void;
}): ReactElement {
  const id = useId();
  const { p } = r;
  const idle = r.cpu === 0;
  return (
    <>
      <tr className={cn('transition-colors duration-fast hover:bg-muted/60', open && 'bg-muted/50 hover:bg-muted/50')}>
        <td className="w-full max-w-0 border-b py-0 pr-3 pl-5">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            onClick={onToggle}
            className="flex w-full min-w-0 cursor-pointer items-center gap-2 py-2 text-left"
          >
            <ChevronRightIcon
              aria-hidden
              className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-fast', open && 'rotate-90')}
            />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{r.name}</span>
              {/* wide: the command line; a phone, which has no User or PID column: those */}
              <span className="hidden truncate text-xs text-muted-foreground sm:block">
                {p.kernel ? tr('Kernel thread') : <span className="font-mono">{p.cmd === '' ? p.name : p.cmd}</span>}
              </span>
              <span className="truncate text-xs text-muted-foreground tabular sm:hidden">
                {p.kernel ? tr('Kernel thread') : p.user} · {p.pid}
              </span>
            </span>
          </button>
        </td>
        <td className="hidden border-b px-3 whitespace-nowrap text-muted-foreground sm:table-cell">{p.user}</td>
        <td className="hidden border-b px-3 text-right whitespace-nowrap text-muted-foreground tabular sm:table-cell">{p.pid}</td>
        <td
          className={cn(
            'border-b px-3 text-right font-medium whitespace-nowrap tabular',
            (idle || r.cpu === undefined) && 'font-normal text-muted-foreground',
          )}
        >
          {r.cpu === undefined ? '—' : formatShare(r.cpu)}
        </td>
        <td className="border-b pr-5 pl-3 text-right whitespace-nowrap tabular">
          {p.kernel ? <span className="text-muted-foreground">—</span> : formatBytes(p.rss)}
        </td>
      </tr>
      {open && <Details r={r} snap={snap} id={id} onSignaled={onSignaled} />}
    </>
  );
}

function Body(): ReactElement {
  const [paused, setPaused] = useState(false);
  const [view, setView] = useState<ProcessView>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>({ key: 'cpu', desc: true });
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const { snap, error, retry } = useProcesses(paused);

  const rows = useMemo(() => (snap === undefined ? [] : shownRows(snap.rows, view, query, sort)), [snap, view, query, sort]);
  const onSort = (key: SortKey): void => {
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: firstDirection(key) }));
  };
  const toggle = (key: string): void => {
    setOpened((was) => {
      const next = new Set(was);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };
  const kernel = snap?.rows.filter((r) => r.p.kernel).length ?? 0;

  return (
    <>
      <div className="flex flex-col gap-1 border-b px-5 py-4 pr-12">
        <SheetTitle>{tr('Processes')}</SheetTitle>
        <SheetDescription>{tr('Running processes refresh every three seconds while this panel is open.')}</SheetDescription>
      </div>

      <div className="flex flex-col gap-3 border-b px-5 py-3">
        {/* the same overall figures as Home's, then top's count */}
        <dl className="flex flex-wrap gap-x-6 gap-y-2">
          <Figure label={tr('CPU in use')}>{snap?.cpu === undefined ? '—' : formatPercent(snap.cpu)}</Figure>
          <Figure label={tr('Memory in use')}>{snap === undefined ? '—' : formatPercent(snap.memory)}</Figure>
          <Figure label={tr('Processes')}>
            {snap === undefined ? (
              '—'
            ) : (
              <>
                {formatNumber(snap.rows.length)}
                <span className="ml-1.5 hidden text-sm font-normal text-muted-foreground sm:inline">
                  {trNodes('{0} programs · {1} kernel threads', formatNumber(snap.rows.length - kernel), formatNumber(kernel))}
                </span>
              </>
            )}
          </Figure>
        </dl>
        {/* wide: one row; a phone: the kind and Pause, then the search under them */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <Segmented label={tr('Show')} value={view} options={views} onChange={setView} />
          <div className="flex items-center gap-3 sm:order-last">
            <span aria-live="polite" className="text-sm text-muted-foreground">
              {paused ? tr('Paused') : ''}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={snap === undefined}
              onClick={() => {
                setPaused((p) => !p);
              }}
            >
              {paused ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
              {paused ? tr('Resume') : 'Pause'}
            </Button>
          </div>
          <div className="relative w-full sm:w-auto sm:min-w-40 sm:flex-1">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={query}
              placeholder={tr('Find a process')}
              aria-label={tr('Find a process by name, command, user or process ID')}
              className="pl-9"
              onChange={(e) => {
                setQuery(e.target.value);
              }}
            />
          </div>
        </div>
        {error !== undefined && snap !== undefined && (
          <Note tone="warning" icon={<TriangleAlertIcon />}>
            {trNodes('Couldn’t refresh the process list ({0}). Showing the last results while we retry.', errorMessage(error))}
          </Note>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {snap === undefined ? (
          error === undefined ? (
            <div role="status" className="flex flex-col gap-3 px-5 py-4">
              <span className="sr-only">{tr('Reading the process list…')}</span>
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-9" />
              ))}
            </div>
          ) : unsupported(error) ? (
            <Note tone="info" icon={<TriangleAlertIcon />} className="px-5 py-4">
              {trNodes(
                'This firmware does not provide a process list. {0}',
                <a href={href('upgrade')} className="font-medium link">
                  {tr('Upgrade')}
                </a>,
              )}
            </Note>
          ) : (
            <Note
              tone="destructive"
              icon={<TriangleAlertIcon />}
              title={tr('Couldn’t load the process list')}
              className="px-5 py-4"
            >
              {errorMessage(error)}
              <Button variant="outline" size="sm" onClick={retry} className="mt-2 flex">
                {tr('Try again')}
              </Button>
            </Note>
          )
        ) : (
          <table className="w-full border-separate border-spacing-0 text-sm">
            <caption className="sr-only">{tr('Processes')}</caption>
            <thead>
              <tr>
                <SortHead label="Name" sortKey="name" sort={sort} onSort={onSort} className="w-full first:pl-11" />
                <SortHead label={tr('User')} sortKey="user" sort={sort} onSort={onSort} className="hidden sm:table-cell" />
                <SortHead label="PID" sortKey="pid" sort={sort} onSort={onSort} className="hidden text-right sm:table-cell" />
                <SortHead label="CPU" sortKey="cpu" sort={sort} onSort={onSort} className="text-right" />
                <SortHead label={tr('Memory')} sortKey="memory" sort={sort} onSort={onSort} className="text-right" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Row
                  key={r.key}
                  r={r}
                  snap={snap}
                  open={opened.has(r.key)}
                  onToggle={() => {
                    toggle(r.key);
                  }}
                  onSignaled={retry}
                />
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-muted-foreground">
                    {tr('No matching processes.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {snap !== undefined && (
        <p className="border-t px-5 py-3 text-xs text-muted-foreground">
          {snap.cores > 1
            ? tr(
                'CPU usage includes all {0} cores. One fully used core accounts for {1}.',
                formatNumber(snap.cores),
                formatShare(1 / snap.cores),
              )
            : ''}
          {tr('Memory shows the RAM used by each process. Kernel threads share the kernel’s memory.')}
        </p>
      )}
    </>
  );
}

/** The process list in a side sheet; mounted (and reading the router) only while open. */
export function ProcessesSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }): ReactElement {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-3xl">{open && <Body />}</SheetContent>
    </Sheet>
  );
}

/**
 * Opens the process list: a link-like "Processes ›" in a Home widget's
 * heading, or an outline button in a page card's.
 */
export function ProcessesButton({ look }: { look: 'widget' | 'card' }): ReactElement {
  const [open, setOpen] = useState(false);
  const show = (): void => {
    setOpen(true);
  };
  return (
    <>
      {look === 'widget' ? (
        <button
          type="button"
          onClick={show}
          className="inline-flex min-h-6 cursor-pointer items-center gap-0.5 text-sm font-medium link"
        >
          {tr('Processes')}
          <ChevronRightIcon className="size-4" aria-hidden="true" />
        </button>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={show}>
          <ListIcon aria-hidden />
          {tr('Processes')}
        </Button>
      )}
      <ProcessesSheet open={open} onOpenChange={setOpen} />
    </>
  );
}
