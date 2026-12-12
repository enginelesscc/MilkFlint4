import { tr, trNodes } from '@/lib/i18n';
import { ActivityIcon, HeartPulseIcon, RadioIcon, RefreshCwIcon, RouterIcon, TriangleAlertIcon, WifiIcon } from 'lucide-react';
import { type ReactElement, useMemo, useState } from 'react';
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useLoad } from '@/hooks/use-load';
import { formatDuration } from '@/lib/format';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';
import { type HealthClient, loadWifiHealth } from './api';
import { type LinkGrade, summarizeWifiHealth, type WifiEventKind } from './model';

function gradeBadge(grade: LinkGrade): ReactElement {
  switch (grade) {
    case 'strong':
      return <Badge variant="success">{tr('Strong')}</Badge>;
    case 'good':
      return <Badge variant="outline">{tr('Good')}</Badge>;
    case 'weak':
      return <Badge variant="warning">{tr('Weak')}</Badge>;
    case 'poor':
      return <Badge variant="destructive">{tr('Poor')}</Badge>;
    case 'unknown':
      return <Badge variant="secondary">{tr('Unknown')}</Badge>;
  }
}

function eventBadge(kind: WifiEventKind): ReactElement {
  switch (kind) {
    case 'roaming':
      return <Badge variant="success">Roaming</Badge>;
    case 'steering':
      return <Badge variant="outline">Steering</Badge>;
    case 'disconnect':
      return <Badge variant="warning">{tr('Disconnect')}</Badge>;
    case 'radar':
      return <Badge variant="warning">DFS / Radar</Badge>;
    case 'connect':
      return <Badge variant="secondary">{tr('Connected')}</Badge>;
    case 'other':
      return <Badge variant="secondary">{tr('Wi-Fi')}</Badge>;
  }
}

function clientRates(c: HealthClient): string {
  const parts: string[] = [];
  if (c.txMbps !== undefined) parts.push(`TX ${String(c.txMbps)} Mbps`);
  if (c.rxMbps !== undefined) parts.push(`RX ${String(c.rxMbps)} Mbps`);
  if (c.generation !== undefined && c.generation > 0) parts.push(tr('Wi-Fi {0}', String(c.generation)));
  return parts.length > 0 ? parts.join(' · ') : tr('Rate unknown');
}

type EventFilter = 'all' | 'roaming' | 'steering' | 'disconnect';

export function WifiHealthPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadWifiHealth);
  const [eventFilter, setEventFilter] = useState<EventFilter>('all');

  const summary = useMemo(() => {
    if (data === undefined) return undefined;
    return summarizeWifiHealth({
      radios: data.radios,
      assessments: data.clients.map((c) => c.assessment),
      ifaces: data.backend.ifaces,
      usteerRunning: data.backend.usteer_running,
      wpadFull: data.backend.wpad_full,
      events: data.events,
    });
  }, [data]);

  const filteredEvents = useMemo(() => {
    if (data === undefined) return [];
    if (eventFilter === 'all') return data.events;
    return data.events.filter((e) => e.kind === eventFilter);
  }, [data, eventFilter]);

  return (
    <>
      <PageHeader
        title={tr('Wi-Fi health')}
        description={tr('Check signal quality, roaming, mesh connections and recent disconnects.')}
      />
      <div className="flex flex-col gap-4">
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading && data === undefined ? (
          <FormSkeleton />
        ) : (
          data !== undefined &&
          summary !== undefined && (
            <>
              <Answer columns={4} label={tr('Wi-Fi health summary')}>
                <AnswerCell
                  title={tr('Overall health')}
                  value={
                    summary.status === 'healthy' ? (
                      <Badge variant="success">{tr('Healthy')}</Badge>
                    ) : summary.status === 'attention' ? (
                      <Badge variant="warning">{tr('Needs attention')}</Badge>
                    ) : (
                      <Badge variant="destructive">{tr('Degraded')}</Badge>
                    )
                  }
                  action={
                    <Button variant="ghost" size="sm" className="-ml-2 h-7 px-2" disabled={loading} onClick={reload}>
                      <RefreshCwIcon className={cn('size-3.5', loading && 'animate-spin')} />
                      {tr('Refresh')}
                    </Button>
                  }
                >
                  {summary.headline}
                </AnswerCell>

                <AnswerCell
                  title={tr('Weak clients')}
                  value={<Figure>{String(summary.weakCount)}</Figure>}
                  action={<GoLink href={href('clients')}>{tr('All devices')}</GoLink>}
                >
                  {data.clients.length === 0
                    ? tr('No Wi-Fi clients connected right now.')
                    : summary.weakCount === 0
                      ? tr(
                          'All {0} connected {1} strong or good signal.',
                          String(data.clients.length),
                          data.clients.length === 1 ? tr('client has') : tr('clients have'),
                        )
                      : tr(
                          'Out of {0} connected Wi-Fi {1}.',
                          String(data.clients.length),
                          data.clients.length === 1 ? tr('client') : tr('clients'),
                        )}
                </AnswerCell>

                <AnswerCell
                  title={tr('Roaming & steering')}
                  value={<Figure>{String(summary.roamingCount + summary.steeringCount)}</Figure>}
                  action={<GoLink href={href('wifi-roaming')}>{tr('Wi-Fi roaming')}</GoLink>}
                >
                  {tr(
                    '{0} roams · {1} steering · {2} disconnects',
                    String(summary.roamingCount),
                    String(summary.steeringCount),
                    String(summary.disconnectCount),
                  )}
                </AnswerCell>

                <AnswerCell
                  title={tr('Radios & mesh')}
                  value={
                    <Figure>
                      {trNodes('{0}/{1} up', String(data.radios.filter((r) => r.up).length), String(data.radios.length))}
                    </Figure>
                  }
                  action={<GoLink href={href('mesh')}>{tr('Mesh setup')}</GoLink>}
                >
                  {data.backend.usteer_running ? tr('usteer active') : tr('usteer off')} ·{' '}
                  {data.backend.mesh.running
                    ? tr(
                        '{0} mesh {1}',
                        String(data.backend.mesh.peers.length),
                        data.backend.mesh.peers.length === 1 ? tr('peer') : tr('peers'),
                      )
                    : tr('mesh off')}
                </AnswerCell>
              </Answer>

              {summary.findings.map((f, i) => (
                <Alert
                  key={`${f.title}-${String(i)}`}
                  variant={f.severity === 'destructive' ? 'destructive' : f.severity === 'warning' ? 'warning' : 'info'}
                >
                  <TriangleAlertIcon />
                  <AlertTitle>{f.title}</AlertTitle>
                  <AlertDescription>{f.detail}</AlertDescription>
                </Alert>
              ))}

              <Card className="pb-0">
                <CardHeading
                  title={tr('Client link quality')}
                  description={tr('Devices are sorted by signal strength, weakest first.')}
                  action={<GoLink href={href('wifi')}>{tr('Networks & radios')}</GoLink>}
                />
                {data.clients.length === 0 ? (
                  <CardContent className="border-t py-6">
                    <p className="text-sm text-muted-foreground">{tr('No Wi-Fi clients are connected right now.')}</p>
                  </CardContent>
                ) : (
                  <>
                    <div className="hidden overflow-x-auto border-t lg:block">
                      <Table>
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead className="pl-5">{tr('Device')}</TableHead>
                            <TableHead>{tr('Band / SSID')}</TableHead>
                            <TableHead>Signal / SNR</TableHead>
                            <TableHead>{tr('Quality & guidance')}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.clients.map((c) => (
                            <TableRow key={`${c.ifname}-${c.mac}`}>
                              <TableCell className="pl-5">
                                <div className="flex flex-col">
                                  <span className="font-medium">{c.name ?? c.mac}</span>
                                  <span className="font-mono text-xs text-muted-foreground">
                                    {c.mac}
                                    {c.ip !== undefined ? ` · ${c.ip}` : ''}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell>
                                <div className="flex flex-col text-xs">
                                  <span className="font-medium text-foreground">{c.band}</span>
                                  <span className="text-muted-foreground">{c.ssid}</span>
                                </div>
                              </TableCell>
                              <TableCell className="tabular">
                                <div className="flex flex-col text-xs">
                                  <span className="font-mono text-foreground">
                                    {c.signal !== undefined ? `${String(c.signal)} dBm` : '—'}
                                    {c.assessment.snr !== undefined ? ` · ${String(c.assessment.snr)} dB SNR` : ''}
                                  </span>
                                  <span className="text-muted-foreground">{clientRates(c)}</span>
                                </div>
                              </TableCell>
                              <TableCell className="max-w-md pr-5 whitespace-normal">
                                <div className="flex flex-col gap-1">
                                  <div className="flex items-center gap-2">
                                    {gradeBadge(c.assessment.grade)}
                                    {c.connectedSeconds !== undefined && (
                                      <span className="text-xs text-muted-foreground">
                                        {trNodes('Up {0}', formatDuration(c.connectedSeconds))}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-muted-foreground">{c.assessment.summary}</p>
                                  {(c.assessment.grade === 'weak' || c.assessment.grade === 'poor') && (
                                    <p className="text-xs text-foreground">{c.assessment.advice}</p>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <ul className="divide-y border-t lg:hidden">
                      {data.clients.map((c) => (
                        <li key={`${c.ifname}-${c.mac}`} className="flex flex-col gap-1.5 px-5 py-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-medium">{c.name ?? c.mac}</span>
                            {gradeBadge(c.assessment.grade)}
                          </div>
                          <p className="font-mono text-xs text-muted-foreground">
                            {c.band} · {c.ssid} · {c.signal !== undefined ? `${String(c.signal)} dBm` : '—'} · {clientRates(c)}
                          </p>
                          <p className="text-xs text-muted-foreground">{c.assessment.summary}</p>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </Card>

              <div className="grid gap-4 xl:grid-cols-2">
                <Card>
                  <CardHeading
                    title={tr('Roaming, steering, and mesh status')}
                    description={tr('Active roaming settings, nearby access points reported by usteer and mesh11sd peers.')}
                    action={<GoLink href={href('wifi-roaming')}>{tr('Configure roaming')}</GoLink>}
                  />
                  <CardContent className="flex flex-col divide-y border-t">
                    <Field
                      id="wh-wpad"
                      label={tr('802.11k/r/v daemon (wpad)')}
                      {...explain(
                        tr(
                          'Full wpad-mbedtls provides Fast Transition (802.11r), neighbor reports (802.11k), and BSS transition (802.11v) for seamless roaming.',
                        ),
                        [],
                      )}
                      status={
                        data.backend.wpad_full ? (
                          <Badge variant="success">{tr('Full wpad ready')}</Badge>
                        ) : (
                          <Badge variant="warning">{tr('Missing')}</Badge>
                        )
                      }
                    >
                      <div className="flex flex-wrap gap-1.5">
                        {data.backend.ifaces.length === 0 ? (
                          <span className="text-xs text-muted-foreground">{tr('No AP SSIDs configured.')}</span>
                        ) : (
                          data.backend.ifaces.map((iface) => {
                            const caps = [
                              iface.ieee80211r ? '11r' : null,
                              iface.ieee80211k ? '11k' : null,
                              iface.bss_transition ? '11v' : null,
                            ].filter((x): x is string => x !== null);
                            return (
                              <Badge key={iface.name} variant={iface.disabled ? 'secondary' : 'outline'}>
                                {iface.ssid !== '' ? iface.ssid : iface.name}:{' '}
                                {iface.mlo === true ? 'Multi-Link' : caps.length > 0 ? caps.join('/') : tr('roaming off')}
                                {iface.mobility_domain !== null ? ` (${iface.mobility_domain.toUpperCase()})` : ''}
                              </Badge>
                            );
                          })
                        )}
                      </div>
                    </Field>

                    <Field
                      id="wh-usteer"
                      label={tr('Client steering (usteer)')}
                      {...explain(
                        tr(
                          'usteer exchanges 802.11k/v neighbor data with peer APs and suggests better APs when a client signal drops.',
                        ),
                        ['usteer.@usteer.disabled'],
                      )}
                      status={
                        data.backend.usteer_running ? (
                          <Badge variant="success">{tr('Running')}</Badge>
                        ) : (
                          <Badge variant="secondary">{tr('Off')}</Badge>
                        )
                      }
                    >
                      <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                        {data.backend.neighbors.length === 0 ? (
                          <span>{tr('No usteer neighbor APs seen right now (normal on a single router).')}</span>
                        ) : (
                          data.backend.neighbors.map((n) => (
                            <span key={n.bssid} className="font-mono text-foreground">
                              {n.ssid ?? '—'} · {n.bssid}
                              {n.signal !== null && n.signal !== undefined ? ` (${String(n.signal)} dBm)` : ''}
                            </span>
                          ))
                        )}
                      </div>
                    </Field>

                    <Field
                      id="wh-mesh"
                      label={tr('802.11s mesh (mesh11sd)')}
                      {...explain(
                        tr('mesh11sd manages the 802.11s wireless backhaul between your Main router and access-point peers.'),
                        ['mesh11sd.setup.auto_config'],
                      )}
                      status={
                        data.backend.mesh.running ? (
                          <Badge variant="success">{tr('Running')}</Badge>
                        ) : (
                          <Badge variant="secondary">{tr('Off')}</Badge>
                        )
                      }
                    >
                      <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                        {data.backend.mesh.peers.length === 0 ? (
                          <span>{tr('No active 802.11s mesh peers detected.')}</span>
                        ) : (
                          data.backend.mesh.peers.map((p) => (
                            <span key={p.id} className="font-mono text-foreground">
                              {p.hostname ?? p.mac ?? p.id}
                              {p.signal !== null && p.signal !== undefined ? ` · ${String(p.signal)} dBm` : ''}
                            </span>
                          ))
                        )}
                      </div>
                    </Field>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeading
                    title={tr('Radios on air')}
                    description={tr('Channel, width, transmit power and noise level for each radio.')}
                    action={<GoLink href={href('wifi-scan')}>{tr('Nearby networks')}</GoLink>}
                  />
                  <CardContent className="flex flex-col gap-2">
                    {data.radios.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{tr('No wireless radios reported.')}</p>
                    ) : (
                      data.radios.map((r) => (
                        <div
                          key={r.radio}
                          className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <RadioIcon className={cn('size-4 shrink-0', r.up ? 'text-primary' : 'text-muted-foreground')} />
                            <div className="min-w-0">
                              <p className="text-sm font-medium">{r.band}</p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {r.channel !== undefined ? tr('Ch {0}', String(r.channel)) : tr('Auto')}
                                {r.htmode !== undefined ? ` · ${r.htmode}` : ''}
                                {r.txpower !== undefined ? ` · ${String(r.txpower)} dBm` : ''}
                                {r.noise !== undefined && r.noise < 0 ? ' ' + tr('· noise {0} dBm', String(r.noise)) : ''}
                              </p>
                            </div>
                          </div>
                          {r.retryFailed ? (
                            <Badge variant="destructive">{tr('Failed')}</Badge>
                          ) : r.up ? (
                            <Badge variant="success">{tr('Up')}</Badge>
                          ) : (
                            <Badge variant="secondary">{r.disabled ? tr('Off') : tr('Down')}</Badge>
                          )}
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeading
                  title={tr('Recent roaming, steering, and disconnect activity')}
                  description={tr('Recent Wi-Fi, roaming, mesh and radar events.')}
                  action={<GoLink href={`${href('logs')}/wifi`}>{tr('Full Wi-Fi log')}</GoLink>}
                />
                <CardContent className="flex flex-col gap-3 border-t pt-4">
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr('Filter Wi-Fi events')}>
                    {(
                      [
                        ['all', tr('All ({0})', String(data.events.length))],
                        ['roaming', `Roaming (${String(summary.roamingCount)})`],
                        ['steering', `Steering (${String(summary.steeringCount)})`],
                        ['disconnect', tr('Disconnects ({0})', String(summary.disconnectCount))],
                      ] as const
                    ).map(([id, label]) => (
                      <Button
                        key={id}
                        type="button"
                        size="sm"
                        variant={eventFilter === id ? 'default' : 'outline'}
                        onClick={() => {
                          setEventFilter(id);
                        }}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>

                  {filteredEvents.length === 0 ? (
                    <div className="grid min-h-32 place-items-center rounded-lg border border-dashed text-center text-sm text-muted-foreground">
                      <div className="px-4">
                        <WifiIcon className="mx-auto mb-1.5 size-5 text-primary/70" />
                        {tr('No matching roaming, steering, or disconnect events recorded yet.')}
                      </div>
                    </div>
                  ) : (
                    <ul className="divide-y rounded-lg border">
                      {filteredEvents.map((ev, i) => (
                        <li key={`${ev.raw}-${String(i)}`} className="flex flex-col gap-1 px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="flex items-center gap-2 text-sm font-medium">
                              {ev.kind === 'roaming' ? (
                                <HeartPulseIcon className="size-4 text-primary" />
                              ) : ev.kind === 'steering' ? (
                                <RouterIcon className="size-4 text-primary" />
                              ) : (
                                <ActivityIcon className="size-4 text-muted-foreground" />
                              )}
                              {ev.title}
                            </span>
                            {eventBadge(ev.kind)}
                          </div>
                          <p className="text-xs text-muted-foreground">{ev.explanation}</p>
                          <p className="font-mono text-xs break-all text-muted-foreground/80">{ev.raw}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </>
          )
        )}
      </div>
    </>
  );
}
