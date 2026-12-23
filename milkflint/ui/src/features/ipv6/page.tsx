// Poll the WAN address and prefixes separately so live updates never
// overwrite edits to the IPv6 settings.
import { tr } from '@/lib/i18n';
import { ChevronDownIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useCallback, useId, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveBar } from '@/components/save-bar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import { getInterfaces, wan6Status } from '@/lib/api/network';
import { getConfig } from '@/lib/api/uci';
import { type Addressing, type Ipv6Data, type Ipv6Form, type Mode, ipv6Data, toChanges } from './model';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';
import { Answer, AnswerCell, ChoiceCards, GoLink } from '@/components/page-kit';
import { explain } from '@/components/explain';
import { MoreSettings } from '@/components/more-settings';

const modes = {
  native: {
    get label(): string {
      return tr('Native');
    },
    get hint(): string {
      return tr('Your provider gives the router a range of IPv6 addresses for your devices.');
    },
  },
  relay: {
    get label(): string {
      return tr('Pass-through');
    },
    get hint(): string {
      return tr(
        'Use this if your provider offers IPv6 without delegating a prefix. Devices get their addresses directly from the provider.',
      );
    },
  },
  off: {
    get label(): string {
      return tr('Off');
    },
    get hint(): string {
      return tr('No IPv6 on the internet port or for devices.');
    },
  },
} as const;

const addressing = {
  slaac: {
    get label(): string {
      return tr('Automatic (SLAAC)');
    },
    get hint(): string {
      return tr('Devices generate their own IPv6 addresses. This works with Android.');
    },
  },
  both: {
    label: 'SLAAC + DHCPv6',
    get hint(): string {
      return tr('Devices can generate IPv6 addresses or request them from the router.');
    },
  },
  dhcpv6: {
    get label(): string {
      return tr('DHCPv6 only');
    },
    get hint(): string {
      return tr('The router assigns IPv6 addresses using DHCPv6. Android devices need SLAAC instead.');
    },
  },
} as const;

async function loadIpv6(): Promise<Ipv6Data> {
  const [network, dhcp] = await Promise.all([getConfig('network'), getConfig('dhcp')]);
  return ipv6Data(network, dhcp);
}

const fmt = (a: { address: string; mask: number } | undefined): string | undefined =>
  a === undefined ? undefined : `${a.address}/${String(a.mask)}`;

/** An address in mono that wraps anywhere, or a dash. */
function Addr({ value, className }: { value: string | undefined; className?: string }): ReactElement {
  return (
    <span className={cn('font-mono break-all', value === undefined ? 'text-muted-foreground' : 'text-foreground', className)}>
      {value ?? '—'}
    </span>
  );
}

/** IPv6 now: the internet side (wan6, live every 10 s), the prefixes, and what devices get as saved. */
function Ipv6Answer({ saved }: { saved: Ipv6Form | undefined }): ReactElement {
  const { data: ifaces, error } = usePoll(getInterfaces, 10_000);
  const wan6 = wan6Status(ifaces);
  const lan = ifaces?.find((i) => i.interface === 'lan');
  const addr = fmt(wan6?.['ipv6-address']?.[0]);
  const prefix = fmt(wan6?.['ipv6-prefix']?.[0]);
  const lanPrefix = fmt(lan?.['ipv6-prefix-assignment']?.[0]);
  const dns = wan6?.['dns-server'] ?? [];
  const off = saved?.mode === 'off';

  const state =
    ifaces === undefined ? (
      <span className="text-sm text-muted-foreground">{error === undefined ? tr('Reading…') : tr('Couldn’t read it')}</span>
    ) : wan6 === undefined ? (
      <Badge variant="outline">{tr('Not set up')}</Badge>
    ) : wan6.up ? (
      <Badge variant="success">{tr('Connected')}</Badge>
    ) : off ? (
      <Badge variant="outline">{tr('Off')}</Badge>
    ) : (
      <Badge variant="destructive">{tr('Not connected')}</Badge>
    );

  return (
    <Answer columns={3} label={tr('IPv6 now')}>
      <AnswerCell
        title={tr('IPv6 from your provider')}
        value={state}
        {...(wan6?.up !== true && !off && ifaces !== undefined
          ? { action: <GoLink href={href('internet')}>{tr('Internet connection')}</GoLink> }
          : {})}
      >
        {wan6?.up === true ? (
          <span className="flex flex-col gap-0.5">
            <span>
              Router <Addr value={addr} className="text-xs" />
            </span>
            <span>
              DNS <Addr value={dns.length > 0 ? dns.join(', ') : undefined} className="text-xs" />
            </span>
          </span>
        ) : off || wan6 === undefined ? (
          tr('The router doesn’t ask your provider for IPv6. Choose Native or Pass-through below to turn it on.')
        ) : (
          tr('No answer from your provider yet. Check that your plan includes IPv6, and that the internet connection is up.')
        )}
      </AnswerCell>
      <AnswerCell
        title={tr('Your network’s prefix')}
        value={
          lanPrefix === undefined ? (
            <Badge variant="outline">{tr('None')}</Badge>
          ) : prefix === undefined ? (
            <Badge variant="info">{tr('Local only')}</Badge>
          ) : (
            <Badge variant="success">{tr('From your provider')}</Badge>
          )
        }
      >
        {lanPrefix === undefined ? (
          saved?.mode === 'relay' ? (
            tr('In pass-through mode, devices get IPv6 addresses directly from your provider.')
          ) : off ? (
            tr('None while IPv6 is off.')
          ) : (
            tr('None yet.')
          )
        ) : (
          <span className="flex flex-col gap-0.5">
            <Addr value={lanPrefix} className="text-xs" />
            <span>
              {prefix === undefined ? (
                tr('Your provider has not assigned a prefix. Devices currently have local addresses only.')
              ) : (
                <>
                  {tr('Delegated:')} <Addr value={prefix} className="text-xs" />
                </>
              )}
            </span>
          </span>
        )}
      </AnswerCell>
      <AnswerCell
        title={tr('Your devices')}
        value={
          <span className="text-xl font-semibold tracking-tight">
            {saved === undefined ? '—' : saved.mode === 'native' ? addressing[saved.addressing].label : modes[saved.mode].label}
          </span>
        }
      >
        {saved === undefined
          ? tr('Reading the settings…')
          : saved.mode === 'native'
            ? addressing[saved.addressing].hint
            : modes[saved.mode].hint}
      </AnswerCell>
    </Answer>
  );
}

/** "Why?" under a choice that isn't a Field: the mechanism and the UCI options, folded. */
function ChoiceWhy({ lead, why }: { lead: string; why: ReactNode }): ReactElement {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-muted-foreground">
        {lead}{' '}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => {
            setOpen((o) => !o);
          }}
          className="inline-flex cursor-pointer items-center gap-0.5 rounded-sm font-medium link"
        >
          {tr('Why?')}
          <ChevronDownIcon className={cn('size-3 transition-transform duration-fast', open && 'rotate-180')} />
        </button>
      </p>
      <div id={panel} hidden={!open} className="max-w-prose rounded-md bg-muted px-3 py-2 text-xs text-foreground">
        {why}
      </div>
    </div>
  );
}

export function Ipv6Page(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadIpv6);
  const [edit, setEdit] = useState<Ipv6Form>();
  const onApplied = useCallback(() => {
    setEdit(undefined);
    reload();
  }, [reload]);
  const { state, apply } = useApply(onApplied);
  const form = edit ?? data?.form;
  const set = <K extends keyof Ipv6Form>(key: K, value: Ipv6Form[K]): void => {
    setEdit((current) => {
      const base = current ?? data?.form;
      return base === undefined ? undefined : { ...base, [key]: value };
    });
  };
  const ulaError =
    form !== undefined && form.ula !== '' && !/^f[cd][0-9a-f]{2}:[0-9a-f:]+\/(4[89]|5\d|6[0-4])$/i.test(form.ula)
      ? tr('A ULA prefix like fd12:3456:789a::/48.')
      : undefined;
  const dirty = edit !== undefined && JSON.stringify(edit) !== JSON.stringify(data?.form);
  const modeWhy = explain(
    tr(
      'Native mode requests a prefix from your provider using DHCPv6-PD and assigns addresses locally. Pass-through mode relays router advertisements, DHCPv6 and neighbour discovery between the WAN and LAN.',
    ),
    ['network.wan6.disabled', 'dhcp.lan.ra', 'dhcp.lan.dhcpv6', 'dhcp.lan.ndp', 'dhcp.wan6'],
  );

  return (
    <>
      <PageHeader title="IPv6" description={tr('Configure your IPv6 connection and how devices receive their addresses.')} />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        <Ipv6Answer saved={data?.form} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || form === undefined || data === undefined ? (
          <FormSkeleton />
        ) : (
          <Card>
            <CardHeading
              title={tr('IPv6 settings')}
              description={tr('Choose which IPv6 settings to request from your provider and share with your devices.')}
            />
            <CardContent className="flex flex-col">
              <div className="flex flex-col gap-3 pb-5">
                <ChoiceCards
                  label={tr('IPv6 mode')}
                  columns={3}
                  value={form.mode}
                  options={(Object.keys(modes) as Mode[]).map((m) => ({ value: m, label: modes[m].label, hint: modes[m].hint }))}
                  onChange={(m) => {
                    set('mode', m);
                  }}
                />
                <ChoiceWhy lead={tr('What each mode sets up.')} why={modeWhy.why} />
              </div>
              {form.mode === 'native' && (
                <div className="divide-y border-t">
                  <Field
                    id="v6-addr"
                    label={tr('Device addresses')}
                    {...explain(
                      tr(
                        '{0} With SLAAC, devices generate addresses from router advertisements. With DHCPv6, they request addresses from the router.',
                        addressing[form.addressing].hint,
                      ),
                      ['dhcp.lan.ra_slaac', 'dhcp.lan.dhcpv6', 'dhcp.lan.ra_flags'],
                    )}
                  >
                    <Select
                      value={form.addressing}
                      onValueChange={(v) => {
                        set('addressing', v as Addressing);
                      }}
                    >
                      <SelectTrigger id="v6-addr">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(addressing).map(([k, a]) => (
                          <SelectItem key={k} value={k}>
                            {a.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
              )}
              {form.mode !== 'off' && (
                <MoreSettings
                  summary={[
                    form.mode === 'native' && form.gateway !== '0'
                      ? tr('Gateway: {0}', form.gateway === '1' ? tr('Any valid prefix') : tr('Always advertise'))
                      : undefined,
                    form.ula === '' ? tr('Local prefix: none') : tr('Local prefix {0}', form.ula),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                >
                  {form.mode === 'native' && (
                    <>
                      <Field
                        id="v6-gateway"
                        label={tr('Advertise an IPv6 gateway')}
                        {...explain(
                          tr(
                            'Start with automatic detection. If devices lose IPv6 when your provider renews your prefix, try “Any valid prefix”. This includes local prefixes. Both overrides can leave devices using an offline gateway.',
                          ),
                          ['dhcp.lan.ra_default'],
                        )}
                      >
                        <Select
                          value={form.gateway}
                          onValueChange={(value) => {
                            set('gateway', value as Ipv6Form['gateway']);
                          }}
                        >
                          <SelectTrigger id="v6-gateway">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="0">{tr('Automatic detection')}</SelectItem>
                            <SelectItem value="1">{tr('Any valid prefix')}</SelectItem>
                            <SelectItem value="2">{tr('Always advertise')}</SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field
                        id="v6-interval"
                        label={tr('Router advertisement interval')}
                        {...explain(
                          tr('Shorter intervals help devices reconnect sooner after the provider renews your IPv6 prefix.'),
                          ['dhcp.lan.ra_mininterval', 'dhcp.lan.ra_maxinterval'],
                        )}
                      >
                        <Select
                          value={form.interval}
                          onValueChange={(value) => {
                            set('interval', value as Ipv6Form['interval']);
                          }}
                        >
                          <SelectTrigger id="v6-interval">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {data.form.interval === 'custom' && (
                              <SelectItem value="custom">{tr('Keep current timing')}</SelectItem>
                            )}
                            <SelectItem value="fast">{tr('20 to 60 seconds')}</SelectItem>
                            <SelectItem value="standard">{tr('200 to 600 seconds')}</SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                    </>
                  )}
                  <Field
                    id="v6-ula"
                    label={tr('Local prefix (ULA)')}
                    {...explain(
                      tr(
                        "Private IPv6 addresses that keep working if your provider's prefix changes. They work only inside your network.",
                      ),
                      ['network.globals.ula_prefix'],
                    )}
                    error={ulaError}
                  >
                    <Input
                      id="v6-ula"
                      className="font-mono"
                      value={form.ula}
                      aria-invalid={ulaError !== undefined}
                      onChange={(e) => {
                        set('ula', e.target.value.trim());
                      }}
                    />
                  </Field>
                </MoreSettings>
              )}
            </CardContent>
          </Card>
        )}
      </div>
      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={ulaError !== undefined}
        onSave={() => {
          if (form !== undefined && data !== undefined) void apply(toChanges(form, data));
        }}
        onRevert={() => {
          setEdit(undefined);
        }}
      />
    </>
  );
}
