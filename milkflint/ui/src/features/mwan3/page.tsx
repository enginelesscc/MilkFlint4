// Multi-WAN (mwan3): native failover, load balancing, health monitoring, and traffic policies.
import { tr, trNodes } from '@/lib/i18n';
import { PencilIcon, PlusIcon, RefreshCwIcon, Trash2Icon } from 'lucide-react';
import { type ReactElement, useCallback, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { PageHeader } from '@/components/layout/page-header';
import { Answer, AnswerCell, Figure, GoLink } from '@/components/page-kit';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { formatDuration } from '@/lib/format';
import { href, tabFrom, tabHref, useSubPath } from '@/lib/router';
import { errorMessage } from '@/lib/utils';
import { controlMwan3, loadMwan3Data, type Mwan3ControlAction, type Mwan3InterfaceLive } from './api';
import { Mwan3InterfaceDialog, Mwan3MemberDialog, Mwan3PolicyDialog, Mwan3RuleDialog } from './dialogs';
import {
  deleteMwan3SectionChanges,
  interfaceDraftFrom,
  memberDraftFrom,
  MWAN3_TABS,
  type Mwan3InterfaceDraft,
  type Mwan3MemberDraft,
  type Mwan3PolicyDraft,
  type Mwan3RuleDraft,
  type Mwan3Tab,
  mwan3InterfaceToChanges,
  mwan3MemberToChanges,
  mwan3PolicyToChanges,
  mwan3RuleToChanges,
  parseMwan3Config,
  policyDraftFrom,
  ruleDraftFrom,
} from './model';

function statusBadge(live: Mwan3InterfaceLive | undefined): ReactElement {
  if (live === undefined) return <Badge variant="outline">{tr('Not running')}</Badge>;
  if (!live.enabled) return <Badge variant="outline">{tr('Disabled')}</Badge>;
  if (live.status === 'online') return <Badge variant="success">Online</Badge>;
  if (live.status === 'offline') return <Badge variant="destructive">Offline</Badge>;
  return <Badge variant="warning">{live.status}</Badge>;
}

export function Mwan3Page(): ReactElement {
  const sub = useSubPath();
  const tab: Mwan3Tab = tabFrom(sub, MWAN3_TABS, 'overview');
  const { data, error, loading, reload } = useLoad(loadMwan3Data);

  const [ifDraft, setIfDraft] = useState<Mwan3InterfaceDraft>();
  const [memDraft, setMemDraft] = useState<Mwan3MemberDraft>();
  const [polDraft, setPolDraft] = useState<Mwan3PolicyDraft>();
  const [ruleDraft, setRuleDraft] = useState<Mwan3RuleDraft>();
  const [deleteTarget, setDeleteTarget] = useState<{ kind: string; name: string }>();
  const [ctrlBusy, setCtrlBusy] = useState<Mwan3ControlAction>();
  const [ctrlErr, setCtrlErr] = useState<string>();

  const onApplied = useCallback(() => {
    setIfDraft(undefined);
    setMemDraft(undefined);
    setPolDraft(undefined);
    setRuleDraft(undefined);
    setDeleteTarget(undefined);
    reload();
  }, [reload]);

  const { state, apply } = useApply(onApplied);
  const applying = state.phase === 'applying';

  const parsed = data === undefined ? { interfaces: [], members: [], policies: [], rules: [] } : parseMwan3Config(data.sections);
  const liveMap = data?.status?.interfaces ?? {};
  const onlineCount = Object.values(liveMap).filter((i) => i.enabled && i.status === 'online').length;
  const enabledIfCount = parsed.interfaces.filter((i) => i.enabled).length;

  const existingIfNames = new Set(parsed.interfaces.map((i) => i.name));
  const existingMemNames = new Set(parsed.members.map((m) => m.name));
  const existingPolNames = new Set(parsed.policies.map((p) => p.name));
  const existingRuleNames = new Set(parsed.rules.map((r) => r.name));

  const runControl = async (action: Mwan3ControlAction): Promise<void> => {
    setCtrlBusy(action);
    setCtrlErr(undefined);
    try {
      await controlMwan3(action);
      reload();
    } catch (err) {
      setCtrlErr(errorMessage(err));
    } finally {
      setCtrlBusy(undefined);
    }
  };

  return (
    <>
      <PageHeader
        title="Multi-WAN"
        description={tr('Monitor multiple internet connections and configure failover, load balancing and traffic rules.')}
        actions={
          data?.service.installed === true ? (
            <div className="flex flex-wrap items-center gap-2">
              {data.service.enabled || data.service.running ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={ctrlBusy !== undefined}
                    onClick={() => {
                      void runControl('restart');
                    }}
                  >
                    <RefreshCwIcon />
                    {ctrlBusy === 'restart' ? tr('Restarting…') : tr('Restart')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={ctrlBusy !== undefined}
                    onClick={() => {
                      void runControl('disable');
                    }}
                  >
                    {ctrlBusy === 'disable' ? tr('Disabling…') : tr('Disable Multi-WAN')}
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  disabled={ctrlBusy !== undefined}
                  onClick={() => {
                    void runControl('enable');
                  }}
                >
                  {ctrlBusy === 'enable' ? tr('Enabling…') : tr('Enable Multi-WAN')}
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {ctrlErr !== undefined && (
          <LoadError
            error={ctrlErr}
            retry={() => {
              setCtrlErr(undefined);
              reload();
            }}
          />
        )}

        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            <Answer columns={4} label={tr('Multi-WAN overview')}>
              <AnswerCell
                title={tr('Service')}
                value={
                  <Figure>
                    {!data.service.installed
                      ? tr('Not installed')
                      : data.service.running
                        ? tr('Active')
                        : data.service.enabled
                          ? tr('Stopped')
                          : tr('Disabled')}
                  </Figure>
                }
              >
                {tr('mwan3 policy routing daemon.')}
              </AnswerCell>
              <AnswerCell
                title={tr('Online WANs')}
                value={
                  <Figure>
                    {onlineCount} / {enabledIfCount}
                  </Figure>
                }
                action={<GoLink href={href('network-devices')}>{tr('Interfaces & devices')}</GoLink>}
              >
                {tr('Tracked interfaces currently passing probes.')}
              </AnswerCell>
              <AnswerCell title={tr('Policies')} value={<Figure>{parsed.policies.length}</Figure>}>
                {tr('Failover and load-balancing member groups.')}
              </AnswerCell>
              <AnswerCell title={tr('Traffic rules')} value={<Figure>{parsed.rules.length}</Figure>}>
                {tr('Ordered rules assigning traffic to policies.')}
              </AnswerCell>
            </Answer>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card/60 px-4 py-3 text-xs text-muted-foreground">
              <span>
                {tr(
                  'Each tracked WAN interface needs a unique gateway metric in network settings (e.g. wan = 10, wanb = 20) so mwan3 can maintain separate routing tables.',
                )}
              </span>
              <GoLink href={href('network-devices')}>{tr('Set gateway metrics')}</GoLink>
            </div>

            <Tabs
              label={tr('Multi-WAN sections')}
              prefix="mwan3"
              items={MWAN3_TABS}
              value={tab}
              onChange={(next) => {
                window.location.hash = tabHref('mwan3', next, 'overview');
              }}
            />

            <TabPanel prefix="mwan3" id="overview" value={tab} className="space-y-4">
              <Card className="pb-0">
                <CardHeading
                  title={tr('WAN link health')}
                  description={tr('Connection status and ping results from mwan3track.')}
                  action={
                    <Button type="button" size="sm" variant="outline" onClick={reload}>
                      <RefreshCwIcon />
                      {tr('Refresh')}
                    </Button>
                  }
                />
                <CardContent className="border-t p-0">
                  {parsed.interfaces.length === 0 ? (
                    <p className="px-6 py-4 text-sm text-muted-foreground">{tr('No tracked WAN interfaces configured yet.')}</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{tr('Interface')}</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>{tr('Tracking')}</TableHead>
                          <TableHead>{tr('Score')}</TableHead>
                          <TableHead>{tr('Uptime')}</TableHead>
                          <TableHead>{tr('Target probes')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {parsed.interfaces.map((iface) => {
                          const live = liveMap[iface.name];
                          return (
                            <TableRow key={iface.name}>
                              <TableCell className="font-mono font-medium">
                                {iface.name} <span className="text-xs font-normal text-muted-foreground">({iface.family})</span>
                              </TableCell>
                              <TableCell>{statusBadge(live)}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{live?.tracking ?? '—'}</TableCell>
                              <TableCell className="text-xs tabular">
                                {live?.score !== undefined ? String(live.score) : '—'}
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground tabular">
                                {live?.online !== undefined && live.status === 'online'
                                  ? formatDuration(live.online)
                                  : live?.offline !== undefined && live.status === 'offline'
                                    ? tr('down {0}', formatDuration(live.offline))
                                    : '—'}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {(live?.track_ip ?? []).length > 0 ? (
                                  <div className="flex flex-wrap gap-1.5">
                                    {live?.track_ip.map((t) => (
                                      <Badge key={t.ip} variant={t.status === 'up' ? 'success' : 'outline'}>
                                        {t.ip}
                                        {t.latency !== undefined && t.latency > 0 ? ` · ${String(t.latency)}ms` : ''}
                                      </Badge>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground">
                                    {iface.trackIps.length > 0 ? iface.trackIps.join(', ') : '—'}
                                  </span>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeading
                  title={tr('Active policy traffic distribution')}
                  description={tr('Current traffic distribution across WAN links.')}
                />
                <CardContent className="border-t pt-4">
                  {Object.keys(data.status?.policies.ipv4 ?? {}).length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {data.service.running
                        ? tr('No active IPv4 policies reported yet.')
                        : tr('Enable Multi-WAN above to activate policy routing.')}
                    </p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {Object.entries(data.status?.policies.ipv4 ?? {}).map(([polName, entries]) => (
                        <div key={polName} className="rounded-lg border p-3">
                          <div className="font-mono text-sm font-medium">{polName}</div>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {entries.map((e) => (
                              <Badge key={`${polName}-${e.interface}`} variant="outline" className="font-mono">
                                {e.interface}: {String(Math.round(e.percent))}%
                              </Badge>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabPanel>

            <TabPanel prefix="mwan3" id="interfaces" value={tab}>
              <Card className="pb-0">
                <CardHeading
                  title={tr('Tracked WAN interfaces')}
                  description={tr('Choose the WAN interfaces to monitor for failover and load balancing.')}
                  action={
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setIfDraft(interfaceDraftFrom());
                      }}
                    >
                      <PlusIcon />
                      {tr('Add WAN')}
                    </Button>
                  }
                />
                <CardContent className="border-t p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{tr('Interface')}</TableHead>
                        <TableHead>{tr('State')}</TableHead>
                        <TableHead>{tr('Family')}</TableHead>
                        <TableHead>{tr('Tracking IPs')}</TableHead>
                        <TableHead>{tr('Thresholds')}</TableHead>
                        <TableHead className="text-right">{tr('Actions')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {parsed.interfaces.map((iface) => (
                        <TableRow key={iface.name}>
                          <TableCell className="font-mono font-medium">{iface.name}</TableCell>
                          <TableCell>
                            <Badge variant={iface.enabled ? 'success' : 'outline'}>
                              {iface.enabled ? tr('Enabled') : tr('Disabled')}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs uppercase">{iface.family}</TableCell>
                          <TableCell className="font-mono text-xs">
                            {iface.trackIps.length > 0 ? iface.trackIps.join(', ') : '—'}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground tabular">
                            {tr('every')} {iface.interval}s · down {iface.down} / up {iface.up}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={tr('Edit {0}', iface.name)}
                                onClick={() => {
                                  setIfDraft(interfaceDraftFrom(iface));
                                }}
                              >
                                <PencilIcon className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={tr('Delete {0}', iface.name)}
                                onClick={() => {
                                  setDeleteTarget({ kind: 'interface', name: iface.name });
                                }}
                              >
                                <Trash2Icon className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabPanel>

            <TabPanel prefix="mwan3" id="members" value={tab}>
              <Card className="pb-0">
                <CardHeading
                  title={tr('Policy members')}
                  description={tr('Set the failover priority and share of traffic for each WAN interface.')}
                  action={
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setMemDraft(memberDraftFrom(undefined, parsed.interfaces[0]?.name ?? 'wan'));
                      }}
                    >
                      <PlusIcon />
                      {tr('Add member')}
                    </Button>
                  }
                />
                <CardContent className="border-t p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>{tr('Interface')}</TableHead>
                        <TableHead>{tr('Metric')}</TableHead>
                        <TableHead>{tr('Weight')}</TableHead>
                        <TableHead className="text-right">{tr('Actions')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {parsed.members.map((m) => (
                        <TableRow key={m.name}>
                          <TableCell className="font-mono font-medium">{m.name}</TableCell>
                          <TableCell className="font-mono text-xs">{m.iface}</TableCell>
                          <TableCell className="tabular">{m.metric}</TableCell>
                          <TableCell className="tabular">{m.weight}</TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={tr('Edit {0}', m.name)}
                                onClick={() => {
                                  setMemDraft(memberDraftFrom(m));
                                }}
                              >
                                <PencilIcon className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={tr('Delete {0}', m.name)}
                                onClick={() => {
                                  setDeleteTarget({ kind: 'member', name: m.name });
                                }}
                              >
                                <Trash2Icon className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabPanel>

            <TabPanel prefix="mwan3" id="policies" value={tab}>
              <Card className="pb-0">
                <CardHeading
                  title={tr('Routing policies')}
                  description={tr('Group interfaces for failover or weighted load balancing.')}
                  action={
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setPolDraft(policyDraftFrom());
                      }}
                    >
                      <PlusIcon />
                      {tr('Add policy')}
                    </Button>
                  }
                />
                <CardContent className="border-t p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{tr('Policy')}</TableHead>
                        <TableHead>{tr('Members')}</TableHead>
                        <TableHead>{tr('Last resort')}</TableHead>
                        <TableHead className="text-right">{tr('Actions')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {parsed.policies.map((p) => (
                        <TableRow key={p.name}>
                          <TableCell className="font-mono font-medium">{p.name}</TableCell>
                          <TableCell className="font-mono text-xs">
                            {p.useMembers.length > 0 ? p.useMembers.join(', ') : '—'}
                          </TableCell>
                          <TableCell className="text-xs">{p.lastResort}</TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={tr('Edit {0}', p.name)}
                                onClick={() => {
                                  setPolDraft(policyDraftFrom(p));
                                }}
                              >
                                <PencilIcon className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={tr('Delete {0}', p.name)}
                                onClick={() => {
                                  setDeleteTarget({ kind: 'policy', name: p.name });
                                }}
                              >
                                <Trash2Icon className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabPanel>

            <TabPanel prefix="mwan3" id="rules" value={tab}>
              <Card className="pb-0">
                <CardHeading
                  title={tr('Traffic rules')}
                  description={tr('The first matching rule determines which Multi-WAN policy applies.')}
                  action={
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setRuleDraft(ruleDraftFrom(undefined, parsed.policies[0]?.name ?? 'balanced'));
                      }}
                    >
                      <PlusIcon />
                      {tr('Add rule')}
                    </Button>
                  }
                />
                <CardContent className="border-t p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{tr('Rule')}</TableHead>
                        <TableHead>{tr('Match')}</TableHead>
                        <TableHead>{tr('Policy')}</TableHead>
                        <TableHead>Sticky</TableHead>
                        <TableHead className="text-right">{tr('Actions')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {parsed.rules.map((r) => (
                        <TableRow key={r.name}>
                          <TableCell className="font-mono font-medium">{r.name}</TableCell>
                          <TableCell className="font-mono text-xs">
                            {(() => {
                              const desc = [
                                r.family !== 'any' ? r.family : '',
                                r.proto !== 'all' ? r.proto : '',
                                r.srcIp !== '' ? tr('src {0}', r.srcIp) : '',
                                r.destIp !== '' ? tr('dst {0}', r.destIp) : '',
                                r.destPort !== '' ? tr('dport {0}', r.destPort) : '',
                              ]
                                .filter((x) => x !== '')
                                .join(' · ');
                              return desc !== '' ? desc : tr('All traffic');
                            })()}
                          </TableCell>
                          <TableCell className="font-mono text-xs">{r.usePolicy}</TableCell>
                          <TableCell className="text-xs">{r.sticky ? tr('Yes') : tr('No')}</TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={tr('Edit {0}', r.name)}
                                onClick={() => {
                                  setRuleDraft(ruleDraftFrom(r));
                                }}
                              >
                                <PencilIcon className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={tr('Delete {0}', r.name)}
                                onClick={() => {
                                  setDeleteTarget({ kind: 'rule', name: r.name });
                                }}
                              >
                                <Trash2Icon className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabPanel>
          </>
        )}
      </div>

      {data !== undefined && (
        <>
          <Mwan3InterfaceDialog
            draft={ifDraft}
            existingNames={existingIfNames}
            networkInterfaces={data.networkInterfaces}
            busy={applying}
            onChange={setIfDraft}
            onClose={() => {
              setIfDraft(undefined);
            }}
            onSave={() => {
              if (ifDraft !== undefined) {
                void apply(mwan3InterfaceToChanges(ifDraft, !ifDraft.isNew));
              }
            }}
          />

          <Mwan3MemberDialog
            draft={memDraft}
            existingNames={existingMemNames}
            interfaceNames={[...new Set([...parsed.interfaces.map((i) => i.name), ...data.networkInterfaces])]}
            busy={applying}
            onChange={setMemDraft}
            onClose={() => {
              setMemDraft(undefined);
            }}
            onSave={() => {
              if (memDraft !== undefined) {
                void apply(mwan3MemberToChanges(memDraft, !memDraft.isNew));
              }
            }}
          />

          <Mwan3PolicyDialog
            draft={polDraft}
            existingNames={existingPolNames}
            memberNames={parsed.members.map((m) => m.name)}
            busy={applying}
            onChange={setPolDraft}
            onClose={() => {
              setPolDraft(undefined);
            }}
            onSave={() => {
              if (polDraft !== undefined) {
                void apply(mwan3PolicyToChanges(polDraft, !polDraft.isNew));
              }
            }}
          />

          <Mwan3RuleDialog
            draft={ruleDraft}
            existingNames={existingRuleNames}
            policyNames={parsed.policies.map((p) => p.name)}
            busy={applying}
            onChange={setRuleDraft}
            onClose={() => {
              setRuleDraft(undefined);
            }}
            onSave={() => {
              if (ruleDraft !== undefined) {
                void apply(mwan3RuleToChanges(ruleDraft, !ruleDraft.isNew));
              }
            }}
          />

          <Dialog
            open={deleteTarget !== undefined}
            onOpenChange={(open) => {
              if (!open && !applying) setDeleteTarget(undefined);
            }}
          >
            {deleteTarget !== undefined && (
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle>{trNodes('Delete {0}?', deleteTarget.kind)}</DialogTitle>
                  <DialogDescription>
                    {tr('Remove')} <span className="font-mono font-medium">{deleteTarget.name}</span>{' '}
                    {tr('from Multi-WAN configuration.')}
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={applying}
                    onClick={() => {
                      setDeleteTarget(undefined);
                    }}
                  >
                    {tr('Cancel')}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={applying}
                    onClick={() => {
                      void apply(deleteMwan3SectionChanges(deleteTarget.name));
                    }}
                  >
                    {applying ? tr('Deleting…') : tr('Delete')}
                  </Button>
                </DialogFooter>
              </DialogContent>
            )}
          </Dialog>
        </>
      )}
    </>
  );
}
