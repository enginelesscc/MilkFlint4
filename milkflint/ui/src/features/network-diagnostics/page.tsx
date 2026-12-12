import {
  ActivityIcon,
  ArrowRightLeftIcon,
  LoaderCircleIcon,
  PlayIcon,
  RefreshCwIcon,
  RouteIcon,
  SearchIcon,
  ServerIcon,
  TriangleAlertIcon,
  WaypointsIcon,
} from 'lucide-react';
import { type ReactElement, type SubmitEvent, useMemo, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Answer, AnswerCell, Figure, GoLink } from '@/components/page-kit';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { useLoad } from '@/hooks/use-load';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';
import { type DiagnosticRunResult, type DiagnosticsOverview, loadDiagnosticsOverview, runDiagnostic } from './api';
import {
  type AddressFamily,
  type DiagnosticTool,
  neighborStateTone,
  parsePingOutput,
  parseRouteGetOutput,
  parseTracerouteOutput,
  validateTarget,
} from './model';

const TOOLS: readonly { id: DiagnosticTool; title: string; icon: typeof ActivityIcon; help: string }[] = [
  { id: 'ping', title: 'Ping', icon: ActivityIcon, help: 'Send 4 echo probes to measure round-trip latency and packet loss.' },
  { id: 'trace', title: 'Traceroute', icon: RouteIcon, help: 'Trace up to 15 hops along the path packets take to the host.' },
  {
    id: 'dns',
    title: 'DNS lookup',
    icon: SearchIcon,
    help: 'Query the router’s resolver for A, AAAA, CNAME, MX, TXT, and NS records.',
  },
  {
    id: 'route',
    title: 'Route lookup',
    icon: ArrowRightLeftIcon,
    help: 'Show which gateway and interface the kernel picks to reach this host.',
  },
];

type DiagTab = 'tools' | 'neighbors' | 'routes';

const TABS: readonly { id: DiagTab; label: string }[] = [
  { id: 'tools', label: 'Tools' },
  { id: 'neighbors', label: 'Neighbour table' },
  { id: 'routes', label: 'Routing table' },
];

function msLabel(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  return ms < 1 ? `${ms.toFixed(2)} ms` : `${ms.toFixed(1)} ms`;
}

function HealthStrip({
  overview,
  refreshing,
  onRefresh,
}: {
  overview: DiagnosticsOverview | undefined;
  refreshing: boolean;
  onRefresh: () => void;
}): ReactElement {
  const wan = overview?.wan;
  const gw = overview?.checks.gateway;
  const inet = overview?.checks.internet;
  const dns = overview?.checks.dns;
  const isAp = overview?.mode === 'ap';

  return (
    <Answer columns={4} label="WAN and DNS health">
      <AnswerCell
        title={isAp ? 'Uplink (AP mode)' : 'WAN link'}
        value={
          overview === undefined ? (
            <span className="text-sm text-muted-foreground">Checking…</span>
          ) : wan?.up === true ? (
            <Badge variant="success">Up</Badge>
          ) : (
            <Badge variant="destructive">Down</Badge>
          )
        }
        action={<GoLink href={href(isAp ? 'mode' : 'internet')}>{isAp ? 'Operating mode' : 'Internet settings'}</GoLink>}
      >
        {overview === undefined ? (
          'Checking interface state…'
        ) : (
          <span className="flex flex-col gap-0.5">
            <span>
              {wan?.iface ?? 'wan'}
              {wan?.device !== null && wan?.device !== undefined ? ` (${wan.device})` : ''}
            </span>
            {wan?.ipv4 !== null && wan?.ipv4 !== undefined && (
              <span className="font-mono text-xs text-foreground">{wan.ipv4}</span>
            )}
            {wan?.ipv6 !== null && wan?.ipv6 !== undefined && (
              <span className="font-mono text-xs text-foreground">{wan.ipv6}</span>
            )}
          </span>
        )}
      </AnswerCell>

      <AnswerCell
        title="Gateway"
        value={
          overview === undefined ? (
            <span className="text-sm text-muted-foreground">Checking…</span>
          ) : gw === null || gw === undefined ? (
            <Badge variant="secondary">None</Badge>
          ) : gw.ok ? (
            <Badge variant="success">{msLabel(gw.rtt_ms)}</Badge>
          ) : (
            <Badge variant="warning">No ping reply</Badge>
          )
        }
      >
        {gw === null || gw === undefined ? (
          'No default IPv4 gateway found.'
        ) : (
          <span>
            Gateway <span className="font-mono text-xs text-foreground">{gw.target}</span>
            {!gw.ok && ' (some ISP gateways block ICMP)'}
          </span>
        )}
      </AnswerCell>

      <AnswerCell
        title="Internet (1.1.1.1)"
        value={
          overview === undefined ? (
            <span className="text-sm text-muted-foreground">Checking…</span>
          ) : inet?.ok === true ? (
            <Badge variant="success">{msLabel(inet.rtt_ms)}</Badge>
          ) : (
            <Badge variant="destructive">Unreachable</Badge>
          )
        }
        action={
          <Button variant="ghost" size="sm" className="-ml-2 h-7 px-2" disabled={refreshing} onClick={onRefresh}>
            <RefreshCwIcon className={cn('size-3.5', refreshing && 'animate-spin')} />
            Refresh health
          </Button>
        }
      >
        {overview === undefined ? 'Sending probe…' : inet?.ok === true ? 'ICMP echo reply received.' : 'No reply from 1.1.1.1.'}
      </AnswerCell>

      <AnswerCell
        title="DNS resolution"
        value={
          overview === undefined ? (
            <span className="text-sm text-muted-foreground">Checking…</span>
          ) : dns?.ok === true ? (
            <Badge variant="success">{msLabel(dns.rtt_ms)}</Badge>
          ) : (
            <Badge variant="destructive">Failed</Badge>
          )
        }
        action={<GoLink href={href('dns')}>DNS settings</GoLink>}
      >
        {overview === undefined ? (
          'Resolving test domain…'
        ) : dns?.ok === true ? (
          <span className="flex flex-col gap-0.5">
            <span>Resolved {dns.host}</span>
            {overview.dns_servers.length > 0 && (
              <span className="font-mono text-xs break-all text-foreground">{overview.dns_servers.slice(0, 3).join(', ')}</span>
            )}
          </span>
        ) : (
          'Router resolver failed to look up openwrt.org.'
        )}
      </AnswerCell>
    </Answer>
  );
}

function PingResultView({ output }: { output: string }): ReactElement | null {
  const summary = parsePingOutput(output);
  if (summary === undefined) return null;
  const lossVariant = summary.lossPercent === 0 ? 'success' : summary.lossPercent < 100 ? 'warning' : 'destructive';
  return (
    <div className="grid gap-2 sm:grid-cols-4">
      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="text-xs text-muted-foreground">Packets</p>
        <p className="mt-1 text-base font-semibold tabular">
          {summary.received}/{summary.sent} received
        </p>
      </div>
      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="text-xs text-muted-foreground">Packet loss</p>
        <div className="mt-1">
          <Badge variant={lossVariant}>{summary.lossPercent}% loss</Badge>
        </div>
      </div>
      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="text-xs text-muted-foreground">Average latency</p>
        <p className="mt-1 text-base font-semibold tabular">{msLabel(summary.avgMs)}</p>
      </div>
      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="text-xs text-muted-foreground">Min / Max</p>
        <p className="mt-1 text-sm font-medium tabular">
          {summary.minMs !== undefined && summary.maxMs !== undefined
            ? `${msLabel(summary.minMs)} / ${msLabel(summary.maxMs)}`
            : '—'}
        </p>
      </div>
    </div>
  );
}

function TraceResultView({ output }: { output: string }): ReactElement | null {
  const hops = parseTracerouteOutput(output);
  if (hops.length === 0) return null;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-16 pl-4">Hop</TableHead>
            <TableHead>Host / IP</TableHead>
            <TableHead className="pr-4 text-right">Latency</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {hops.map((h) => (
            <TableRow key={h.hop}>
              <TableCell className="pl-4 font-mono text-xs text-muted-foreground tabular">{h.hop}</TableCell>
              <TableCell className="text-sm">
                {h.timedOut ? (
                  <span className="text-muted-foreground">No reply (*)</span>
                ) : (
                  <span className="flex flex-wrap items-baseline gap-2">
                    {h.host !== undefined && <span className="font-medium">{h.host}</span>}
                    {h.ip !== undefined && <span className="font-mono text-xs text-muted-foreground">{h.ip}</span>}
                    {h.host === undefined && h.ip === undefined && <span className="font-mono text-xs">{h.raw}</span>}
                  </span>
                )}
              </TableCell>
              <TableCell className="pr-4 text-right font-mono text-xs tabular">{h.timedOut ? '—' : msLabel(h.rttMs)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function DnsResultView({ result }: { result: DiagnosticRunResult }): ReactElement | null {
  const recs = result.records;
  if (recs === null || recs === undefined) return null;
  const entries = Object.entries(recs).filter(([, values]) => values !== undefined && values.length > 0);
  if (entries.length === 0) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {entries.map(([rtype, values]) => (
        <div key={rtype} className="rounded-lg border bg-muted/30 p-3">
          <p className="text-xs font-medium text-muted-foreground">{rtype} records</p>
          <ul className="mt-1 flex flex-col gap-0.5 font-mono text-xs break-all">
            {(values ?? []).map((v) => (
              <li key={v}>{v}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function RouteResultView({ output }: { output: string }): ReactElement | null {
  const routes = parseRouteGetOutput(output);
  if (routes.length === 0) return null;
  return (
    <div className="grid gap-2">
      {routes.map((r, i) => (
        <div key={`${r.destination}-${String(i)}`} className="grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Destination</p>
            <p className="mt-0.5 font-mono text-xs break-all text-foreground">{r.destination}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Next hop</p>
            <p className="mt-0.5 font-mono text-xs break-all text-foreground">{r.via ?? 'Direct on link'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Interface</p>
            <p className="mt-0.5 font-mono text-xs text-foreground">{r.dev ?? '—'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Source IP</p>
            <p className="mt-0.5 font-mono text-xs break-all text-foreground">{r.src ?? '—'}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function NeighborsTab({
  overview,
  loading,
  error,
  onRefresh,
}: {
  overview: DiagnosticsOverview | undefined;
  loading: boolean;
  error: unknown;
  onRefresh: () => void;
}): ReactElement {
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState<'all' | 'ipv4' | 'ipv6'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (overview?.neighbors ?? []).filter((n) => {
      if (family !== 'all' && n.family !== family) return false;
      if (q === '') return true;
      return (
        n.ip.toLowerCase().includes(q) ||
        (n.mac ?? '').toLowerCase().includes(q) ||
        (n.hostname ?? '').toLowerCase().includes(q) ||
        n.dev.toLowerCase().includes(q) ||
        n.state.toLowerCase().includes(q)
      );
    });
  }, [overview?.neighbors, query, family]);

  if (error !== undefined && overview === undefined) return <LoadError error={error} retry={onRefresh} />;
  if (loading && overview === undefined) return <FormSkeleton />;

  return (
    <Card className="pb-0">
      <CardHeading
        title="Neighbour table"
        description="IPv4 and IPv6 neighbours in the router’s ARP and NDP tables."
        action={
          <Button variant="outline" size="sm" disabled={loading} onClick={onRefresh}>
            <RefreshCwIcon className={cn(loading && 'animate-spin')} /> Refresh
          </Button>
        }
      />
      <CardContent className="flex flex-col gap-4 border-t pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            placeholder="Filter by name, IP, MAC, interface, or state…"
            className="max-w-sm"
            aria-label="Filter neighbours"
          />
          <Select
            value={family}
            onValueChange={(v) => {
              setFamily(v as 'all' | 'ipv4' | 'ipv6');
            }}
          >
            <SelectTrigger className="w-32" aria-label="Address family">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All ({(overview?.neighbors ?? []).length})</SelectItem>
              <SelectItem value="ipv4">IPv4</SelectItem>
              <SelectItem value="ipv6">IPv6</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {filtered.length === 0 ? (
          <p className="pb-5 text-sm text-muted-foreground">No matching neighbours in the kernel table.</p>
        ) : (
          <>
            <div className="-mx-6 hidden overflow-x-auto border-t lg:block">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-6">Device / IP</TableHead>
                    <TableHead>MAC address</TableHead>
                    <TableHead>Interface</TableHead>
                    <TableHead className="pr-6">State</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((n) => (
                    <TableRow key={`${n.dev}-${n.ip}`}>
                      <TableCell className="pl-6">
                        <div className="flex flex-col">
                          {n.hostname !== undefined && <span className="text-sm font-medium">{n.hostname}</span>}
                          <span className="font-mono text-xs text-muted-foreground">{n.ip}</span>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{n.mac ?? '—'}</TableCell>
                      <TableCell className="font-mono text-xs">{n.dev !== '' ? n.dev : '—'}</TableCell>
                      <TableCell className="pr-6">
                        <Badge variant={neighborStateTone(n.state)}>{n.state}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="-mx-6 divide-y border-t lg:hidden">
              {filtered.map((n) => (
                <li key={`${n.dev}-${n.ip}`} className="flex items-start justify-between gap-3 px-6 py-3">
                  <div className="min-w-0">
                    {n.hostname !== undefined && <p className="truncate text-sm font-medium">{n.hostname}</p>}
                    <p className="font-mono text-xs break-all text-foreground">{n.ip}</p>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                      {n.mac ?? '—'} · {n.dev !== '' ? n.dev : '—'}
                    </p>
                  </div>
                  <Badge variant={neighborStateTone(n.state)}>{n.state}</Badge>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function RoutesTab({
  overview,
  loading,
  error,
  onRefresh,
}: {
  overview: DiagnosticsOverview | undefined;
  loading: boolean;
  error: unknown;
  onRefresh: () => void;
}): ReactElement {
  if (error !== undefined && overview === undefined) return <LoadError error={error} retry={onRefresh} />;
  if (loading && overview === undefined) return <FormSkeleton />;

  const v4 = overview?.routes.ipv4 ?? [];
  const v6 = overview?.routes.ipv6 ?? [];

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeading
          title="IPv4 routes"
          description="Kernel main routing table (ip -4 route show)."
          action={
            <Button variant="outline" size="sm" disabled={loading} onClick={onRefresh}>
              <RefreshCwIcon className={cn(loading && 'animate-spin')} /> Refresh
            </Button>
          }
        />
        <CardContent>
          {v4.length === 0 ? (
            <p className="text-sm text-muted-foreground">No IPv4 routes reported.</p>
          ) : (
            <pre className="max-h-96 overflow-auto rounded-lg border bg-background/70 p-3 font-mono text-xs leading-5">
              {v4.join('\n')}
            </pre>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeading title="IPv6 routes" description="Kernel IPv6 routing table (ip -6 route show)." />
        <CardContent>
          {v6.length === 0 ? (
            <p className="text-sm text-muted-foreground">No IPv6 routes reported.</p>
          ) : (
            <pre className="max-h-96 overflow-auto rounded-lg border bg-background/70 p-3 font-mono text-xs leading-5">
              {v6.join('\n')}
            </pre>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function NetworkDiagnosticsPage(): ReactElement {
  const overview = useLoad(loadDiagnosticsOverview);
  const [tab, setTab] = useState<DiagTab>('tools');
  const [target, setTarget] = useState('1.1.1.1');
  const [tool, setTool] = useState<DiagnosticTool>('ping');
  const [family, setFamily] = useState<AddressFamily>('auto');
  const [result, setResult] = useState<DiagnosticRunResult | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const targetError = validateTarget(target, family);

  const quickTargets = useMemo(() => {
    const list: { label: string; value: string }[] = [
      { label: '1.1.1.1', value: '1.1.1.1' },
      { label: '9.9.9.9', value: '9.9.9.9' },
      { label: 'openwrt.org', value: 'openwrt.org' },
    ];
    const gw = overview.data?.wan.gateway4;
    if (gw !== null && gw !== undefined && gw !== '') {
      list.unshift({ label: `Gateway (${gw})`, value: gw });
    }
    return list;
  }, [overview.data?.wan.gateway4]);

  async function run(overrideTarget?: string): Promise<void> {
    const useTarget = (overrideTarget ?? target).trim();
    const validation = validateTarget(useTarget, family);
    if (validation !== undefined) {
      setError(validation);
      return;
    }
    setBusy(true);
    setResult(undefined);
    setError('');
    try {
      const reply = await runDiagnostic(tool, useTarget, family);
      if (reply.error !== undefined && reply.error !== '') {
        setError(reply.error);
      } else {
        setResult(reply);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The diagnostic test could not run.');
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: SubmitEvent<HTMLFormElement>): void {
    e.preventDefault();
    void run();
  }

  const activeTool = TOOLS.find((t) => t.id === tool);
  const output = result?.output ?? '';

  return (
    <>
      <PageHeader
        title="Network diagnostics"
        description="Test connectivity and DNS, trace routes and view neighbouring devices."
      />
      <div className="flex flex-col gap-4">
        <HealthStrip
          overview={overview.data}
          refreshing={overview.loading}
          onRefresh={() => {
            overview.reload();
          }}
        />

        <Tabs label="Diagnostics" prefix="diag" items={TABS} value={tab} onChange={setTab} className="mt-1" />

        <TabPanel prefix="diag" id="tools" value={tab}>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
            <Card>
              <CardHeading
                title="Run a test"
                description="Tests stop automatically after a timeout. Long results are shortened."
              />
              <CardContent>
                <form className="flex flex-col gap-4" onSubmit={onSubmit}>
                  <div className="grid grid-cols-2 gap-2">
                    {TOOLS.map((option) => {
                      const Icon = option.icon;
                      return (
                        <Button
                          key={option.id}
                          type="button"
                          variant={tool === option.id ? 'default' : 'outline'}
                          className="h-auto flex-col gap-1.5 py-3"
                          onClick={() => {
                            setTool(option.id);
                            setError('');
                          }}
                        >
                          <Icon className="size-4" />
                          <span>{option.title}</span>
                        </Button>
                      );
                    })}
                  </div>

                  <Field
                    id="diagnostics-target"
                    label="Host or IP address"
                    {...explain(
                      `${activeTool?.help ?? ''} Input is validated before running and limited to 253 characters with safe host/IP syntax.`,
                      [],
                    )}
                    error={target.trim() !== '' ? targetError : undefined}
                  >
                    <Input
                      id="diagnostics-target"
                      value={target}
                      onChange={(e) => {
                        setTarget(e.target.value);
                      }}
                      placeholder="example.com or 1.1.1.1"
                      maxLength={253}
                      spellCheck={false}
                      autoComplete="off"
                    />
                  </Field>

                  <div className="flex flex-wrap gap-1.5">
                    {quickTargets.map((q) => (
                      <button
                        key={q.value}
                        type="button"
                        onClick={() => {
                          setTarget(q.value);
                          setError('');
                        }}
                        className={cn(
                          'rounded-md border px-2 py-1 font-mono text-xs transition-colors',
                          target.trim() === q.value
                            ? 'border-primary bg-primary/10 text-foreground'
                            : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                        )}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>

                  <Field
                    id="diagnostics-family"
                    label="IP version"
                    {...explain(
                      'Auto picks IPv6 for IPv6 addresses and IPv4 otherwise. Force IPv4 or IPv6 to test dual-stack hosts separately.',
                      [],
                    )}
                  >
                    <Select
                      value={family}
                      onValueChange={(v) => {
                        setFamily(v as AddressFamily);
                      }}
                    >
                      <SelectTrigger id="diagnostics-family">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">Auto</SelectItem>
                        <SelectItem value="ipv4">IPv4 only</SelectItem>
                        <SelectItem value="ipv6">IPv6 only</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Button type="submit" disabled={busy || targetError !== undefined}>
                    {busy ? <LoaderCircleIcon className="animate-spin" /> : <PlayIcon />}
                    {busy ? 'Running…' : `Run ${activeTool?.title.toLowerCase() ?? 'test'}`}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="min-h-80 overflow-hidden">
              <CardHeading
                title="Results"
                description={
                  result !== undefined
                    ? `${result.tool ?? tool} → ${result.target ?? target}${result.duration_ms !== undefined ? ` · ${(result.duration_ms / 1000).toFixed(2)} s` : ''}`
                    : 'Summary metrics and router output appear here.'
                }
                action={
                  result?.timed_out === true ? (
                    <Badge variant="warning">Timed out</Badge>
                  ) : result?.truncated === true ? (
                    <Badge variant="warning">Output capped</Badge>
                  ) : result !== undefined ? (
                    <Badge variant="outline">Complete</Badge>
                  ) : undefined
                }
              />
              <CardContent className="flex flex-col gap-4">
                {error !== '' && (
                  <Alert variant="destructive" role="alert">
                    <TriangleAlertIcon />
                    <AlertTitle>Diagnostic error</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                {result?.timed_out === true && (
                  <Alert variant="warning">
                    <TriangleAlertIcon />
                    <AlertTitle>Test stopped at timeout</AlertTitle>
                    <AlertDescription>
                      The router stopped this command at its execution limit so it could not hang. Partial output is shown below.
                    </AlertDescription>
                  </Alert>
                )}

                {result !== undefined && (
                  <>
                    {(result.tool ?? tool) === 'ping' && <PingResultView output={output} />}
                    {(result.tool ?? tool) === 'trace' && <TraceResultView output={output} />}
                    {(result.tool ?? tool) === 'dns' && <DnsResultView result={result} />}
                    {(result.tool ?? tool) === 'route' && <RouteResultView output={output} />}
                  </>
                )}

                {output !== '' ? (
                  <pre className="max-h-96 min-h-40 overflow-auto rounded-lg border bg-background/70 p-4 font-mono text-xs leading-5 text-foreground">
                    {output}
                  </pre>
                ) : error === '' ? (
                  <div className="grid min-h-56 place-items-center rounded-lg border border-dashed text-center text-sm text-muted-foreground">
                    <div className="px-4">
                      {busy ? (
                        <>
                          <LoaderCircleIcon className="mx-auto mb-2 size-6 animate-spin text-primary" />
                          Running {activeTool?.title.toLowerCase()} on <span className="font-mono">{target.trim()}</span>…
                        </>
                      ) : (
                        <>
                          <WaypointsIcon className="mx-auto mb-2 size-6 text-primary/70" />
                          Choose a tool, enter a host or IP, and run it.
                        </>
                      )}
                    </div>
                  </div>
                ) : null}

                {overview.data !== undefined && overview.data.dns_servers.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
                    <ServerIcon className="size-3.5 text-primary" />
                    <span>Active resolvers:</span>
                    <Figure className="text-xs font-normal">
                      <span className="font-mono">{overview.data.dns_servers.join(', ')}</span>
                    </Figure>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabPanel>

        <TabPanel prefix="diag" id="neighbors" value={tab}>
          <NeighborsTab
            overview={overview.data}
            loading={overview.loading}
            error={overview.error}
            onRefresh={() => {
              overview.reload();
            }}
          />
        </TabPanel>

        <TabPanel prefix="diag" id="routes" value={tab}>
          <RoutesTab
            overview={overview.data}
            loading={overview.loading}
            error={overview.error}
            onRefresh={() => {
              overview.reload();
            }}
          />
        </TabPanel>
      </div>
    </>
  );
}
