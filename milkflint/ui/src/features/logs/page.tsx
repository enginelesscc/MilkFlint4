import { tr, trNodes } from '@/lib/i18n';
import {
  BugOffIcon,
  DownloadIcon,
  PauseIcon,
  PlayIcon,
  SatelliteDishIcon,
  SearchIcon,
  ServerOffIcon,
  ShieldCheckIcon,
  ShieldOffIcon,
  WifiOffIcon,
} from 'lucide-react';
import { type ReactElement, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Note } from '@/components/note';
import { PageHeader } from '@/components/layout/page-header';
import { LoadError } from '@/components/page-states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { usePoll } from '@/hooks/use-poll';
import { formatBytes } from '@/lib/format';
import { tabFrom, tabHref, useSubPath } from '@/lib/router';
import { getLogStatus, type LogKind, type LogStatus, readLog } from './api';
import { LogSettingsCard } from './settings';

const kinds: { id: LogKind; label: string; title: string }[] = [
  {
    id: 'system',
    label: 'System',
    get title(): string {
      return tr('System log');
    },
  },
  {
    id: 'kernel',
    label: 'Kernel',
    get title(): string {
      return tr('Kernel log');
    },
  },
  {
    id: 'wifi',
    get label(): string {
      return tr('Wi-Fi');
    },
    get title(): string {
      return tr('Wi-Fi log');
    },
  },
  {
    id: 'radar',
    label: 'Radar',
    get title(): string {
      return tr('Radar log');
    },
  },
  {
    id: 'debug',
    get label(): string {
      return tr('Debug');
    },
    get title(): string {
      return tr('Debug log');
    },
  },
  {
    id: 'dns',
    label: 'DNS',
    get title(): string {
      return tr('DNS log');
    },
  },
  {
    id: 'banip',
    label: 'banIP',
    get title(): string {
      return tr('banIP log');
    },
  },
  {
    id: 'crash',
    get label(): string {
      return tr('Crashes');
    },
    get title(): string {
      return tr('Crash reports');
    },
  },
];

const placeholders: Record<LogKind, string> = {
  get system(): string {
    return tr('Filter by service or message');
  },
  get kernel(): string {
    return tr('Filter by service or message');
  },
  get wifi(): string {
    return tr('Filter by device or Wi-Fi event');
  },
  get radar(): string {
    return tr('Filter by radar event or channel');
  },
  get debug(): string {
    return tr('Filter by counter, queue or service');
  },
  get dns(): string {
    return tr('Filter by domain or device');
  },
  get banip(): string {
    return tr('Filter by list name or message');
  },
  get crash(): string {
    return tr('Filter by driver or error');
  },
};

function severity(line: string): 'error' | 'warning' | undefined {
  if (/\.(err|crit|alert|emerg)\b|\berror\b|\bfailed\b|BUG:|Oops|Kernel panic/i.test(line)) return 'error';
  if (/\.warn\b|\bwarning\b|WARNING:|RADAR-DETECTED/i.test(line)) return 'warning';
  return undefined;
}

function debugOn(status: LogStatus | undefined): boolean {
  return status?.counters === true || status?.snapshot === true;
}

// where the log shown comes from, for the line above it
function source(kind: LogKind, status: LogStatus | undefined): string {
  if (status === undefined) return '';
  if (kind === 'wifi' && !status.wifi) return 'off';
  if (kind === 'debug' && !debugOn(status)) return 'off';
  if (kind === 'dns' && status.dns !== true) return 'off';
  if (kind === 'radar') {
    if (status.radar === false) return 'off';
    const bytes = status.radar_bytes ?? null;
    return tr('kept across restarts{0}', bytes === null ? '' : tr(', {0} saved', formatBytes(bytes)));
  }
  if (kind === 'banip')
    return tr(
      'banIP activity{0} · See banIP for blocked traffic',
      status.persist ? tr(', kept across restarts') : tr(', since the last restart'),
    );
  if (kind === 'crash') {
    if (status.kfence_active !== true) return tr('Crash history clears when the router loses power.');
    return tr(
      'Crash history clears on power loss. Memory errors {0}',
      status.persist ? tr('are saved across restarts.') : tr('are available for the current boot.'),
    );
  }
  const bytes =
    kind === 'wifi'
      ? status.wifi_bytes
      : kind === 'debug'
        ? (status.debug_bytes ?? null)
        : kind === 'dns'
          ? (status.dns_bytes ?? null)
          : status.system_bytes;
  if (status.persist) return tr('kept across restarts{0}', bytes === null ? '' : tr(', {0} saved', formatBytes(bytes)));
  return tr('since the last restart');
}

/** Why the log shown is quiet, and where to turn it on. */
function OffNote({ kind, status, empty }: { kind: LogKind; status: LogStatus | undefined; empty: boolean }): ReactElement | null {
  if (kind === 'wifi' && status?.wifi === false) {
    return (
      <Note tone="info" icon={<WifiOffIcon />} title={tr('The Wi-Fi log is off')}>
        {tr('Enable it in Log settings below. Existing entries remain visible.')}
      </Note>
    );
  }
  if (kind === 'radar' && status?.radar === false) {
    return (
      <Note tone="info" icon={<SatelliteDishIcon />} title={tr('The radar log is off')}>
        {tr('Enable it in Log settings below. Existing entries remain visible.')}
      </Note>
    );
  }
  if (kind === 'debug' && status !== undefined && !debugOn(status)) {
    return (
      <Note tone="info" icon={<BugOffIcon />} title={tr('The debug log is off')}>
        {tr('Enable counters or snapshots in Diagnostics below. Existing entries remain visible.')}
      </Note>
    );
  }
  if (kind === 'dns' && status !== undefined && status.dns !== true) {
    return (
      <Note tone="info" icon={<ServerOffIcon />} title={tr('The DNS log is off')}>
        {tr('Enable it in Log settings below to record slow or failed DNS lookups. Existing entries remain visible.')}
      </Note>
    );
  }
  if (kind === 'crash') {
    return (
      <div className="flex flex-col gap-3">
        {empty && (
          <Note tone="success" icon={<ShieldCheckIcon />} title={tr('No crash reports')}>
            {tr('The router can recover kernel messages after a crash and restart. A power loss clears this crash history.')}
          </Note>
        )}
        {status?.kfence_active === false && (
          <Note tone="info" icon={<ShieldOffIcon />} title={tr('The memory error checker is off')}>
            {tr('Enable KFENCE in Diagnostics below to include kernel memory errors. Crash reports are available either way.')}
          </Note>
        )}
      </div>
    );
  }
  return null;
}

export function LogsPage(): ReactElement {
  // the log shown is in the address (#/logs/radar), so a link or the menu's search opens its tab
  const sub = useSubPath();
  const kind = tabFrom(sub === 'diagnostics' ? 'debug' : sub, kinds, 'system');
  const setKind = (k: LogKind): void => {
    window.location.hash = tabHref('logs', k, 'system');
  };
  const [lines, setLines] = useState('500');
  const [query, setQuery] = useState('');
  const [follow, setFollow] = useState(true);
  const box = useRef<HTMLPreElement>(null);
  const atBottom = useRef(true);

  const { data, error, refresh } = usePoll(() => readLog(kind, Number(lines)), follow ? 5000 : 3_600_000, `${kind}:${lines}`);
  const { data: status, refresh: refreshStatus } = usePoll(getLogStatus, 15_000);
  const parsedLines = useMemo(
    () =>
      (data?.lines ?? []).map((text) => {
        const s = severity(text);
        const cls =
          s === 'error'
            ? 'whitespace-pre-wrap text-destructive'
            : s === 'warning'
              ? 'whitespace-pre-wrap text-warning'
              : 'whitespace-pre-wrap';
        return { text, cls };
      }),
    [data],
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q === '' ? parsedLines : parsedLines.filter((item) => item.text.toLowerCase().includes(q));
  }, [parsedLines, query]);

  // Remember the position before a poll grows the log. A different log
  // opens at its newest line, even if we were reading back in the last one.
  useLayoutEffect(() => {
    atBottom.current = true;
  }, [kind]);

  useLayoutEffect(() => {
    const el = box.current;
    if (el === null) return;
    if (follow && atBottom.current) el.scrollTop = el.scrollHeight;
    if (el.scrollHeight <= el.clientHeight) atBottom.current = true;
  }, [shown, follow]);

  const download = (): void => {
    const url = URL.createObjectURL(new Blob([`${(data?.lines ?? []).join('\n')}\n`], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${kind}-log-${new Date().toISOString().slice(0, 19).replaceAll(':', '')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const where = source(kind, status);
  const reports = (status?.crash_reports ?? 0) + (status?.memory_reports ?? 0);
  const onApplied = useCallback(() => {
    refreshStatus();
    refresh();
  }, [refreshStatus, refresh]);
  const title = kinds.find((k) => k.id === kind)?.title ?? tr('Log');

  return (
    <>
      <PageHeader
        title={tr('Logs')}
        description={tr('New entries appear at the bottom. Scroll up to read older entries without losing your place.')}
      />
      <div className="flex flex-col gap-4">
        <Card className="gap-0 pt-4 pb-5">
          <div className="px-5">
            <Tabs
              label={tr('Log')}
              prefix="logs"
              value={kind}
              onChange={setKind}
              items={kinds.map((k) => ({
                id: k.id,
                label:
                  k.id === 'crash' && reports > 0 ? (
                    <span className="inline-flex items-center gap-1.5">
                      {k.label}
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive-subtle px-1.5 text-xs font-medium text-destructive tabular">
                        {String(reports)}
                        <span className="sr-only"> {tr('reports')}</span>
                      </span>
                    </span>
                  ) : (
                    k.label
                  ),
              }))}
            />
          </div>
          <TabPanel prefix="logs" id={kind} value={kind}>
            <CardContent className="flex flex-col gap-4 pt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="text-base font-semibold">{title}</h2>
                <p className="text-sm text-muted-foreground tabular">
                  {data === undefined
                    ? tr('Loading…')
                    : tr(
                        '{0} of {1} lines{2}{3}',
                        String(shown.length),
                        String(data.lines.length),
                        data.truncated === true ? ' ' + tr('· Older entries omitted due to size') : '',
                        where === '' ? '' : ` · ${where}`,
                      )}
                </p>
              </div>
              <OffNote kind={kind} status={status} empty={data?.lines.length === 0} />
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-0 flex-1 basis-56">
                  <SearchIcon
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    aria-label={tr('Filter lines')}
                    placeholder={placeholders[kind]}
                    className="pl-9"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                    }}
                  />
                </div>
                <Select value={lines} onValueChange={setLines}>
                  <SelectTrigger className="w-40" aria-label={tr('Lines')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {['200', '500', '2000', '5000'].map((n) => (
                      <SelectItem key={n} value={n}>
                        {trNodes('Last {0} lines', n)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  aria-pressed={!follow}
                  onClick={() => {
                    setFollow((f) => !f);
                  }}
                >
                  {follow ? <PauseIcon /> : <PlayIcon />}
                  {follow ? 'Pause' : tr('Follow')}
                </Button>
                <Button variant="outline" onClick={download} disabled={data === undefined}>
                  <DownloadIcon /> Download
                </Button>
              </div>
              {error !== undefined && data === undefined ? (
                <LoadError error={error} retry={refresh} />
              ) : (
                <pre
                  ref={box}
                  onScroll={({ currentTarget: el }) => {
                    atBottom.current = el.scrollHeight - el.clientHeight - el.scrollTop <= 1;
                  }}
                  aria-label={tr('{0}, {1} lines', title, String(shown.length))}
                  className="h-[60vh] overflow-auto rounded-lg border bg-background p-3 font-mono text-xs leading-relaxed [overflow-anchor:none]"
                >
                  {shown.map((item, i) => (
                    <div key={i} className={item.cls}>
                      {item.text}
                    </div>
                  ))}
                  {data !== undefined && shown.length === 0 && (
                    <div className="text-muted-foreground">
                      {data.lines.length === 0 ? tr('No entries yet.') : tr('No entries match this filter.')}
                    </div>
                  )}
                </pre>
              )}
            </CardContent>
          </TabPanel>
        </Card>
        <LogSettingsCard kfenceAvailable={typeof status?.kfence_active === 'boolean'} onApplied={onApplied} />
      </div>
    </>
  );
}
