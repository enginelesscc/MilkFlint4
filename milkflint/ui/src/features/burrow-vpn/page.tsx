import {
  LoaderCircleIcon,
  PlugZapIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCwIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UnplugIcon,
} from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { usePoll } from '@/hooks/use-poll';
import { errorMessage } from '@/lib/utils';
import {
  burrowError,
  connectBurrowInstance,
  createBurrowAccount,
  createBurrowInstance,
  deleteBurrowAccount,
  deleteBurrowInstance,
  disconnectBurrowInstance,
  getBurrowAccounts,
  getBurrowInstances,
  getBurrowInstanceSettings,
  getBurrowProviders,
  getBurrowSession,
  loginBurrowAccount,
  logoutBurrowAccount,
  renewBurrowKey,
  renameBurrowAccount,
  rotateBurrowInstance,
  setBurrowInstanceSettings,
  type BurrowAccount,
  type BurrowProvider,
  type BurrowSettings,
} from './api';
import { beginProtonLogin, finishProtonSecondFactor } from './proton-srp';

interface BurrowPageData {
  accounts: BurrowAccount[];
  instances: Awaited<ReturnType<typeof getBurrowInstances>>;
  providers: BurrowProvider[];
  sessions: Record<string, Record<string, unknown>>;
  settings: Record<string, BurrowSettings>;
}

async function loadBurrowPage(): Promise<BurrowPageData> {
  const [accounts, instances, providers] = await Promise.all([getBurrowAccounts(), getBurrowInstances(), getBurrowProviders()]);
  const [sessionResults, settingsResults] = await Promise.all([
    Promise.all(accounts.map(async (account) => [account.id, await getBurrowSession(account.id)] as const)),
    Promise.all(
      instances.map(async (instance) => [instance.instance, await getBurrowInstanceSettings(instance.instance)] as const),
    ),
  ]);
  return {
    accounts,
    instances,
    providers,
    sessions: Object.fromEntries(sessionResults),
    settings: Object.fromEntries(settingsResults),
  };
}

function sessionLoggedIn(session: Record<string, unknown> | undefined): boolean {
  return session?.['logged_in'] === true;
}

function loginField(provider: BurrowProvider | undefined): { key: string; label: string; help: string } | undefined {
  switch (provider?.capabilities?.login) {
    case 'token':
      return {
        key: 'token',
        label: 'Access token',
        help: 'Paste the provider token. MilkFlint sends it to Burrow, which stores it in its protected account store.',
      };
    case 'account_number':
      if (provider.id === 'ivpn') {
        return {
          key: 'account_number',
          label: 'Account ID',
          help: 'Enter your IVPN Account ID (e.g. i-XXXX-XXXX-XXXX). Burrow stores it in its protected account store.',
        };
      }
      return {
        key: 'account_number',
        label: 'Account number',
        help: 'Enter the provider account number. Burrow stores it in its protected account store.',
      };
    case 'browser_srp':
    case 'none':
    case undefined:
      return undefined;
    default:
      return undefined;
  }
}

function stateLabel(state: string): string {
  switch (state) {
    case 'connected':
      return 'Connected';
    case 'connecting':
      return 'Connecting';
    case 'degraded':
      return 'Degraded';
    case 'not_configured':
      return 'Needs setup';
    default:
      return 'Disconnected';
  }
}

export function BurrowVpnPage(): ReactElement {
  const { data, error, loading, refresh } = usePoll(loadBurrowPage, 5000);
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [newProvider, setNewProvider] = useState('');
  const [newAccountLabel, setNewAccountLabel] = useState('');
  const [newInstanceName, setNewInstanceName] = useState('');
  const [newInstanceAccount, setNewInstanceAccount] = useState('');
  const [accountLabels, setAccountLabels] = useState<Record<string, string>>({});
  const [loginValues, setLoginValues] = useState<Record<string, string>>({});
  const [accountCodes, setAccountCodes] = useState<Record<string, string>>({});
  const [protonUsers, setProtonUsers] = useState<Record<string, string>>({});
  const [protonPasswords, setProtonPasswords] = useState<Record<string, string>>({});
  const [protonCodes, setProtonCodes] = useState<Record<string, string>>({});
  const [removeTarget, setRemoveTarget] = useState<{ kind: 'account' | 'instance'; id: string }>();
  const [settingsDrafts, setSettingsDrafts] = useState<Record<string, BurrowSettings | undefined>>({});
  const [listDrafts, setListDrafts] = useState<
    Record<string, Partial<Record<'source_networks' | 'locations' | 'entry_locations', string>> | undefined>
  >({});

  const parseList = (raw: string): string[] =>
    raw
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

  const run = async (instance: string, action: () => Promise<void>, success: string): Promise<void> => {
    setBusy(instance);
    setMessage(undefined);
    try {
      await action();
      setMessage({ ok: true, text: success });
    } catch (err) {
      setMessage({ ok: false, text: errorMessage(err) });
    } finally {
      setBusy(undefined);
      refresh();
    }
  };

  if (loading && data === undefined) return <FormSkeleton />;
  if (data === undefined && error !== undefined) return <LoadError error={error} retry={refresh} />;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Burrow VPN"
        description="Check provider tunnels, route status, and connection health."
        actions={
          <Button variant="outline" onClick={refresh}>
            <RefreshCwIcon /> Refresh
          </Button>
        }
      />
      {message !== undefined && (
        <p
          role={message.ok ? 'status' : 'alert'}
          className={message.ok ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'}
        >
          {message.text}
        </p>
      )}
      <Card>
        <CardHeading
          title="Provider accounts"
          description="Add provider accounts and manage their sign-in state. Credentials are stored by Burrow, not returned to MilkFlint."
        />
        <CardContent className="flex flex-col gap-4 pt-4">
          <div className="grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <Field
              id="burrow-new-provider"
              label="Provider"
              hint="Choose an installed Burrow provider. Provider capabilities determine the available connection options."
            >
              <select
                id="burrow-new-provider"
                className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                value={newProvider}
                onChange={(event) => {
                  setNewProvider(event.target.value);
                }}
              >
                <option value="">Choose a provider</option>
                {data?.providers
                  .filter((provider) => provider.unavailable !== true)
                  .map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field
              id="burrow-account-label"
              label="Account label"
              hint="A local label to help tell accounts apart. It is not sent to your provider."
            >
              <Input
                id="burrow-account-label"
                value={newAccountLabel}
                onChange={(event) => {
                  setNewAccountLabel(event.target.value);
                }}
                placeholder="Home account"
              />
            </Field>
            <Button
              className="md:mb-3.5"
              disabled={busy !== undefined || newProvider === ''}
              onClick={() => {
                void run('account', () => createBurrowAccount(newProvider, newAccountLabel), 'Provider account added.');
              }}
            >
              <PlusIcon /> Add account
            </Button>
          </div>
          {data?.accounts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No provider accounts are configured.</p>
          ) : (
            data?.accounts.map((account) => {
              const provider = data.providers.find((item) => item.id === account.provider);
              const session = data.sessions[account.id];
              const input = loginField(provider);
              const login = account.login ?? provider?.capabilities?.login;
              return (
                <section key={account.id} className="rounded-lg border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <h2 className="font-semibold">{account.label ?? account.id}</h2>
                      <p className="text-sm text-muted-foreground">
                        {account.provider_name ?? provider?.name ?? account.provider} · {account.id}
                      </p>
                      {account.reason !== undefined && <p className="text-sm text-destructive">{account.reason}</p>}
                    </div>
                    <span className="rounded-full border px-2.5 py-1 text-xs font-medium">
                      {!account.available
                        ? 'Provider unavailable'
                        : sessionLoggedIn(session) || login === 'none'
                          ? 'Signed in'
                          : 'Sign-in required'}
                    </span>
                  </div>
                  <div className="mt-3 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                    <Field
                      id={`burrow-label-${account.id}`}
                      label="Account label"
                      hint="Change the local name shown for this account. The provider does not receive this label."
                    >
                      <Input
                        id={`burrow-label-${account.id}`}
                        value={accountLabels[account.id] ?? account.label ?? ''}
                        onChange={(event) => {
                          setAccountLabels((labels) => ({ ...labels, [account.id]: event.target.value }));
                        }}
                      />
                    </Field>
                    <Button
                      variant="outline"
                      className="md:mb-3.5"
                      disabled={
                        busy !== undefined || (accountLabels[account.id] ?? account.label ?? '') === (account.label ?? '')
                      }
                      onClick={() => {
                        void run(
                          account.id,
                          () => renameBurrowAccount(account.id, accountLabels[account.id] ?? account.label ?? ''),
                          'Account label updated.',
                        );
                      }}
                    >
                      Save label
                    </Button>
                  </div>
                  {input !== undefined &&
                    !sessionLoggedIn(session) &&
                    account.available &&
                    (session?.['action'] === 'second_factor' ? (
                      <div className="mt-3 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                        <Field
                          id={`burrow-login-code-${account.id}`}
                          label="Two-factor code"
                          hint="Enter the 6-digit authenticator code for this account."
                        >
                          <Input
                            id={`burrow-login-code-${account.id}`}
                            autoComplete="one-time-code"
                            inputMode="numeric"
                            maxLength={8}
                            value={accountCodes[account.id] ?? ''}
                            onChange={(event) => {
                              setAccountCodes((values) => ({ ...values, [account.id]: event.target.value }));
                            }}
                          />
                        </Field>
                        <Button
                          className="md:mb-3.5"
                          disabled={busy !== undefined || (accountCodes[account.id] ?? '').trim() === ''}
                          onClick={() => {
                            void run(
                              account.id,
                              async () => {
                                const res = await loginBurrowAccount(account.id, { code: accountCodes[account.id] ?? '' });
                                const err = burrowError(res);
                                if (err !== undefined) throw new Error(err);
                                setAccountCodes((values) => ({ ...values, [account.id]: '' }));
                              },
                              'Provider sign-in completed.',
                            );
                          }}
                        >
                          Verify code
                        </Button>
                      </div>
                    ) : (
                      <div className="mt-3 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                        <Field id={`burrow-login-${account.id}`} label={input.label} hint={input.help}>
                          <Input
                            id={`burrow-login-${account.id}`}
                            type="password"
                            autoComplete="off"
                            value={loginValues[account.id] ?? ''}
                            onChange={(event) => {
                              setLoginValues((values) => ({ ...values, [account.id]: event.target.value }));
                            }}
                          />
                        </Field>
                        <Button
                          className="md:mb-3.5"
                          disabled={busy !== undefined || (loginValues[account.id] ?? '').trim() === ''}
                          onClick={() => {
                            void run(
                              account.id,
                              async () => {
                                const res = await loginBurrowAccount(account.id, {
                                  [input.key]: loginValues[account.id] ?? '',
                                });
                                if (res.next?.step !== 'second_factor') {
                                  const err = burrowError(res);
                                  if (err !== undefined) throw new Error(err);
                                }
                                setLoginValues((values) => ({ ...values, [account.id]: '' }));
                              },
                              'Sign-in submitted. Enter a two-factor code if requested.',
                            );
                          }}
                        >
                          Sign in
                        </Button>
                      </div>
                    ))}
                  {login === 'browser_srp' &&
                    !sessionLoggedIn(session) &&
                    (session?.['action'] === 'second_factor' ? (
                      <div className="mt-3 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                        <Field
                          id={`burrow-proton-code-${account.id}`}
                          label="Two-factor code"
                          hint="Enter the current 6 to 8 digit Proton authenticator code. A rejected code can be retried without entering your password again."
                        >
                          <Input
                            id={`burrow-proton-code-${account.id}`}
                            autoComplete="one-time-code"
                            inputMode="numeric"
                            maxLength={8}
                            value={protonCodes[account.id] ?? ''}
                            onChange={(event) => {
                              setProtonCodes((values) => ({ ...values, [account.id]: event.target.value }));
                            }}
                          />
                        </Field>
                        <Button
                          className="md:mb-3.5"
                          disabled={busy !== undefined || (protonCodes[account.id] ?? '').trim() === ''}
                          onClick={() => {
                            void run(
                              account.id,
                              async () => {
                                await finishProtonSecondFactor(account.id, protonCodes[account.id] ?? '');
                                setProtonCodes((values) => ({ ...values, [account.id]: '' }));
                              },
                              'Proton sign-in completed.',
                            );
                          }}
                        >
                          Verify code
                        </Button>
                      </div>
                    ) : (
                      <div className="mt-3 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                        <Field
                          id={`burrow-proton-user-${account.id}`}
                          label="Proton username"
                          hint="The password is processed in this browser to create Proton’s SRP proof. MilkFlint sends the proof to Burrow; your password is never sent to the router."
                        >
                          <Input
                            id={`burrow-proton-user-${account.id}`}
                            autoComplete="username"
                            value={protonUsers[account.id] ?? ''}
                            onChange={(event) => {
                              setProtonUsers((values) => ({ ...values, [account.id]: event.target.value }));
                            }}
                          />
                        </Field>
                        <Field id={`burrow-proton-password-${account.id}`} label="Password">
                          <Input
                            id={`burrow-proton-password-${account.id}`}
                            type="password"
                            autoComplete="current-password"
                            value={protonPasswords[account.id] ?? ''}
                            onChange={(event) => {
                              setProtonPasswords((values) => ({ ...values, [account.id]: event.target.value }));
                            }}
                          />
                        </Field>
                        <Button
                          className="md:mb-3.5"
                          disabled={
                            busy !== undefined ||
                            (protonUsers[account.id] ?? '').trim() === '' ||
                            (protonPasswords[account.id] ?? '') === ''
                          }
                          onClick={() => {
                            void run(
                              account.id,
                              async () => {
                                await beginProtonLogin(
                                  account.id,
                                  protonUsers[account.id] ?? '',
                                  protonPasswords[account.id] ?? '',
                                );
                                setProtonPasswords((values) => ({ ...values, [account.id]: '' }));
                              },
                              'Proton sign-in completed. Enter a two-factor code if requested.',
                            );
                          }}
                        >
                          Sign in with Proton
                        </Button>
                      </div>
                    ))}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {sessionLoggedIn(session) && (
                      <Button
                        variant="outline"
                        disabled={busy !== undefined}
                        onClick={() => {
                          void run(account.id, () => logoutBurrowAccount(account.id), 'Provider signed out.');
                        }}
                      >
                        Sign out
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      disabled={busy !== undefined || (account.instances?.length ?? 0) > 0}
                      onClick={() => {
                        setRemoveTarget({ kind: 'account', id: account.id });
                      }}
                    >
                      <Trash2Icon /> Remove account
                    </Button>
                  </div>
                </section>
              );
            })
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeading
          title="Tunnel instances"
          description="Create a tunnel for an account, then connect it. Each instance has its own routing and security policy."
        />
        <CardContent className="flex flex-col gap-4 pt-4">
          <div className="grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <Field id="burrow-instance-name" label="Instance name" hint="Use a short name to identify this tunnel.">
              <Input
                id="burrow-instance-name"
                value={newInstanceName}
                onChange={(event) => {
                  setNewInstanceName(event.target.value);
                }}
                placeholder="home"
              />
            </Field>
            <Field
              id="burrow-instance-account"
              label="Provider account"
              hint="The account whose session and provider devices this tunnel will use."
            >
              <select
                id="burrow-instance-account"
                className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                value={newInstanceAccount}
                onChange={(event) => {
                  setNewInstanceAccount(event.target.value);
                }}
              >
                <option value="">Choose an account</option>
                {data?.accounts
                  .filter((account) => account.available && account.held !== true)
                  .map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.label ?? account.id} ({account.provider_name ?? account.provider})
                    </option>
                  ))}
              </select>
            </Field>
            <Button
              className="md:mb-3.5"
              disabled={busy !== undefined || newInstanceName.trim() === '' || newInstanceAccount === ''}
              onClick={() => {
                void run(
                  'instance',
                  () => createBurrowInstance(newInstanceName.trim(), newInstanceAccount),
                  'Tunnel instance created.',
                );
              }}
            >
              <PlusIcon /> Add tunnel
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeading title="Provider tunnels" description="Status refreshes every five seconds while this page is open." />
        <CardContent className="flex flex-col gap-3 pt-4">
          {data?.instances.length === 0 ? (
            <p className="text-sm text-muted-foreground">Burrow is installed, but no VPN tunnel has been configured yet.</p>
          ) : (
            data?.instances.map((tunnel) => {
              const isBusy = busy === tunnel.instance;
              const connected = tunnel.state === 'connected' || tunnel.state === 'degraded';
              const canConnect =
                tunnel.configured !== false && tunnel.action_required !== 'login' && tunnel.action_required !== 'set_account';
              const route = tunnel.routing;
              const settings = settingsDrafts[tunnel.instance] ?? data.settings[tunnel.instance];
              const details = [tunnel.provider, tunnel.account_label ?? tunnel.account, tunnel.gateway ?? tunnel.endpoint].filter(
                (value): value is string => value !== undefined && value !== null && value !== '',
              );
              return (
                <section key={tunnel.instance} className="rounded-lg border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <h2 className="truncate font-semibold">{tunnel.instance}</h2>
                      <p className="text-sm text-muted-foreground">
                        {details.length > 0 ? details.join(' · ') : 'Provider details unavailable'}
                      </p>
                    </div>
                    <span className="rounded-full border px-2.5 py-1 text-xs font-medium">{stateLabel(tunnel.state)}</span>
                  </div>
                  {tunnel.action_required !== undefined && tunnel.action_required !== null && tunnel.action_required !== '' && (
                    <p className="mt-3 text-sm text-warning">Action needed: {tunnel.action_required.replaceAll('_', ' ')}</p>
                  )}
                  {route !== undefined && (
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>Routing: {route.mode ?? 'unknown'}</span>
                      <span>
                        Networks:{' '}
                        {route.source_networks !== undefined && route.source_networks.length > 0
                          ? route.source_networks.join(', ')
                          : 'none listed'}
                      </span>
                      <span>Kill switch: {route.killswitch === true ? 'On' : 'Off'}</span>
                      <span>IPv6 block: {route.ipv6_block === true ? 'On' : 'Off'}</span>
                      {tunnel.latest_handshake_seconds !== undefined && tunnel.latest_handshake_seconds !== null && (
                        <span>Handshake: {String(tunnel.latest_handshake_seconds)}s ago</span>
                      )}
                    </div>
                  )}
                  {settings !== undefined && (
                    <div className="mt-4 rounded-lg border bg-card/60 p-4">
                      <h3 className="font-medium">Tunnel settings</h3>
                      <p className="mt-1 mb-4 text-xs text-muted-foreground">
                        Burrow validates these settings and applies routing and firewall changes for this tunnel. Network or kill
                        switch changes can interrupt traffic.
                      </p>
                      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                        <Field
                          id={`burrow-networks-${tunnel.instance}`}
                          label="Routed networks"
                          hint="Comma-separated OpenWrt network names sent through this tunnel. Leave empty to use Burrow defaults."
                        >
                          <Input
                            id={`burrow-networks-${tunnel.instance}`}
                            value={listDrafts[tunnel.instance]?.source_networks ?? settings.source_networks.join(', ')}
                            onChange={(event) => {
                              const raw = event.target.value;
                              setListDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...drafts[tunnel.instance], source_networks: raw },
                              }));
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, source_networks: parseList(raw) },
                              }));
                            }}
                          />
                        </Field>
                        <Field
                          id={`burrow-locations-${tunnel.instance}`}
                          label="Exit locations"
                          hint="Comma-separated country or city codes. Leave empty to allow any location."
                        >
                          <Input
                            id={`burrow-locations-${tunnel.instance}`}
                            value={listDrafts[tunnel.instance]?.locations ?? settings.locations.join(', ')}
                            onChange={(event) => {
                              const raw = event.target.value;
                              setListDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...drafts[tunnel.instance], locations: raw },
                              }));
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, locations: parseList(raw) },
                              }));
                            }}
                          />
                        </Field>
                        <Field
                          id={`burrow-entry-locations-${tunnel.instance}`}
                          label="Entry locations"
                          hint="For multi-hop providers, restrict the entry server locations. Leave empty for automatic selection."
                        >
                          <Input
                            id={`burrow-entry-locations-${tunnel.instance}`}
                            value={listDrafts[tunnel.instance]?.entry_locations ?? settings.entry_locations.join(', ')}
                            onChange={(event) => {
                              const raw = event.target.value;
                              setListDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...drafts[tunnel.instance], entry_locations: raw },
                              }));
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, entry_locations: parseList(raw) },
                              }));
                            }}
                          />
                        </Field>
                        <Field
                          id={`burrow-exit-mode-${tunnel.instance}`}
                          label="Exit selection"
                          hint="Choose a permitted location or a specific server in Burrow’s provider configuration."
                        >
                          <select
                            id={`burrow-exit-mode-${tunnel.instance}`}
                            className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                            value={settings.exit_mode}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, exit_mode: event.target.value },
                              }));
                            }}
                          >
                            <option value="locations">Location list</option>
                            <option value="server">Fixed server</option>
                          </select>
                        </Field>
                        {settings.exit_mode === 'server' && (
                          <Field
                            id={`burrow-fixed-server-${tunnel.instance}`}
                            label="Fixed exit server ID"
                            hint="Enter a server ID from this provider’s Burrow server list, such as DE#1. Burrow checks the selected server when it applies the tunnel."
                          >
                            <Input
                              id={`burrow-fixed-server-${tunnel.instance}`}
                              value={settings.fixed_server}
                              onChange={(event) => {
                                setSettingsDrafts((drafts) => ({
                                  ...drafts,
                                  [tunnel.instance]: { ...settings, fixed_server: event.target.value },
                                }));
                              }}
                            />
                          </Field>
                        )}
                        <Field
                          id={`burrow-entry-mode-${tunnel.instance}`}
                          label="Entry selection"
                          hint="Applies to providers that support multi-hop entry servers."
                        >
                          <select
                            id={`burrow-entry-mode-${tunnel.instance}`}
                            className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                            value={settings.entry_mode}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, entry_mode: event.target.value },
                              }));
                            }}
                          >
                            <option value="auto">Automatic</option>
                            <option value="locations">Entry location list</option>
                            <option value="server">Fixed entry server</option>
                          </select>
                        </Field>
                        {settings.entry_mode === 'server' && (
                          <Field
                            id={`burrow-entry-fixed-server-${tunnel.instance}`}
                            label="Fixed entry server ID"
                            hint="For multi-hop providers, enter the entry server ID from this provider’s Burrow server list."
                          >
                            <Input
                              id={`burrow-entry-fixed-server-${tunnel.instance}`}
                              value={settings.entry_fixed_server}
                              onChange={(event) => {
                                setSettingsDrafts((drafts) => ({
                                  ...drafts,
                                  [tunnel.instance]: { ...settings, entry_fixed_server: event.target.value },
                                }));
                              }}
                            />
                          </Field>
                        )}
                        <Field
                          id={`burrow-hop-${tunnel.instance}`}
                          label="Hop mode"
                          hint="Provider-specific mode identifier. The installed provider validates supported modes when applying the tunnel."
                        >
                          <Input
                            id={`burrow-hop-${tunnel.instance}`}
                            value={settings.hop_mode ?? ''}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, hop_mode: event.target.value },
                              }));
                            }}
                          />
                        </Field>
                        <Field
                          id={`burrow-mtu-${tunnel.instance}`}
                          label="MTU"
                          hint="Tunnel MTU from 1280 to 1500 bytes. Set 0 for automatic provider defaults."
                        >
                          <Input
                            id={`burrow-mtu-${tunnel.instance}`}
                            type="number"
                            min={0}
                            max={1500}
                            value={settings.mtu ?? 0}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, mtu: Number(event.target.value) },
                              }));
                            }}
                          />
                        </Field>
                        <Field
                          id={`burrow-dns-${tunnel.instance}`}
                          label="VPN DNS"
                          hint="Provider DNS mode identifier, or off to keep the router’s current resolver."
                        >
                          <Input
                            id={`burrow-dns-${tunnel.instance}`}
                            value={settings.vpn_dns}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, vpn_dns: event.target.value },
                              }));
                            }}
                          />
                        </Field>
                        <Field
                          id={`burrow-ipv6-${tunnel.instance}`}
                          label="IPv6 handling"
                          hint="Block IPv6 on routed networks, use it when the tunnel supports it, or leave IPv6 untouched."
                        >
                          <select
                            id={`burrow-ipv6-${tunnel.instance}`}
                            className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                            value={settings.ipv6_mode}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, ipv6_mode: event.target.value },
                              }));
                            }}
                          >
                            <option value="block">Block on routed networks</option>
                            <option value="auto">Automatic tunnel support</option>
                            <option value="off">Do not manage IPv6</option>
                          </select>
                        </Field>
                        <Field
                          id={`burrow-rotation-mode-${tunnel.instance}`}
                          label="Rotation schedule"
                          hint="Rotate by elapsed interval or at a daily local time."
                        >
                          <select
                            id={`burrow-rotation-mode-${tunnel.instance}`}
                            className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
                            value={settings.rotation_mode}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, rotation_mode: event.target.value },
                              }));
                            }}
                          >
                            <option value="interval">Interval</option>
                            <option value="time">Daily time</option>
                          </select>
                        </Field>
                        <Field
                          id={`burrow-rotation-interval-${tunnel.instance}`}
                          label="Rotation interval (minutes)"
                          hint="Allowed range: 5 minutes to 31 days. Used for interval scheduling."
                        >
                          <Input
                            id={`burrow-rotation-interval-${tunnel.instance}`}
                            type="number"
                            min={5}
                            max={44640}
                            value={settings.rotation_interval}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, rotation_interval: Number(event.target.value) },
                              }));
                            }}
                          />
                        </Field>
                        <Field
                          id={`burrow-rotation-time-${tunnel.instance}`}
                          label="Daily rotation time"
                          hint="Local router time in 24-hour HH:MM format. Used for daily scheduling."
                        >
                          <Input
                            id={`burrow-rotation-time-${tunnel.instance}`}
                            type="time"
                            value={settings.rotation_time}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, rotation_time: event.target.value },
                              }));
                            }}
                          />
                        </Field>
                        <Field
                          id={`burrow-table-${tunnel.instance}`}
                          label="Routing table"
                          hint="Optional numeric table identifier. Leave empty for Burrow’s default table."
                        >
                          <Input
                            id={`burrow-table-${tunnel.instance}`}
                            inputMode="numeric"
                            value={settings.routing_table ?? ''}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: {
                                  ...settings,
                                  routing_table: event.target.value.length > 0 ? event.target.value : null,
                                },
                              }));
                            }}
                          />
                        </Field>
                        <Field
                          id={`burrow-country-${tunnel.instance}`}
                          label="Country code"
                          hint="Optional two-letter country code used by provider location selection."
                        >
                          <Input
                            id={`burrow-country-${tunnel.instance}`}
                            maxLength={2}
                            value={settings.country_code ?? ''}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: {
                                  ...settings,
                                  country_code: event.target.value.length > 0 ? event.target.value : null,
                                },
                              }));
                            }}
                          />
                        </Field>
                        <Field
                          id={`burrow-city-${tunnel.instance}`}
                          label="City code"
                          hint="Optional provider city/location code."
                        >
                          <Input
                            id={`burrow-city-${tunnel.instance}`}
                            value={settings.city_code ?? ''}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: {
                                  ...settings,
                                  city_code: event.target.value.length > 0 ? event.target.value : null,
                                },
                              }));
                            }}
                          />
                        </Field>
                        <Field
                          id={`burrow-verify-timeout-${tunnel.instance}`}
                          label="Handshake timeout (seconds)"
                          hint="How long Burrow waits for a verified tunnel handshake (2–30 seconds)."
                        >
                          <Input
                            id={`burrow-verify-timeout-${tunnel.instance}`}
                            type="number"
                            min={2}
                            max={30}
                            value={settings.verify_timeout}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, verify_timeout: Number(event.target.value) },
                              }));
                            }}
                          />
                        </Field>
                        <Field
                          id={`burrow-retries-${tunnel.instance}`}
                          label="Connection retries"
                          hint="Maximum provider endpoint attempts when establishing a tunnel (1–50)."
                        >
                          <Input
                            id={`burrow-retries-${tunnel.instance}`}
                            type="number"
                            min={1}
                            max={50}
                            value={settings.max_retries}
                            onChange={(event) => {
                              setSettingsDrafts((drafts) => ({
                                ...drafts,
                                [tunnel.instance]: { ...settings, max_retries: Number(event.target.value) },
                              }));
                            }}
                          />
                        </Field>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3">
                        {(
                          [
                            [
                              'rotation_enabled',
                              'Enable scheduled rotation',
                              'Automatically rotate this tunnel using the selected schedule.',
                            ],
                            [
                              'watchdog',
                              'Restart if tunnel health fails',
                              'Let Burrow recover a tunnel that stops passing health checks.',
                            ],
                            [
                              'auto_routing',
                              'Automatic routing',
                              'Let Burrow maintain provider routing for the selected networks.',
                            ],
                            [
                              'killswitch',
                              'Kill switch',
                              'Block routed network traffic from falling back to the WAN when the tunnel is down.',
                            ],
                            [
                              'require_ipv6',
                              'Require IPv6 tunnel support',
                              'Refuse a connection when the provider endpoint cannot carry IPv6.',
                            ],
                          ] as const
                        ).map(([key, label, hint]) => (
                          <label key={key} className="flex max-w-sm items-start gap-2 text-sm" title={hint}>
                            <input
                              className="mt-1 accent-primary"
                              type="checkbox"
                              checked={settings[key]}
                              onChange={(event) => {
                                setSettingsDrafts((drafts) => ({
                                  ...drafts,
                                  [tunnel.instance]: { ...settings, [key]: event.target.checked },
                                }));
                              }}
                            />
                            <span>
                              {label}
                              <span className="block text-xs text-muted-foreground">{hint}</span>
                            </span>
                          </label>
                        ))}
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Button
                          disabled={busy !== undefined}
                          onClick={() =>
                            void run(
                              tunnel.instance,
                              async () => {
                                const raw = listDrafts[tunnel.instance];
                                const payload: BurrowSettings =
                                  raw === undefined
                                    ? settings
                                    : {
                                        ...settings,
                                        ...(raw.source_networks !== undefined
                                          ? { source_networks: parseList(raw.source_networks) }
                                          : {}),
                                        ...(raw.locations !== undefined ? { locations: parseList(raw.locations) } : {}),
                                        ...(raw.entry_locations !== undefined
                                          ? { entry_locations: parseList(raw.entry_locations) }
                                          : {}),
                                      };
                                await setBurrowInstanceSettings(tunnel.instance, payload);
                                if (connected) await connectBurrowInstance(tunnel.instance);
                                setSettingsDrafts((drafts) => ({ ...drafts, [tunnel.instance]: undefined }));
                                setListDrafts((drafts) => ({ ...drafts, [tunnel.instance]: undefined }));
                              },
                              'Burrow tunnel settings saved.',
                            )
                          }
                        >
                          Save tunnel settings
                        </Button>
                        <Button
                          variant="outline"
                          disabled={settingsDrafts[tunnel.instance] === undefined && listDrafts[tunnel.instance] === undefined}
                          onClick={() => {
                            setSettingsDrafts((drafts) => ({ ...drafts, [tunnel.instance]: undefined }));
                            setListDrafts((drafts) => ({ ...drafts, [tunnel.instance]: undefined }));
                          }}
                        >
                          Discard changes
                        </Button>
                      </div>
                    </div>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {connected ? (
                      <Button
                        variant="outline"
                        disabled={busy !== undefined}
                        onClick={() =>
                          void run(tunnel.instance, () => disconnectBurrowInstance(tunnel.instance), 'Tunnel disconnected.')
                        }
                      >
                        {isBusy ? <LoaderCircleIcon className="animate-spin" /> : <UnplugIcon />} Disconnect
                      </Button>
                    ) : (
                      <Button
                        disabled={busy !== undefined || !canConnect}
                        onClick={() =>
                          void run(tunnel.instance, () => connectBurrowInstance(tunnel.instance), 'Tunnel connection requested.')
                        }
                      >
                        {isBusy ? <LoaderCircleIcon className="animate-spin" /> : <PlugZapIcon />} Connect
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      disabled={busy !== undefined || !connected}
                      onClick={() =>
                        void run(tunnel.instance, () => rotateBurrowInstance(tunnel.instance), 'Tunnel rotation requested.')
                      }
                    >
                      {isBusy ? <LoaderCircleIcon className="animate-spin" /> : <RotateCwIcon />} Rotate server
                    </Button>
                    {tunnel.action_required === 'renew_key' && (
                      <Button
                        variant="outline"
                        disabled={busy !== undefined}
                        onClick={() =>
                          void run(tunnel.instance, () => renewBurrowKey(tunnel.instance), 'Tunnel key renewal requested.')
                        }
                      >
                        {isBusy ? <LoaderCircleIcon className="animate-spin" /> : <ShieldCheckIcon />} Renew key
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      disabled={busy !== undefined || connected}
                      onClick={() => {
                        setRemoveTarget({ kind: 'instance', id: tunnel.instance });
                      }}
                    >
                      <Trash2Icon /> Remove
                    </Button>
                  </div>
                </section>
              );
            })
          )}
        </CardContent>
      </Card>
      <Note tone="warning" icon={<ShieldCheckIcon />} title="Routing changes can interrupt traffic">
        A kill switch can leave selected networks offline when a tunnel is down. Check the routed networks and connection state
        before changing VPN settings. Keep a working local connection while managing the router.
      </Note>
      <p className="text-xs text-muted-foreground">
        Tunnel controls use Burrow’s supported ubus methods; credentials remain in Burrow’s protected account store.
      </p>
      <Dialog
        open={removeTarget !== undefined}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{removeTarget !== undefined ? `Remove ${removeTarget.kind}?` : 'Remove item?'}</DialogTitle>
            <DialogDescription>This operation is handled by Burrow and cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setRemoveTarget(undefined);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy !== undefined || removeTarget === undefined}
              onClick={() => {
                if (removeTarget === undefined) return;
                const target = removeTarget;
                setRemoveTarget(undefined);
                void run(
                  target.id,
                  () => (target.kind === 'account' ? deleteBurrowAccount(target.id) : deleteBurrowInstance(target.id)),
                  `${target.kind === 'account' ? 'Account' : 'Tunnel'} removed.`,
                );
              }}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
