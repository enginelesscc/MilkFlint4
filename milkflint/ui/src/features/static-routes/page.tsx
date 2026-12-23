// Static Routes: native UCI IPv4 (config route) and IPv6 (config route6) management.
import { tr, trNodes } from '@/lib/i18n';
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { type ReactElement, useCallback, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Answer, AnswerCell, Figure, GoLink } from '@/components/page-kit';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { getConfig } from '@/lib/api/uci';
import { href } from '@/lib/router';
import {
  deleteRouteChanges,
  newRouteDraft,
  parseRoutes,
  ROUTE_TYPES,
  type RouteDraft,
  type RouteFamily,
  routeToChanges,
  type StaticRoute,
  toggleRouteChanges,
  validateRoute,
} from './model';

async function loadStaticRoutes(): Promise<{ routes: StaticRoute[]; interfaces: string[] }> {
  const sections = await getConfig('network');
  return parseRoutes(sections);
}

function RoutesTableCard({
  title,
  description,
  family,
  routes,
  busy,
  onAdd,
  onEdit,
  onToggle,
  onDelete,
}: {
  title: string;
  description: string;
  family: RouteFamily;
  routes: readonly StaticRoute[];
  busy: boolean;
  onAdd: () => void;
  onEdit: (r: StaticRoute) => void;
  onToggle: (r: StaticRoute, enabled: boolean) => void;
  onDelete: (r: StaticRoute) => void;
}): ReactElement {
  const filtered = routes.filter((r) => r.family === family);
  return (
    <Card className="pb-0">
      <CardHeading
        title={title}
        description={description}
        action={
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onAdd}>
            <PlusIcon className="size-3.5" />
            {trNodes('Add {0}', family === 'ipv6' ? 'IPv6 route' : 'IPv4 route')}
          </Button>
        }
      />
      <CardContent className="border-t p-0">
        {filtered.length === 0 ? (
          <p className="px-6 py-5 text-sm text-muted-foreground">
            {trNodes('No static {0} routes configured.', family === 'ipv6' ? 'IPv6' : 'IPv4')}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tr('Enabled')}</TableHead>
                <TableHead>{tr('Target')}</TableHead>
                <TableHead>Gateway</TableHead>
                <TableHead>{tr('Interface')}</TableHead>
                <TableHead>{tr('Metric / Type')}</TableHead>
                <TableHead className="text-right">{tr('Actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((r) => (
                <TableRow key={r.section}>
                  <TableCell>
                    <Switch
                      aria-label={tr('Enable route {0}', r.target)}
                      checked={!r.disabled}
                      disabled={busy}
                      onCheckedChange={(on) => {
                        onToggle(r, on);
                      }}
                    />
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {r.target}
                    {r.netmask !== '' ? ` / ${r.netmask}` : ''}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{r.gateway !== '' ? r.gateway : tr('On-link')}</TableCell>
                  <TableCell className="font-mono text-xs">{r.interface}</TableCell>
                  <TableCell className="text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="tabular">{r.metric !== '' ? r.metric : '0'}</span>
                      {r.type !== 'unicast' && <Badge variant="outline">{r.type}</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={tr('Edit {0}', r.target)}
                        disabled={busy}
                        onClick={() => {
                          onEdit(r);
                        }}
                      >
                        <PencilIcon className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={tr('Delete {0}', r.target)}
                        disabled={busy}
                        onClick={() => {
                          onDelete(r);
                        }}
                      >
                        <Trash2Icon className="size-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export function StaticRoutesPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadStaticRoutes);
  const [draft, setDraft] = useState<RouteDraft>();
  const [confirmDelete, setConfirmDelete] = useState<StaticRoute>();

  const onApplied = useCallback(() => {
    setDraft(undefined);
    setConfirmDelete(undefined);
    reload();
  }, [reload]);

  const { state, apply } = useApply(onApplied);
  const busy = state.phase === 'applying';

  const set = <K extends keyof RouteDraft>(key: K, value: RouteDraft[K]): void => {
    setDraft((cur) => (cur === undefined ? undefined : { ...cur, [key]: value }));
  };

  const errors = draft === undefined ? {} : validateRoute(draft);
  const invalid = Object.keys(errors).length > 0;
  const routes = data?.routes ?? [];
  const v4Count = routes.filter((r) => r.family === 'ipv4' && !r.disabled).length;
  const v6Count = routes.filter((r) => r.family === 'ipv6' && !r.disabled).length;

  return (
    <>
      <PageHeader
        title={tr('Static routes')}
        description={tr('Add persistent IPv4 and IPv6 routes for downstream networks and gateways.')}
      />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || data === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            <Answer columns={3} label={tr('Static routing')}>
              <AnswerCell title={tr('Active IPv4 routes')} value={<Figure>{v4Count}</Figure>}>
                {tr('UCI static IPv4 route rules.')}
              </AnswerCell>
              <AnswerCell title={tr('Active IPv6 routes')} value={<Figure>{v6Count}</Figure>}>
                {tr('UCI static IPv6 route rules.')}
              </AnswerCell>
              <AnswerCell
                title={tr('Live routing table')}
                value={<Badge variant="outline">{tr('Inspect')}</Badge>}
                action={<GoLink href={href('network-diagnostics')}>{tr('Network diagnostics')}</GoLink>}
              >
                {tr('Check active kernel routes and neighbours live.')}
              </AnswerCell>
            </Answer>

            <RoutesTableCard
              title={tr('IPv4 static routes')}
              description={tr('The router saves these routes in /etc/config/network.')}
              family="ipv4"
              routes={routes}
              busy={busy}
              onAdd={() => {
                setDraft(newRouteDraft('ipv4', data.interfaces.includes('lan') ? 'lan' : (data.interfaces[0] ?? 'lan')));
              }}
              onEdit={(r) => {
                setDraft({ ...r });
              }}
              onToggle={(r, enabled) => {
                void apply(toggleRouteChanges(r, enabled));
              }}
              onDelete={(r) => {
                setConfirmDelete(r);
              }}
            />

            <RoutesTableCard
              title={tr('IPv6 static routes')}
              description={tr('The router saves these routes in /etc/config/network.')}
              family="ipv6"
              routes={routes}
              busy={busy}
              onAdd={() => {
                setDraft(newRouteDraft('ipv6', data.interfaces.includes('lan') ? 'lan' : (data.interfaces[0] ?? 'lan')));
              }}
              onEdit={(r) => {
                setDraft({ ...r });
              }}
              onToggle={(r, enabled) => {
                void apply(toggleRouteChanges(r, enabled));
              }}
              onDelete={(r) => {
                setConfirmDelete(r);
              }}
            />
          </>
        )}
      </div>

      <Dialog
        open={draft !== undefined}
        onOpenChange={(open) => {
          if (!open && !busy) setDraft(undefined);
        }}
      >
        {draft !== undefined && (
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {trNodes(
                  '{0} {1} static route',
                  draft.section === undefined ? tr('Add') : tr('Edit'),
                  draft.family === 'ipv6' ? 'IPv6' : 'IPv4',
                )}
              </DialogTitle>
              <DialogDescription>{tr('Specify target destination, gateway, and outbound interface.')}</DialogDescription>
            </DialogHeader>
            <div className="divide-y">
              <Field id="route-iface" label={tr('Interface')} error={errors.interface}>
                <Select
                  value={draft.interface}
                  onValueChange={(v) => {
                    set('interface', v);
                  }}
                >
                  <SelectTrigger id="route-iface">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(data?.interfaces ?? ['lan', 'wan']).map((name) => (
                      <SelectItem key={name} value={name}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field
                id="route-target"
                label={tr('Target network / host')}
                {...explain(
                  draft.family === 'ipv6'
                    ? tr('IPv6 host or CIDR prefix (e.g. fd00:10::/64).')
                    : tr('IPv4 host or CIDR (e.g. 10.20.0.0/16).'),
                  [],
                )}
                error={errors.target}
              >
                <Input
                  id="route-target"
                  className="font-mono"
                  placeholder={draft.family === 'ipv6' ? 'fd00:10::/64' : '10.20.0.0/16'}
                  value={draft.target}
                  aria-invalid={errors.target !== undefined}
                  onChange={(e) => {
                    set('target', e.target.value);
                  }}
                />
              </Field>
              {draft.family === 'ipv4' && (
                <Field id="route-netmask" label={tr('IPv4 netmask (optional)')} error={errors.netmask}>
                  <Input
                    id="route-netmask"
                    className="font-mono"
                    placeholder={tr('Optional if CIDR used')}
                    value={draft.netmask}
                    aria-invalid={errors.netmask !== undefined}
                    onChange={(e) => {
                      set('netmask', e.target.value);
                    }}
                  />
                </Field>
              )}
              <Field id="route-gw" label="Gateway" error={errors.gateway}>
                <Input
                  id="route-gw"
                  className="font-mono"
                  placeholder={tr('Optional for direct/on-link')}
                  value={draft.gateway}
                  aria-invalid={errors.gateway !== undefined}
                  onChange={(e) => {
                    set('gateway', e.target.value);
                  }}
                />
              </Field>
              <Field id="route-metric" label={tr('Metric')} error={errors.metric}>
                <Input
                  id="route-metric"
                  className="max-w-32 tabular"
                  inputMode="numeric"
                  placeholder="0"
                  value={draft.metric}
                  aria-invalid={errors.metric !== undefined}
                  onChange={(e) => {
                    set('metric', e.target.value);
                  }}
                />
              </Field>
              <Field id="route-mtu" label="MTU" error={errors.mtu}>
                <Input
                  id="route-mtu"
                  className="max-w-32 tabular"
                  inputMode="numeric"
                  placeholder={tr('Default')}
                  value={draft.mtu}
                  aria-invalid={errors.mtu !== undefined}
                  onChange={(e) => {
                    set('mtu', e.target.value);
                  }}
                />
              </Field>
              <Field id="route-type" label={tr('Route type')}>
                <Select
                  value={draft.type}
                  onValueChange={(v) => {
                    set('type', v);
                  }}
                >
                  <SelectTrigger id="route-type" className="max-w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROUTE_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field id="route-table" label={tr('Routing table')} error={errors.table}>
                <Input
                  id="route-table"
                  className="max-w-40 font-mono"
                  placeholder="main"
                  value={draft.table}
                  aria-invalid={errors.table !== undefined}
                  onChange={(e) => {
                    set('table', e.target.value);
                  }}
                />
              </Field>
              <Field id="route-src" label={tr('Source address')} error={errors.source}>
                <Input
                  id="route-src"
                  className="font-mono"
                  placeholder="Optional"
                  value={draft.source}
                  aria-invalid={errors.source !== undefined}
                  onChange={(e) => {
                    set('source', e.target.value);
                  }}
                />
              </Field>
              <Field id="route-onlink" label={tr('On-link gateway')}>
                <Switch
                  id="route-onlink"
                  checked={draft.onlink}
                  onCheckedChange={(v) => {
                    set('onlink', v);
                  }}
                />
              </Field>
              <Field id="route-enabled" label={tr('Enabled')}>
                <Switch
                  id="route-enabled"
                  checked={!draft.disabled}
                  onCheckedChange={(v) => {
                    set('disabled', !v);
                  }}
                />
              </Field>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setDraft(undefined);
                }}
              >
                {tr('Cancel')}
              </Button>
              <Button
                type="button"
                disabled={busy || invalid}
                onClick={() => {
                  void apply(routeToChanges(draft));
                }}
              >
                {busy ? tr('Saving…') : tr('Save & apply')}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      <Dialog
        open={confirmDelete !== undefined}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirmDelete(undefined);
        }}
      >
        {confirmDelete !== undefined && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{tr('Delete static route?')}</DialogTitle>
              <DialogDescription>
                {trNodes('Remove static route to {0} via {1}.', confirmDelete.target, confirmDelete.interface)}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setConfirmDelete(undefined);
                }}
              >
                {tr('Cancel')}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                onClick={() => {
                  void apply(deleteRouteChanges(confirmDelete.section));
                }}
              >
                {tr('Delete route')}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
