// The LAN page: Settings (pool), Addresses (IPv4+IPv6 leases), and Connections
// (live conntrack sample). The tab is in the URL (#/lan/addresses).
import { locale, tr, trNodes } from '@/lib/i18n';
import { type ReactElement, useCallback, useState, useSyncExternalStore } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveArea } from '@/components/save-area';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { prefixLength } from '@/lib/api/network';
import { bool, getConfig, str } from '@/lib/api/uci';
import { href } from '@/lib/router';
import { routerUrl } from '@/lib/router-url';
import { Answer, AnswerCell, Figure, GoLink } from '@/components/page-kit';
import { explain } from '@/components/explain';
import { MoreSettings } from '@/components/more-settings';
import { LanConnections } from './connections';
import { LanLeases } from './leases';
import {
  hostCount,
  type LanForm,
  type LanTab,
  lanTabs,
  leaseLabel,
  leaseTimes,
  moreSummary,
  moves,
  netmaskOf,
  prefixes,
  range,
  toChanges,
  validate,
} from './model';

async function loadLan(): Promise<LanForm> {
  const [network, dhcp] = await Promise.all([getConfig('network'), getConfig('dhcp')]);
  const lan = network.find((s) => s['.name'] === 'lan');
  const pool = dhcp.find((s) => s['.type'] === 'dhcp' && str(s, 'interface') === 'lan');
  const raw = str(lan, 'ipaddr') ?? '192.168.1.1';
  const [ip, cidr] = raw.split('/');
  return {
    ipaddr: ip ?? '192.168.1.1',
    prefix: String(cidr !== undefined ? Number(cidr) : prefixLength(str(lan, 'netmask'))),
    dhcp: pool !== undefined && !bool(pool, 'ignore'),
    start: str(pool, 'start') ?? '100',
    limit: str(pool, 'limit') ?? '150',
    leasetime: str(pool, 'leasetime') ?? '12h',
    cidrStyle: cidr !== undefined,
  };
}

function LanAnswer({ saved }: { saved: LanForm }): ReactElement {
  const r = range(saved);
  const prefix = Number(saved.prefix);
  return (
    <Answer columns={3} label={tr('Your network now')}>
      <AnswerCell title={tr('Router address')} value={<Figure>{saved.ipaddr}</Figure>}>
        {tr('Your devices’ gateway. This page answers at')}{' '}
        <span className="font-mono text-xs text-foreground">{routerUrl(saved.ipaddr)}</span>
      </AnswerCell>
      <AnswerCell
        title={tr('Addresses for devices')}
        value={saved.dhcp ? <Badge variant="success">{tr('On')}</Badge> : <Badge variant="outline">{tr('Off')}</Badge>}
        action={<GoLink href={href('clients')}>{tr('Reserve an address for a device')}</GoLink>}
      >
        {saved.dhcp ? (
          r === undefined ? (
            tr('{0} addresses, each kept for {1}.', saved.limit, leaseLabel(saved.leasetime))
          ) : (
            <>
              <span className="font-mono text-xs text-foreground">{r.first}</span> {tr('to')}{' '}
              <span className="font-mono text-xs text-foreground">{r.last}</span>
              {tr(', each kept for')} {leaseLabel(saved.leasetime)}.
            </>
          )
        ) : (
          tr('The DHCP server is off: devices need a fixed address, or another DHCP server. Turn it on below.')
        )}
      </AnswerCell>
      <AnswerCell title={tr('Network size')} value={<Figure>/{saved.prefix}</Figure>}>
        <span className="font-mono text-xs text-foreground">{netmaskOf(prefix)}</span> ·{' '}
        {hostCount(prefix).toLocaleString(locale)} {tr('addresses')}
      </AnswerCell>
    </Answer>
  );
}

function subPath(): string {
  return window.location.hash.replace(/^#\/?/, '').split('/')[1] ?? '';
}

function currentTab(): LanTab {
  const name = subPath();
  return lanTabs.find((t) => t.id === name)?.id ?? 'settings';
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('hashchange', listener);
  return () => {
    window.removeEventListener('hashchange', listener);
  };
}

function goTo(tab: LanTab): void {
  window.location.hash = tab === 'settings' ? '#/lan' : `#/lan/${tab}`;
}

function SettingsTab({
  data,
  form,
  errors,
  set,
  dirty,
  moving,
  state,
  save,
  onRevert,
}: {
  data: LanForm;
  form: LanForm;
  errors: Partial<Record<keyof LanForm, string>>;
  set: <K extends keyof LanForm>(key: K, value: LanForm[K]) => void;
  dirty: boolean;
  moving: boolean;
  state: ReturnType<typeof useApply>['state'];
  save: () => void;
  onRevert: () => void;
}): ReactElement {
  const r = range(form);
  return (
    <>
      <LanAnswer saved={data} />
      <Card>
        <CardHeading
          title={tr('Address and DHCP')}
          description={tr('Changing the router’s address or subnet also changes where you open these settings.')}
        />
        <CardContent className="flex flex-col">
          <div className="divide-y border-t">
            <Field
              id="ipaddr"
              label={tr('Router address')}
              {...explain(tr('Where you open this page, and your devices’ gateway.'), ['network.lan.ipaddr'])}
              error={errors.ipaddr}
            >
              <Input
                id="ipaddr"
                className="font-mono"
                value={form.ipaddr}
                aria-invalid={errors.ipaddr !== undefined}
                onChange={(e) => {
                  set('ipaddr', e.target.value.trim());
                }}
              />
            </Field>
            <Field
              id="dhcp"
              label={tr('DHCP server')}
              {...explain(
                tr(
                  'Hands out addresses to your devices automatically. Off, each device needs a fixed address, or another DHCP server on the network.',
                ),
                ['dhcp.lan.ignore'],
              )}
            >
              <Switch
                id="dhcp"
                checked={form.dhcp}
                onCheckedChange={(v) => {
                  set('dhcp', v);
                }}
              />
            </Field>
          </div>
          <MoreSettings summary={moreSummary(form)}>
            <Field
              id="prefix"
              label={tr('Network size')}
              {...explain(
                tr(
                  'How many addresses your network has. A larger one fits more devices; changing it moves the router like a new address does.',
                ),
                [form.cidrStyle ? tr('network.lan.ipaddr (as address/prefix)') : 'network.lan.netmask'],
              )}
            >
              <Select
                value={form.prefix}
                onValueChange={(v) => {
                  set('prefix', v);
                }}
              >
                <SelectTrigger id="prefix">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {prefixes.map((p) => (
                    <SelectItem key={p} value={p}>
                      {trNodes(
                        '/{0} · {1} · {2} addresses',
                        p,
                        netmaskOf(Number(p)),
                        hostCount(Number(p)).toLocaleString(locale),
                      )}
                    </SelectItem>
                  ))}
                  {!(prefixes as readonly string[]).includes(form.prefix) && (
                    <SelectItem value={form.prefix}>/{form.prefix}</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </Field>
            {form.dhcp && (
              <>
                <Field
                  id="start"
                  label={tr('First address')}
                  {...explain(tr("Offset from the network's start. The router hands out addresses from there."), [
                    'dhcp.lan.start',
                  ])}
                  error={errors.start}
                >
                  <Input
                    id="start"
                    inputMode="numeric"
                    className="max-w-32 tabular"
                    value={form.start}
                    aria-invalid={errors.start !== undefined}
                    onChange={(e) => {
                      set('start', e.target.value.trim());
                    }}
                  />
                </Field>
                <Field
                  id="limit"
                  label={tr('How many')}
                  {...explain(
                    r !== undefined && errors.start === undefined && errors.limit === undefined
                      ? tr('Devices get addresses from {0} to {1}.', r.first, r.last)
                      : tr('How many addresses the router hands out.'),
                    ['dhcp.lan.limit'],
                  )}
                  error={errors.limit}
                >
                  <Input
                    id="limit"
                    inputMode="numeric"
                    className="max-w-32 tabular"
                    value={form.limit}
                    aria-invalid={errors.limit !== undefined}
                    onChange={(e) => {
                      set('limit', e.target.value.trim());
                    }}
                  />
                </Field>
                <Field
                  id="leasetime"
                  label={tr('Lease time')}
                  {...explain(tr('How long a device keeps its address without checking in.'), ['dhcp.lan.leasetime'])}
                >
                  <Select
                    value={form.leasetime}
                    onValueChange={(v) => {
                      set('leasetime', v);
                    }}
                  >
                    <SelectTrigger id="leasetime">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {leaseTimes.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                      {!leaseTimes.some((t) => t.value === form.leasetime) && (
                        <SelectItem value={form.leasetime}>{form.leasetime}</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </Field>
              </>
            )}
          </MoreSettings>
        </CardContent>
      </Card>
      <SaveArea
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={Object.keys(errors).length > 0}
        warnings={moving ? [tr('Afterwards it answers at {0}, and devices need to reconnect.', routerUrl(form.ipaddr))] : []}
        warningTitle={tr('This moves the router')}
        confirm={
          moving
            ? {
                title: tr('Move the router to {0}?', form.ipaddr),
                description: tr(
                  'Devices will disconnect briefly while they obtain new addresses. This page will reopen at the router’s new address.',
                ),
                action: tr('Move the router'),
              }
            : undefined
        }
        onSave={save}
        onRevert={onRevert}
      />
    </>
  );
}

export function LanPage(): ReactElement {
  const tab = useSyncExternalStore(subscribe, currentTab);
  const { data, error, loading, reload } = useLoad(loadLan);
  const [edit, setEdit] = useState<LanForm>();
  const onApplied = useCallback(() => {
    setEdit(undefined);
    reload();
  }, [reload]);
  const { state, apply, applyAndMove } = useApply(onApplied);
  const form = edit ?? data;
  const errors = form === undefined ? {} : validate(form);
  const set = <K extends keyof LanForm>(key: K, value: LanForm[K]): void => {
    setEdit((current) => {
      const base = current ?? data;
      return base === undefined ? undefined : { ...base, [key]: value };
    });
  };
  const dirty = edit !== undefined && JSON.stringify(edit) !== JSON.stringify(data);
  const moving = form !== undefined && data !== undefined && moves(form, data);

  const save = (): void => {
    if (form === undefined || data === undefined) return;
    if (moving) void applyAndMove(toChanges(form, data), routerUrl(form.ipaddr));
    else void apply(toChanges(form, data));
  };

  return (
    <>
      <PageHeader
        title="LAN"
        description={tr('Set the router’s local address and DHCP range. Review leases and active connections.')}
      />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        <Tabs label={tr('LAN sections')} prefix="lan" items={lanTabs} value={tab} onChange={goTo} />
        <TabPanel prefix="lan" id="settings" value={tab} className="flex flex-col gap-4">
          {error !== undefined && data === undefined ? (
            <LoadError error={error} retry={reload} />
          ) : loading || form === undefined || data === undefined ? (
            <FormSkeleton />
          ) : (
            <SettingsTab
              data={data}
              form={form}
              errors={errors}
              set={set}
              dirty={dirty}
              moving={moving}
              state={state}
              save={save}
              onRevert={() => {
                setEdit(undefined);
              }}
            />
          )}
        </TabPanel>
        <TabPanel prefix="lan" id="addresses" value={tab}>
          {tab === 'addresses' && <LanLeases />}
        </TabPanel>
        <TabPanel prefix="lan" id="connections" value={tab}>
          {tab === 'connections' && <LanConnections />}
        </TabPanel>
      </div>
    </>
  );
}
