import { tr, trNodes } from '@/lib/i18n';
import { Globe2Icon, PlusIcon, RefreshCwIcon, ShieldCheckIcon, Trash2Icon } from 'lucide-react';
import { type ReactElement, useCallback, useState } from 'react';
import { z } from 'zod';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import type { Change } from '@/lib/api/uci';
import { call } from '@/lib/ubus';

const servicesReply = z.object({
  services: z.array(z.record(z.string(), z.union([z.string(), z.boolean(), z.number(), z.array(z.string())]))),
});
type Service = z.output<typeof servicesReply>['services'][number];

async function loadServices(): Promise<Service[]> {
  return (await call('milkflint.dynamic_dns', 'get', {}, servicesReply)).services;
}

type Provider = 'cloudflare.com-v4' | 'cloudflare.com-v6' | 'duckdns.org' | 'no-ip.com' | 'dynv6.com' | 'dyndns.org' | 'custom';

interface ServiceForm {
  name: string;
  provider: Provider;
  providerId: string;
  domain: string;
  username: string;
  password: string;
  passwordSet: boolean;
  clearPassword: boolean;
  interface: string;
  ipv6: boolean;
  enabled: boolean;
  detect: 'network' | 'web';
  checkMinutes: string;
  forceHours: string;
}

const blank: ServiceForm = {
  name: 'myddns',
  provider: 'cloudflare.com-v4',
  providerId: '',
  domain: '',
  username: '',
  password: '',
  passwordSet: false,
  clearPassword: false,
  interface: 'wan',
  ipv6: false,
  enabled: false,
  detect: 'network',
  checkMinutes: '10',
  forceHours: '72',
};

function value(s: Service, key: string, fallback = ''): string {
  const v = s[key];
  return typeof v === 'string' ? v : fallback;
}

function readForm(s: Service): ServiceForm {
  const provider = value(s, 'service_name', blank.provider);
  const known: Provider[] = ['cloudflare.com-v4', 'cloudflare.com-v6', 'duckdns.org', 'no-ip.com', 'dynv6.com', 'dyndns.org'];
  return {
    ...blank,
    name: value(s, '.name', 'myddns'),
    provider: known.includes(provider as Provider) ? (provider as Provider) : 'custom',
    providerId: known.includes(provider as Provider) ? '' : provider,
    domain: value(s, 'domain'),
    username: value(s, 'username'),
    passwordSet: s['password_set'] === true,
    interface: value(s, 'interface', 'wan'),
    ipv6: value(s, 'use_ipv6') === '1',
    enabled: value(s, 'enabled') === '1',
    detect: value(s, 'ip_source', 'network') === 'web' ? 'web' : 'network',
    checkMinutes: value(s, 'check_interval', '10'),
    forceHours: value(s, 'force_interval', '72'),
  };
}

function changes(f: ServiceForm, existing: boolean): Change[] {
  const name = f.name.trim();
  const values: Record<string, string> = {
    enabled: f.enabled ? '1' : '0',
    service_name:
      f.provider === 'custom'
        ? f.providerId.trim()
        : f.provider === 'cloudflare.com-v4' && f.ipv6
          ? 'cloudflare.com-v6'
          : f.provider === 'cloudflare.com-v6' && !f.ipv6
            ? 'cloudflare.com-v4'
            : f.provider,
    domain: f.domain.trim(),
    lookup_host: f.domain.trim().replace(/^@/, '').replace('@', '.'),
    interface: f.ipv6 ? 'wan6' : f.interface,
    use_ipv6: f.ipv6 ? '1' : '0',
    ip_source: f.detect,
    ip_network: f.ipv6 ? 'wan6' : f.interface,
    use_https: '1',
    use_syslog: '2',
    use_logfile: '1',
    check_interval: f.checkMinutes,
    check_unit: 'minutes',
    force_interval: f.forceHours,
    force_unit: 'hours',
    retry_interval: '60',
    retry_unit: 'seconds',
  };
  values['username'] = f.username.trim();
  if (f.password !== '') values['password'] = f.password;
  else if (f.clearPassword) values['password'] = '';
  return [
    existing
      ? { op: 'set', config: 'ddns', section: name, values }
      : { op: 'add', config: 'ddns', type: 'service', name, values },
  ];
}

function valid(f: ServiceForm, existing: boolean, duplicate: boolean): string | undefined {
  if (!/^[A-Za-z0-9_]{1,24}$/.test(f.name.trim())) return tr('Use 1–24 letters, numbers, or underscores for the service name.');
  if (!existing && ['global', 'globals'].includes(f.name.trim()))
    return tr('The names global and globals are reserved. Choose another service name.');
  if (!existing && duplicate) return tr('That service name is already in use. Choose another name.');
  if (f.provider === 'custom' && !/^[a-z0-9.-]+$/.test(f.providerId.trim()))
    return tr('Enter the installed provider ID using letters, numbers, dots, or hyphens.');
  if (f.domain.trim() === '' || !f.domain.includes('.')) return tr('Enter the hostname you registered with your provider.');
  if (f.enabled && f.password.trim() === '' && (!f.passwordSet || f.clearPassword))
    return tr('Add a provider token or password before enabling automatic updates.');
  if (f.enabled && f.provider !== 'duckdns.org' && f.username.trim() === '')
    return tr('Enter the username or authorization value required by this provider.');
  if (!/^[0-9]+$/.test(f.checkMinutes) || Number(f.checkMinutes) < 5 || Number(f.checkMinutes) > 1440)
    return tr('Check interval must be 5 to 1440 minutes.');
  if (!/^[0-9]+$/.test(f.forceHours) || Number(f.forceHours) < 1 || Number(f.forceHours) > 8760)
    return tr('Refresh interval must be 1 to 8760 hours.');
  return undefined;
}

function enabled(s: Service): boolean {
  return value(s, 'enabled') === '1';
}

export function DynamicDnsPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadServices);
  const [edit, setEdit] = useState<ServiceForm>();
  const [editingExisting, setEditingExisting] = useState(false);
  const [remove, setRemove] = useState<string>();
  const [message, setMessage] = useState<string>();
  const applied = useCallback(() => {
    setEdit(undefined);
    setMessage(undefined);
    reload();
  }, [reload]);
  const { state, apply } = useApply(applied);
  const form = edit ?? blank;
  const existing = editingExisting;
  const original = existing ? data?.find((s) => value(s, '.name') === form.name) : undefined;
  const unchanged = original !== undefined && JSON.stringify(form) === JSON.stringify(readForm(original));
  const duplicate = data?.some((s) => value(s, '.name') === form.name.trim()) ?? false;
  const issue = edit === undefined ? undefined : valid(form, existing, duplicate);
  const set = <K extends keyof ServiceForm>(key: K, v: ServiceForm[K]): void => {
    setEdit((current) => ({ ...(current ?? blank), [key]: v }));
  };

  const save = (): void => {
    if (edit === undefined || unchanged || issue !== undefined) return;
    void apply(changes(form, existing));
  };

  const deleteService = (name: string): void => {
    setMessage(undefined);
    void apply([{ op: 'delete', config: 'ddns', section: name }]);
  };

  const nextName = (): string => {
    let n = 1;
    while (data?.some((s) => value(s, '.name') === `ddns_${String(n)}`) ?? false) n++;
    return `ddns_${String(n)}`;
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={tr('Dynamic DNS')}
        description={tr('Keep a hostname up to date when your public IP address changes.')}
        actions={
          <Button
            onClick={() => {
              setMessage(undefined);
              setEditingExisting(false);
              setEdit({ ...blank, name: nextName() });
            }}
          >
            <PlusIcon /> {tr('Add service')}
          </Button>
        }
      />
      <ApplyStatus state={state} />
      {message !== undefined && (
        <Alert variant="info">
          <Globe2Icon />
          <AlertTitle>{tr('Dynamic DNS service updated')}</AlertTitle>
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}
      <Note tone="warning" icon={<ShieldCheckIcon />} title={tr('Protect your provider token')}>
        {tr(
          'Use a token that can update only this DNS record. Dynamic DNS points the hostname to your router. Your firewall rules stay the same.',
        )}
      </Note>
      {error !== undefined && data === undefined ? (
        <LoadError error={error} retry={reload} />
      ) : loading || data === undefined ? (
        <FormSkeleton />
      ) : (
        <>
          <Card>
            <CardHeading
              title={tr('Configured services')}
              description={tr('Create a separate service for each hostname and IP version.')}
            />
            <CardContent className="flex flex-col gap-3">
              {data.length === 0 ? (
                <p className="text-sm text-muted-foreground">{tr('No Dynamic DNS service is configured yet.')}</p>
              ) : (
                data.map((s) => {
                  const name = value(s, '.name');
                  return (
                    <div key={name} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="font-medium">{value(s, 'domain', name)}</span>
                        <span className="text-xs text-muted-foreground">
                          {value(s, 'service_name', tr('Provider not set'))} · {value(s, 'use_ipv6') === '1' ? 'IPv6' : 'IPv4'} ·{' '}
                          {enabled(s) ? tr('Enabled') : tr('Paused')}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setMessage(undefined);
                            setEditingExisting(true);
                            setEdit(readForm(s));
                          }}
                        >
                          {tr('Edit')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={tr('Remove {0}', value(s, 'domain', name))}
                          onClick={() => {
                            setRemove(name);
                          }}
                        >
                          <Trash2Icon />
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
          {edit !== undefined && (
            <Card>
              <CardHeading
                title={existing ? tr('Edit {0}', form.name) : tr('Add Dynamic DNS service')}
                description={tr('The router never sends saved tokens back to this page.')}
              />
              <CardContent className="flex flex-col">
                <Field id="ddns-name" label={tr('Service name')} hint={tr('Choose a different name for each service.')}>
                  <Input
                    id="ddns-name"
                    value={form.name}
                    disabled={existing}
                    onChange={(e) => {
                      set('name', e.target.value);
                    }}
                  />
                </Field>
                <Field
                  id="ddns-provider"
                  label={tr('Provider')}
                  hint={tr('Choose the provider whose update protocol matches your account.')}
                >
                  <Select
                    value={form.provider.startsWith('cloudflare.com-') ? 'cloudflare' : form.provider}
                    onValueChange={(v) => {
                      set(
                        'provider',
                        v === 'cloudflare' ? (form.ipv6 ? 'cloudflare.com-v6' : 'cloudflare.com-v4') : (v as Provider),
                      );
                    }}
                  >
                    <SelectTrigger id="ddns-provider">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cloudflare">Cloudflare</SelectItem>
                      <SelectItem value="duckdns.org">DuckDNS</SelectItem>
                      <SelectItem value="no-ip.com">No-IP</SelectItem>
                      <SelectItem value="dynv6.com">Dynv6</SelectItem>
                      <SelectItem value="dyndns.org">DynDNS</SelectItem>
                      <SelectItem value="custom">{tr('Other installed provider')}</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                {form.provider === 'custom' && (
                  <Field
                    id="ddns-custom-provider"
                    label={tr('Provider ID')}
                    hint={tr('The service ID from the ddns-scripts provider list on this router.')}
                  >
                    <Input
                      id="ddns-custom-provider"
                      value={form.providerId}
                      onChange={(e) => {
                        set('providerId', e.target.value);
                      }}
                    />
                  </Field>
                )}
                <Field
                  id="ddns-domain"
                  label={tr('Hostname')}
                  hint={
                    form.provider.startsWith('cloudflare.com-')
                      ? tr('Enter host@zone, such as router@example.net. Use @example.net for the zone apex.')
                      : tr('The fully qualified DNS record to update, such as router.example.net.')
                  }
                >
                  <Input
                    id="ddns-domain"
                    autoComplete="off"
                    value={form.domain}
                    onChange={(e) => {
                      set('domain', e.target.value);
                    }}
                  />
                </Field>
                <Field
                  id="ddns-username"
                  label={form.provider.startsWith('cloudflare.com-') ? tr('Cloudflare authorization') : tr('Username')}
                  hint={
                    form.provider.startsWith('cloudflare.com-')
                      ? tr(
                          'For an API token, enter Bearer. For the legacy Global API Key, enter the Cloudflare account email. The hostname field uses host@zone format.',
                        )
                      : form.provider === 'duckdns.org'
                        ? tr('For DuckDNS, enter the token in the password field. You can leave the username blank.')
                        : tr('The account name required by this provider.')
                  }
                >
                  <Input
                    id="ddns-username"
                    autoComplete="username"
                    value={form.username}
                    onChange={(e) => {
                      set('username', e.target.value);
                    }}
                  />
                </Field>
                <Field
                  id="ddns-password"
                  label={form.passwordSet ? tr('Replace provider token') : tr('Provider token or password')}
                  hint={
                    form.passwordSet
                      ? tr('Leave this blank to keep the saved password or token. Enter a new one to replace it.')
                      : tr('Use a token with permission to update only the required DNS record.')
                  }
                  why={tr('The router saves your password or token in its Dynamic DNS settings.')}
                >
                  <div className="flex flex-col gap-2">
                    <Input
                      id="ddns-password"
                      type="password"
                      autoComplete="new-password"
                      value={form.password}
                      onChange={(e) => {
                        set('password', e.target.value);
                        if (e.target.value !== '') set('clearPassword', false);
                      }}
                    />
                    {form.passwordSet && (
                      <div className="flex items-center gap-2 text-sm">
                        <Switch
                          aria-label={tr('Remove the saved credential')}
                          checked={form.clearPassword}
                          onCheckedChange={(v) => {
                            set('clearPassword', v);
                          }}
                        />
                        <span>{tr('Remove the saved credential')}</span>
                      </div>
                    )}
                  </div>
                </Field>
                <Field
                  id="ddns-interface"
                  label={tr('Internet interface')}
                  hint={tr('Choose the connection you want to monitor.')}
                >
                  <Select
                    value={form.ipv6 ? 'wan6' : form.interface}
                    onValueChange={(v) => {
                      set('interface', v);
                      set('ipv6', v === 'wan6');
                    }}
                  >
                    <SelectTrigger id="ddns-interface">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="wan">WAN (IPv4)</SelectItem>
                      <SelectItem value="wan6">WAN6 (IPv6)</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field
                  id="ddns-ipv6"
                  label={tr('Address family')}
                  hint={tr(
                    'IPv4 and IPv6 updates are separate services at the DNS provider. Cloudflare switches to the matching update script automatically.',
                  )}
                >
                  <Select
                    value={form.ipv6 ? '6' : '4'}
                    onValueChange={(v) => {
                      const ipv6 = v === '6';
                      set('ipv6', ipv6);
                      set('interface', ipv6 ? 'wan6' : 'wan');
                      if (form.provider.startsWith('cloudflare.com-')) {
                        set('provider', ipv6 ? 'cloudflare.com-v6' : 'cloudflare.com-v4');
                      }
                    }}
                  >
                    <SelectTrigger id="ddns-ipv6">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="4">IPv4</SelectItem>
                      <SelectItem value="6">IPv6</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field
                  id="ddns-detection"
                  label={tr('Address detection')}
                  hint={tr(
                    'Use the WAN address if it’s public. If another router assigns a private address, use an HTTPS service to find your public IP.',
                  )}
                >
                  <Select
                    value={form.detect}
                    onValueChange={(v) => {
                      set('detect', v as ServiceForm['detect']);
                    }}
                  >
                    <SelectTrigger id="ddns-detection">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="network">{tr('Router interface')}</SelectItem>
                      <SelectItem value="web">{tr('Public address check')}</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field
                  id="ddns-check"
                  label={tr('Check interval')}
                  hint={tr('How often to check whether the public address changed. At least five minutes.')}
                >
                  <Input
                    id="ddns-check"
                    inputMode="numeric"
                    value={form.checkMinutes}
                    onChange={(e) => {
                      set('checkMinutes', e.target.value);
                    }}
                  />
                </Field>
                <Field
                  id="ddns-force"
                  label={tr('Refresh interval')}
                  hint={tr('Send a refresh even when the address has not changed, so the provider does not expire the record.')}
                >
                  <Input
                    id="ddns-force"
                    inputMode="numeric"
                    value={form.forceHours}
                    onChange={(e) => {
                      set('forceHours', e.target.value);
                    }}
                  />
                </Field>
                <Field
                  id="ddns-enabled"
                  label={tr('Run automatically')}
                  hint={tr(
                    'Start updates when the router detects an internet address change and keep checking in the background.',
                  )}
                >
                  <Switch
                    id="ddns-enabled"
                    checked={form.enabled}
                    onCheckedChange={(v) => {
                      set('enabled', v);
                    }}
                  />
                </Field>
                {issue !== undefined && (
                  <p role="alert" className="py-2 text-sm text-destructive">
                    {issue}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 pt-3">
                  <Button onClick={save} disabled={unchanged || issue !== undefined || state.phase === 'applying'}>
                    <RefreshCwIcon /> {tr('Save service')}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={state.phase === 'applying'}
                    onClick={() => {
                      setEdit(undefined);
                    }}
                  >
                    {tr('Cancel')}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}
      {remove !== undefined && (
        <Alert variant="destructive">
          <Trash2Icon />
          <AlertTitle>{trNodes('Remove {0}?', remove)}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {tr('This stops updates for the hostname and removes the saved provider credential.')}
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                deleteService(remove);
                setRemove(undefined);
              }}
            >
              {tr('Remove service')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setRemove(undefined);
              }}
            >
              {tr('Keep it')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
