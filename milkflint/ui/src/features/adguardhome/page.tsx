// The router manages DNS routing and the service. Filter lists and
// per-device rules are shared with the Content filtering page.
import { tr, trNodes } from '@/lib/i18n';
import {
  ChevronRightIcon,
  ExternalLinkIcon,
  InfoIcon,
  LoaderCircleIcon,
  PackageIcon,
  TriangleAlertIcon,
  WrenchIcon,
} from 'lucide-react';
import { type ReactElement, type ReactNode, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { PackageUpdatesCard } from '@/components/package-updates-card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { ApplyState } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import { versionLabel } from '@/lib/apk-version';
import { getConfig, type Section, str } from '@/lib/api/uci';
import { formatBytes, formatNumber } from '@/lib/format';
import { href } from '@/lib/router';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/utils';
import { homeDhcp, readDeviceDns } from '../dns/device-dns';
import { SERVER } from '../remote-access/sections';
import { InsightsCard } from './insights';
import { guestLabels, isGuestNetwork } from '../wifi-guest/guest';
import {
  type AdGuardStatus,
  enableAdGuard,
  enableRouterLogin,
  getAdGuardStatus,
  openAdGuard,
  repairAdGuard,
  setCredentials,
  setFallback,
  setupAdGuard,
} from './api';
import {
  adGuardOpenTarget,
  blockedShare,
  type Credentials,
  describeState,
  networkRows,
  type Tone,
  validateCredentials,
} from './model';

interface Around {
  /** Devices on the home network are told to use another DNS server (the DNS page). */
  ownServer: boolean;
  /** Remote access's devices may open the router's pages (its zone accepts input). */
  remoteAdmin: boolean | undefined;
  guestLabel: (zone: string) => string | undefined;
}

async function loadAround(): Promise<Around> {
  const [dhcp, firewall, milkflint] = await Promise.all([
    getConfig('dhcp'),
    getConfig('firewall'),
    getConfig('milkflint').catch((): Section[] => []),
  ]);
  const zone = firewall.find((s) => s['.type'] === 'zone' && str(s, 'name') === SERVER);
  const labels = guestLabels(milkflint);
  return {
    ownServer: readDeviceDns(homeDhcp(dhcp)).own,
    remoteAdmin: zone === undefined ? undefined : str(zone, 'input') === 'ACCEPT',
    guestLabel: (z) => (isGuestNetwork(z) ? labels[z] : undefined),
  };
}

type Busy = { what: string } | undefined;

const link = 'link font-medium underline-offset-4';

function Problem({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }): ReactElement {
  return (
    <Alert variant="warning">
      <TriangleAlertIcon />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <div>{children}</div>
        {action}
      </AlertDescription>
    </Alert>
  );
}

const BADGE: Record<Tone, 'success' | 'warning' | 'info' | 'secondary'> = {
  success: 'success',
  warning: 'warning',
  info: 'info',
  muted: 'secondary',
};

function Stat({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate text-base font-semibold tabular">{children}</dd>
    </div>
  );
}

function RouterPasswordNote(): ReactElement | null {
  const session = useSession();
  if (session.status !== 'authenticated' || session.adminPassword === 'set') return null;
  const old = session.adminPassword === 'old-default';
  return (
    <Alert variant="warning">
      <TriangleAlertIcon />
      <AlertTitle>
        {old ? tr('Your router still uses the default password') : tr('Your router has no admin password yet')}
      </AlertTitle>
      <AlertDescription>
        {trNodes(
          'Anyone who can sign in here can open AdGuard Home too. {0} on {1}.',
          old ? tr('Change it') : tr('Set one'),
          <a href={href('admin-password')} className={link}>
            {tr('Router access')}
          </a>,
        )}
      </AlertDescription>
    </Alert>
  );
}

function CredentialsForm({
  initialUser,
  submitLabel,
  busy,
  onSubmit,
}: {
  initialUser: string;
  submitLabel: string;
  busy: boolean;
  onSubmit: (c: Credentials) => void;
}): ReactElement {
  const [c, setC] = useState<Credentials>({ user: initialUser, password: '', again: '' });
  const [tried, setTried] = useState(false);
  const errors = validateCredentials(c);
  const show = (k: keyof Credentials): string | undefined => (tried || (k === 'again' && c.again !== '') ? errors[k] : undefined);
  const set = (k: keyof Credentials, v: string): void => {
    setC({ ...c, [k]: v });
  };
  return (
    <form
      className="divide-y"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        setTried(true);
        if (Object.keys(errors).length === 0) onSubmit(c);
      }}
    >
      <Field id="agh-user" label={tr('User name')} error={show('user')}>
        <Input
          id="agh-user"
          autoComplete="username"
          spellCheck={false}
          value={c.user}
          onChange={(e) => {
            set('user', e.target.value.trim());
          }}
        />
      </Field>
      <Field id="agh-password" label={tr('Password')} hint={tr('At least 8 characters.')} error={show('password')}>
        <Input
          id="agh-password"
          type="password"
          autoComplete="new-password"
          value={c.password}
          onChange={(e) => {
            set('password', e.target.value);
          }}
        />
      </Field>
      <Field id="agh-again" label={tr('Password again')} error={show('again')}>
        <Input
          id="agh-again"
          type="password"
          autoComplete="new-password"
          value={c.again}
          onChange={(e) => {
            set('again', e.target.value);
          }}
        />
      </Field>
      <div className="flex justify-end pt-3">
        <Button type="submit" disabled={busy}>
          {busy && <LoaderCircleIcon className="animate-spin" />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** What devices' lookups do while it's down, once it has started: fail (the default) or answered unfiltered. */
function FallbackCard({
  s,
  busy,
  run,
}: {
  s: AdGuardStatus;
  busy: Busy;
  run: (what: string, fn: () => Promise<unknown>, done?: string) => void;
}): ReactElement {
  const on = s.fallback === true;
  return (
    <Card>
      <CardHeading
        title={tr('If AdGuard Home stops responding')}
        description={tr(
          'Choose how the router handles DNS if AdGuard Home stops responding. During startup, the router answers DNS requests without filtering.',
        )}
        action={
          <Switch
            aria-label={tr('Allow unfiltered DNS')}
            checked={on}
            disabled={busy !== undefined}
            onCheckedChange={(v) => {
              run(
                'fallback',
                () => setFallback(v),
                v
                  ? tr('The router will answer DNS requests without filtering during outages.')
                  : tr('The router will block DNS requests during outages.'),
              );
            }}
          />
        }
      />
      <CardContent className="border-t pt-4">
        <p className="max-w-prose text-sm">
          {on ? (
            <>
              <span className="font-medium">{tr('Allow unfiltered DNS during outages.')}</span>{' '}
              {tr(
                'Devices can still look up websites during an outage. AdGuard Home will resume filtering when it responds again.',
              )}
            </>
          ) : (
            <>
              <span className="font-medium">{tr('Block DNS during outages.')}</span>{' '}
              {tr(
                'Devices may be unable to open new websites until AdGuard Home responds. If the service stops, the router tries to restart it every 30 seconds.',
              )}
            </>
          )}
        </p>
      </CardContent>
    </Card>
  );
}

/** Sign-in mode and password: use MilkFlint's router login (default) or a separate user name and password. */
function SignInCard({
  s,
  busy,
  run,
}: {
  s: AdGuardStatus;
  busy: Busy;
  run: (what: string, fn: () => Promise<unknown>, done?: string) => void;
}): ReactElement {
  const routerLogin = s.router_login === true;
  const [wantSeparate, setWantSeparate] = useState(false);
  if (!routerLogin && wantSeparate) setWantSeparate(false);
  const switchOn = routerLogin && !wantSeparate;
  const showForm = !switchOn;
  return (
    <Card>
      <CardHeading title={tr('Sign-in')} description={tr('Manage access to the AdGuard Home interface.')} />
      <CardContent className="flex flex-col gap-4 border-t pt-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <Label htmlFor="agh-router-login">{tr('Use router login')}</Label>
            <p className="max-w-prose text-xs text-muted-foreground">
              {switchOn
                ? tr(
                    'Your router login gives you access to AdGuard Home for an hour. Signing out of the router ends both sessions. Direct sign-in to AdGuard Home is disabled.',
                  )
                : routerLogin
                  ? tr('Router login stays active until you save a separate user name and password.')
                  : tr('Open AdGuard Home here without a separate password. This disables direct sign-in to AdGuard Home.')}
            </p>
          </div>
          <Switch
            id="agh-router-login"
            checked={switchOn}
            disabled={busy !== undefined}
            onCheckedChange={(v) => {
              if (!v) {
                setWantSeparate(true);
              } else if (routerLogin) {
                setWantSeparate(false);
              } else {
                run('router_login', enableRouterLogin, tr('You can now open AdGuard Home here with your router login.'));
              }
            }}
          />
        </div>
        {!showForm ? (
          <RouterPasswordNote />
        ) : (
          <div className="flex flex-col gap-3 border-t pt-4">
            <p className="max-w-prose text-sm text-muted-foreground">
              {routerLogin
                ? tr(
                    'Set a separate user name and password for AdGuard Home and connected apps. Saving turns off router login and restarts the service. DNS requests are unfiltered during the restart.',
                  )
                : tr(
                    'Change the credentials for AdGuard Home and connected apps. Saving restarts the service. DNS requests are unfiltered during the restart.',
                  )}
            </p>
            <CredentialsForm
              key={s.user ?? ''}
              initialUser={s.user ?? 'admin'}
              submitLabel={routerLogin ? tr('Use this password') : tr('Save')}
              busy={busy !== undefined}
              onSubmit={(c) => {
                run(
                  'credentials',
                  () => setCredentials(c.user, c.password),
                  tr('Use your new password to sign in to AdGuard Home.'),
                );
              }}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SetupSection({
  defaultRouterLogin,
  busy,
  run,
}: {
  defaultRouterLogin: boolean;
  busy: Busy;
  run: (what: string, fn: () => Promise<unknown>, done?: string) => void;
}): ReactElement {
  const [routerLogin, setRouterLogin] = useState(defaultRouterLogin);
  const doneNote = tr('AdGuard Home is starting. Choose your rules under Content filtering.');
  return (
    <div className="flex flex-col gap-4 border-t px-5 pt-4 pb-5">
      <p className="max-w-prose text-sm">
        {tr(
          'AdGuard Home handles DNS requests. Choose rules under Content filtering or add lists in AdGuard Home. If the service stops responding, the router blocks DNS requests by default. After setup you can allow unfiltered DNS during outages.',
        )}
      </p>
      <div className="flex items-start justify-between gap-4 border-t pt-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Label htmlFor="agh-setup-router-login">{tr('Use router login')}</Label>
          <p className="max-w-prose text-xs text-muted-foreground">
            {routerLogin
              ? tr('Open AdGuard Home from this page with your router login. Direct sign-in to AdGuard Home is disabled.')
              : tr('Set a separate user name and password for AdGuard Home’s web interface and third-party apps.')}
          </p>
        </div>
        <Switch
          id="agh-setup-router-login"
          checked={routerLogin}
          disabled={busy !== undefined}
          onCheckedChange={setRouterLogin}
        />
      </div>
      {routerLogin ? (
        <>
          <RouterPasswordNote />
          <div className="flex justify-end">
            <Button
              disabled={busy !== undefined}
              onClick={() => {
                run('setup', () => setupAdGuard({ routerLogin: true }), doneNote);
              }}
            >
              {busy?.what === 'setup' && <LoaderCircleIcon className="animate-spin" />}
              {tr('Turn on AdGuard Home')}
            </Button>
          </div>
        </>
      ) : (
        <div className="border-t">
          <CredentialsForm
            initialUser="admin"
            submitLabel={tr('Turn on AdGuard Home')}
            busy={busy !== undefined}
            onSubmit={(c) => {
              run('setup', () => setupAdGuard({ routerLogin: false, user: c.user, password: c.password }), doneNote);
            }}
          />
        </div>
      )}
    </div>
  );
}

/** What it's doing now, in one line over the state's sentence. */
function headline(s: AdGuardStatus): string {
  if (s.mode === 'ap') return tr('Not used in access point mode');
  if (s.configured !== true) return tr('Not set up yet');
  if (s.enabled !== true) return tr('Lookups aren’t filtered');
  const share = blockedShare(s.stats);
  switch (s.state ?? 'starting') {
    case 'active':
      return share === undefined ? tr('Filtering your devices’ lookups') : tr('Blocking {0} of lookups', share);
    case 'starting':
      return tr('Starting up');
    case 'fallback':
      return tr('Not filtering right now');
    case 'blocking':
      return tr('Your devices’ lookups are failing');
    case 'off':
      return tr('Lookups aren’t filtered');
  }
}

function Answer({
  s,
  around,
  busy,
  run,
}: {
  s: AdGuardStatus;
  around: Around | undefined;
  busy: Busy;
  run: (what: string, fn: () => Promise<unknown>, done?: string) => void;
}): ReactElement {
  const state = describeState(s);
  const ap = s.mode === 'ap';
  const on = s.enabled === true;
  const configured = s.configured === true;
  const share = blockedShare(s.stats);
  const stats = s.stats ?? undefined;
  const routerLogin = s.router_login === true;
  const target = s.url === undefined ? undefined : adGuardOpenTarget(s.url, window.location.hostname);
  // this page opened at another address than AdGuard Home's (Remote access's, IPv6): where it should be instead
  const offHost = routerLogin && target !== undefined && !target.sameHost && target.host !== '' ? target.host : undefined;
  const openWithRouterLogin = (): void => {
    if (target === undefined) return;
    // Open the tab synchronously inside the click so browsers don't block it as a popup.
    const tab = window.open('', '_blank');
    if (tab !== null) tab.opener = null;
    run('open', async () => {
      try {
        await openAdGuard();
        if (tab !== null) tab.location.replace(target.url);
        else window.location.assign(target.url);
      } catch (err) {
        tab?.close();
        throw err;
      }
    });
  };
  return (
    <Card className="gap-0 py-0">
      <div className="flex flex-col gap-3 p-5">
        <div className="flex items-center justify-between gap-4">
          <Badge variant={BADGE[state.tone]}>{state.label}</Badge>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-tight">{headline(s)}</h2>
          <p className="max-w-prose text-sm text-muted-foreground">{state.text}</p>
        </div>
        {configured && !ap && (
          <Field
            id="adguard-enabled"
            label="AdGuard Home"
            className="py-0"
            {...explain(
              tr(
                'Turn on the DNS service here. Choose what to block under Content filtering. Turning off AdGuard Home pauses filtering but keeps your rules.',
              ),
              ['adguardhome.config.enabled'],
            )}
          >
            <Switch
              id="adguard-enabled"
              aria-label={tr('AdGuard Home on')}
              checked={on}
              disabled={busy !== undefined}
              onCheckedChange={(v) => {
                run('enable', () => enableAdGuard(v));
              }}
            />
          </Field>
        )}
        {configured && !ap && !on && (
          <p className="max-w-prose text-sm">
            {tr(
              'AdGuard Home will start with your saved filters. The router answers DNS queries without filtering until the service is ready.',
            )}
          </p>
        )}
      </div>
      {configured && !ap && on && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t px-5 py-4 sm:grid-cols-4">
          <Stat label={tr('Lookups, last {0} hours', String(stats?.hours ?? 24))}>
            {stats === undefined ? '–' : formatNumber(stats.queries)}
          </Stat>
          <Stat label={tr('Blocked')}>
            {stats === undefined ? '–' : `${formatNumber(stats.blocked)}${share === undefined ? '' : ` (${share})`}`}
          </Stat>
          <Stat label={tr('Memory')}>
            {s.memory_kb === null || s.memory_kb === undefined ? '–' : formatBytes(s.memory_kb * 1024)}
          </Stat>
          <Stat label="Version">{versionLabel(s.version)}</Stat>
        </dl>
      )}
      {configured && !ap && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-5 py-4">
          {on && s.running === true ? (
            routerLogin ? (
              offHost !== undefined ? (
                // the sign-in cookie can't reach AdGuard Home from this address: this page at the home address can
                <Button asChild>
                  <a href={`http://${offHost}/${href('adguardhome')}`}>{trNodes('Open this page at {0}', offHost)}</a>
                </Button>
              ) : (
                <Button disabled={busy !== undefined} onClick={openWithRouterLogin}>
                  {busy?.what === 'open' ? <LoaderCircleIcon className="animate-spin" /> : null}
                  {tr('Open AdGuard Home')} <ExternalLinkIcon />
                </Button>
              )
            ) : (
              <Button asChild>
                <a href={s.url} target="_blank" rel="noreferrer">
                  {tr('Open AdGuard Home')} <ExternalLinkIcon />
                </a>
              </Button>
            )
          ) : (
            // nothing answers there while it's off or not running
            <Button disabled>
              {tr('Open AdGuard Home')} <ExternalLinkIcon />
            </Button>
          )}
          <p className="min-w-0 text-sm text-muted-foreground">
            {trNodes(
              around?.remoteAdmin === true
                ? 'Open {0} from your home network or over WireGuard.'
                : 'Open {0} from your home network.',
              <span className="font-mono text-xs whitespace-nowrap text-foreground">{s.url}</span>,
            )}{' '}
            {routerLogin ? (
              <>
                {offHost === undefined
                  ? tr('Use the button above to sign in with your router account.')
                  : trNodes(
                      'To use your router login, sign in at {0} and open AdGuard Home from there.',
                      <span className="font-mono text-xs text-foreground">http://{offHost}/</span>,
                    )}
              </>
            ) : (
              <>{trNodes('Sign in as {0}.', s.user ?? tr('your user'))}</>
            )}
          </p>
        </div>
      )}
      {!configured && !ap && <SetupSection defaultRouterLogin={s.router_login ?? true} busy={busy} run={run} />}
    </Card>
  );
}

export function AdGuardHomePage(): ReactElement {
  const { data: s, error, loading, refresh } = usePoll(getAdGuardStatus, 5000);
  const around = useLoad(loadAround).data;
  const [busy, setBusy] = useState<Busy>();
  const [toast, setToast] = useState<ApplyState>({ phase: 'idle' });

  const run = (what: string, fn: () => Promise<unknown>, done?: string): void => {
    if (busy !== undefined) return;
    setBusy({ what });
    setToast({ phase: 'idle' });
    fn().then(
      () => {
        setBusy(undefined);
        if (done !== undefined) setToast({ phase: 'done', nothingChanged: false, note: done });
        refresh();
      },
      (err: unknown) => {
        setBusy(undefined);
        setToast({ phase: 'failed', message: errorMessage(err) });
        refresh();
      },
    );
  };

  const header = (
    <PageHeader
      title="AdGuard Home"
      description={tr('Manage the DNS service and sign in to AdGuard Home. Choose blocking rules under Content filtering.')}
    />
  );
  if (s === undefined) {
    return (
      <>
        {header}
        {error !== undefined && !loading ? <LoadError error={error} retry={refresh} /> : <FormSkeleton />}
      </>
    );
  }
  if (!s.installed) {
    return (
      <>
        {header}
        <Alert>
          <PackageIcon />
          <AlertTitle>{tr('Not in this firmware')}</AlertTitle>
          <AlertDescription>
            <p>
              {tr(
                'This firmware does not include AdGuard Home. Install a MilkFlint release that includes it, or select a filtering DNS provider on the DNS page.',
              )}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" asChild>
                <a href={href('upgrade')}>
                  {tr('Upgrade')} <ChevronRightIcon />
                </a>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <a href={href('dns')}>
                  {tr('DNS page')} <ChevronRightIcon />
                </a>
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      </>
    );
  }

  const broken = (s.settings ?? []).filter((x) => x.breaks);
  const notes = (s.settings ?? []).filter((x) => !x.breaks);
  const ap = s.mode === 'ap';
  const on = s.enabled === true;
  const rows = networkRows(s.networks, around?.guestLabel ?? (() => undefined));
  const version = /^([0-9][0-9a-z.]*)-r/.exec(s.version ?? '')?.[1];
  const repair = (
    <Button
      size="sm"
      variant="outline"
      className="mt-2 w-fit"
      disabled={busy !== undefined}
      onClick={() => {
        run('repair', repairAdGuard, tr('DNS settings restored. AdGuard Home restarted.'));
      }}
    >
      {trNodes(
        '{0} Restore DNS settings',
        busy?.what === 'repair' ? <LoaderCircleIcon className="animate-spin" /> : <WrenchIcon />,
      )}
    </Button>
  );

  return (
    <>
      {header}
      <div className="flex flex-col gap-4">
        <ApplyStatus state={toast} />
        <Answer s={s} around={around} busy={busy} run={run} />
        {ap && (
          <Alert variant="info">
            <InfoIcon />
            <AlertTitle>{tr('Not used in access point mode')}</AlertTitle>
            <AlertDescription>
              <p>
                {tr(
                  'In access point mode, your main router handles DNS. Set up filtering there or on the DNS server your devices use.',
                )}
              </p>
              <a href={href('mode')} className={`mt-1 inline-flex items-center gap-0.5 ${link}`}>
                {tr('Operating mode')} <ChevronRightIcon className="size-4" />
              </a>
            </AlertDescription>
          </Alert>
        )}
        {!ap && on && s.state === 'fallback' && (
          <Problem
            title={
              s.reason === 'stopped'
                ? tr('AdGuard Home stopped. DNS filtering is off.')
                : tr('AdGuard Home is not responding. DNS filtering is off.')
            }
          >
            {trNodes(
              'The router is answering DNS requests without filtering. Filtering resumes when AdGuard Home responds.{0} See the {1} for details.',
              s.reason === 'stopped' ? tr(' The router retries every five minutes.') : '',
              <a href={href('logs')} className={link}>
                {tr('Logs page')}
              </a>,
            )}
          </Problem>
        )}
        {!ap && on && s.state === 'blocking' && (
          <Problem
            title={
              s.reason === 'stopped'
                ? tr('AdGuard Home stopped. DNS requests are blocked.')
                : tr('AdGuard Home is not responding. DNS requests are blocked.')
            }
          >
            {trNodes(
              'DNS requests are blocked until AdGuard Home responds.{0} To keep DNS working during outages, turn on “Allow unfiltered DNS” below. See the {1} for details.',
              s.reason === 'stopped' ? tr(' The router retries every 30 seconds.') : '',
              <a href={href('logs')} className={link}>
                {tr('Logs page')}
              </a>,
            )}
          </Problem>
        )}
        {!ap && on && broken.length > 0 && (
          <Problem title={tr('AdGuard Home settings are interrupting DNS service')} action={repair}>
            <ul className="mt-1 list-disc pl-4">
              {broken.map((b) => (
                <li key={b.key}>{b.what}</li>
              ))}
            </ul>
          </Problem>
        )}
        {!ap && on && broken.length === 0 && notes.length > 0 && (
          <Alert variant="info">
            <InfoIcon />
            <AlertTitle>{tr('Changed in AdGuard Home')}</AlertTitle>
            <AlertDescription>
              <ul className="mt-1 list-disc pl-4">
                {notes.map((b) => (
                  <li key={b.key}>{b.what}</li>
                ))}
              </ul>
              {repair}
            </AlertDescription>
          </Alert>
        )}
        {!ap && on && around?.ownServer === true && (
          <Problem title={tr('Your devices use another DNS server')}>
            {trNodes(
              'LAN devices use a different DNS server. AdGuard Home only filters requests from guest networks and WireGuard clients. {0}',
              <a href={href('dns')} className={link}>
                {tr('DNS page')}
              </a>,
            )}
          </Problem>
        )}

        {/* what it's seeing: read once a minute, only while it's on and answering */}
        {s.configured === true && !ap && on && s.running === true && <InsightsCard />}

        {s.configured === true && !ap && <FallbackCard s={s} busy={busy} run={run} />}

        {s.configured === true && (
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <SignInCard s={s} busy={busy} run={run} />
            <PackageUpdatesCard packageLabel="AdGuard Home" apkName="adguardhome" version={s.version} />
          </div>
        )}
        {s.configured !== true && !ap && (
          <PackageUpdatesCard packageLabel="AdGuard Home" apkName="adguardhome" version={s.version} />
        )}

        <Card>
          <CardHeading
            title={tr('With the rest of the router')}
            description={tr('Configure DNS forwarding and device identification.')}
          />
          <CardContent className="flex flex-col gap-4">
            <ul className="flex max-w-4xl list-disc flex-col gap-2 pl-4 text-sm text-muted-foreground">
              <li>
                {trNodes(
                  'Devices send DNS requests to the router on port 53. AdGuard Home filters them and forwards allowed requests to the router’s DNS service. Configure upstream servers, caching and DNS rebinding protection on the {0}.',
                  <a href={href('dns')} className={link}>
                    {tr('DNS page')}
                  </a>,
                )}
              </li>
              <li>
                {tr(
                  'The router resolves local names such as printer.lan. To avoid conflicts, define each custom name in one place.',
                )}
              </li>
              <li>
                {trNodes(
                  'AdGuard Home identifies devices by IP address. Reserve an address on the {0} to apply rules to one device, or use a subnet for a whole network.',
                  <a href={href('clients')} className={link}>
                    {tr('Clients page')}
                  </a>,
                )}
              </li>
            </ul>
            {rows.length > 0 && (
              <div className="flex max-w-2xl flex-col border-y">
                {rows.map((r) => (
                  // the subnets wrap rather than being cut short on a phone
                  <div
                    key={r.label}
                    className="flex flex-col gap-0.5 border-b py-2.5 text-sm last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                  >
                    <span className="shrink-0 text-muted-foreground">{r.label}</span>
                    <span className="min-w-0 font-mono text-xs break-all sm:text-right">{r.subnets.join(', ')}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="max-w-4xl text-xs text-muted-foreground">
              {tr(
                'WireGuard clients can open AdGuard Home if they have access to the router settings. Guests and internet users can’t open it.',
              )}
            </p>
          </CardContent>
          <div className="flex flex-col gap-2 border-t px-5 pt-4 text-sm text-muted-foreground">
            <h3 className="font-medium text-foreground">{tr('License')}</h3>
            <p className="max-w-4xl">
              {tr(
                'MilkFlint builds AdGuard Home from source under the GNU General Public License, version 3. AdGuard owns the trademark and does not develop or endorse MilkFlint.',
              )}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <a href={s.licenses?.license} target="_blank" rel="noreferrer" className={link}>
                {tr('License (GPL-3.0)')}
              </a>
              {s.licenses?.notices !== null && s.licenses?.notices !== undefined && s.licenses.notices !== '' && (
                <a href={s.licenses.notices} target="_blank" rel="noreferrer" className={link}>
                  {tr('Third-party notices')}
                </a>
              )}
              {version !== undefined && (
                <a
                  href={`https://github.com/AdguardTeam/AdGuardHome/tree/v${version}`}
                  target="_blank"
                  rel="noreferrer"
                  className={link}
                >
                  {trNodes('Source code (v{0})', version)}
                </a>
              )}
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
