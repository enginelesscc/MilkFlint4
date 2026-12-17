// WireGuard client: chosen devices' internet traffic goes through a VPN
// provider's WireGuard server (wg_out), with a kill switch. It opens on the
// answer (on or off, whether the tunnel is up and when it last heard from the
// server, who goes through it), then who uses it, protection and speed, and
// the provider's server details from their config file. "Configuration summary"
// says in words what a save will do; the save result says what it did.
import { tr, trNodes } from '@/lib/i18n';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  EyeIcon,
  EyeOffIcon,
  FileUpIcon,
  InfoIcon,
  PlusIcon,
  Trash2Icon,
  TriangleAlertIcon,
  Undo2Icon,
  XIcon,
} from 'lucide-react';
import { type ReactElement, type ReactNode, useCallback, useId, useRef, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveBar } from '@/components/save-bar';
import { SearchSelect } from '@/components/search-select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, inputClass } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import { getWgStatus, isConnected, parseConf, renewInterface, type WgInterface, type WgPeer } from '@/lib/api/wireguard';
import { str } from '@/lib/api/uci';
import { formatDuration } from '@/lib/format';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';
import { runAction as runBanipAction } from '../banip/api';
import { isMac } from '../firewall/model';
import { Choice } from '../firewall/parts';
import { Cell, CheckItem, NoWireGuard, Traffic } from '../remote-access/parts';
import { loadClient } from './api';
import { BYPASS_EXPLAIN } from './bypass';
import { deadTunnelCopy, isHandshakeStale } from './handshake';
import {
  activeDnsOf,
  type ClientForm,
  describe,
  type Device,
  drift,
  type Errors,
  fromConf,
  pickerLabel,
  removal,
  serverText,
  summary,
  toChanges,
  TUNNEL_SHARE,
  validate,
  type Who,
  whoSummary,
} from './model';
import {
  activateProfile,
  applyProfile,
  defaultProfileName,
  deleteProfile,
  newProfileId,
  type ProfileStore,
  profileFromForm,
  renameProfile,
  syncActiveProfile,
  upsertProfile,
} from './profiles';
import { saveProfiles } from './profiles-api';
import { CLIENT, CLIENT_BYPASS4, CLIENT_BYPASS_DHCP, CLIENT_META, CLIENT_PEER, CLIENT_TABLE } from './sections';

function ImportDialog({
  open,
  onClose,
  onUse,
}: {
  open: boolean;
  onClose: () => void;
  onUse: (text: string) => string | undefined;
}): ReactElement {
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const use = (t: string): void => {
    const err = onUse(t);
    setError(err);
    if (err === undefined) {
      setText('');
      onClose();
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr('Import a WireGuard configuration')}</DialogTitle>
          <DialogDescription>
            {tr(
              'Download a WireGuard configuration for a router or Linux from your VPN provider. Open the file or paste its contents here. Your keys stay on the router.',
            )}
          </DialogDescription>
        </DialogHeader>
        <textarea
          value={text}
          rows={10}
          spellCheck={false}
          placeholder={'[Interface]\nPrivateKey = …\nAddress = …\nDNS = …\n\n[Peer]\nPublicKey = …\nEndpoint = …'}
          aria-label={tr('WireGuard configuration')}
          aria-invalid={error !== undefined}
          className={cn(inputClass, 'h-auto py-2 font-mono text-xs')}
          onChange={(e) => {
            setText(e.target.value);
          }}
        />
        {error !== undefined && <p className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <label className="mr-auto inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium shadow-xs hover:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
            <FileUpIcon className="size-4" />
            {tr('Open a .conf file')}
            <input
              type="file"
              accept=".conf,text/plain"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file !== undefined) void file.text().then(use);
                e.target.value = '';
              }}
            />
          </label>
          <Button variant="ghost" onClick={onClose}>
            {tr('Cancel')}
          </Button>
          <Button
            disabled={text.trim() === ''}
            onClick={() => {
              use(text);
            }}
          >
            {tr('Import')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function KeyInput({
  id,
  value,
  error,
  onChange,
}: {
  id: string;
  value: string;
  error: string | undefined;
  onChange: (v: string) => void;
}): ReactElement {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={show ? 'text' : 'password'}
        autoComplete="off"
        value={value}
        className="pr-10 font-mono text-xs"
        aria-invalid={error !== undefined}
        onChange={(e) => {
          onChange(e.target.value.trim());
        }}
      />
      <button
        type="button"
        onClick={() => {
          setShow((v) => !v);
        }}
        className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground"
        aria-label={show ? tr('Hide the key') : tr('Show the key')}
      >
        {show ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
      </button>
    </div>
  );
}

function DevicePicker({
  macs,
  devices,
  error,
  onChange,
}: {
  macs: string[];
  devices: readonly Device[];
  error: string | undefined;
  onChange: (m: string[]) => void;
}): ReactElement {
  const [typed, setTyped] = useState('');
  const known = new Map(devices.map((d) => [d.mac, d]));
  const add = (mac: string): void => {
    const m = mac.trim().toLowerCase().replace(/-/g, ':');
    if (m !== '' && !macs.includes(m)) onChange([...macs, m]);
  };
  return (
    <div className="flex flex-col gap-2">
      {macs.length > 0 && (
        <ul className="flex flex-col divide-y border-y">
          {macs.map((m) => {
            const d = known.get(m);
            return (
              <li key={m} className="flex items-center gap-2 py-1.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{d?.name ?? tr('Unknown device')}</div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {[m, d?.ip].filter((x) => x !== undefined).join(' · ')}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={tr('Take {0} off the list', d?.name ?? m)}
                  onClick={() => {
                    onChange(macs.filter((x) => x !== m));
                  }}
                >
                  <XIcon />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <SearchSelect
        id="vpn-device"
        options={devices
          .filter((d) => !macs.includes(d.mac))
          .map((d) => ({ value: d.mac, label: pickerLabel(d, devices), keywords: `${d.mac} ${d.ip ?? ''}` }))}
        value=""
        placeholder={tr('Choose a known device…')}
        onChange={add}
      />
      <div className="flex gap-2">
        <Input
          value={typed}
          placeholder={tr('Enter a MAC address')}
          className="font-mono placeholder:font-sans"
          aria-label={tr('A device’s MAC address')}
          onChange={(e) => {
            setTyped(e.target.value);
          }}
        />
        <Button
          variant="outline"
          disabled={!isMac(typed.trim().replace(/-/g, ':'))}
          onClick={() => {
            add(typed);
            setTyped('');
          }}
        >
          <PlusIcon />
          {tr('Add')}
        </Button>
      </div>
      {error !== undefined && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

const whoOptions: { value: Who; label: string; hint: string }[] = [
  {
    value: 'all',
    get label(): string {
      return tr('All LAN devices');
    },
    get hint(): string {
      return tr('All devices on your LAN use the VPN.');
    },
  },
  {
    value: 'only',
    get label(): string {
      return tr('Selected devices only');
    },
    get hint(): string {
      return tr('Only the devices listed go through the VPN.');
    },
  },
  {
    value: 'except',
    get label(): string {
      return tr('All except selected devices');
    },
    get hint(): string {
      return tr('The listed devices bypass the VPN. All other LAN devices use it.');
    },
  },
  {
    value: 'none',
    get label(): string {
      return tr('No LAN devices');
    },
    get hint(): string {
      return tr('Only the guest networks you select below use the VPN.');
    },
  },
];

interface Connection {
  tone: 'ok' | 'warn' | 'off';
  badge: string;
  headline: string;
  text: string;
  peer?: WgPeer;
}

function connectionState(
  form: ClientForm,
  running: WgInterface | undefined,
  now: number,
  profileName: string | undefined,
): Connection {
  if (!form.enabled)
    return {
      tone: 'off',
      badge: tr('Off'),
      headline: tr('VPN client is off'),
      text: tr('Devices use your normal internet connection.'),
    };
  const peer = running?.peers[0];
  if (running === undefined || peer === undefined) {
    return {
      tone: 'warn',
      badge: tr('Inactive'),
      headline: tr('The tunnel is down'),
      text: tr('Check that the router can resolve the server’s hostname.'),
    };
  }
  const where = profileName !== undefined && profileName !== '' ? ` · ${profileName}` : '';
  if (isConnected(peer, now)) {
    return {
      tone: 'ok',
      badge: tr('Connected'),
      headline: tr('Connected to {0}{1}', peer.endpoint ?? serverText(form), where),
      text: tr('Last handshake {0} ago.', formatDuration(now - peer.latest_handshake)),
      peer,
    };
  }
  if (peer.latest_handshake === 0) {
    return {
      tone: 'warn',
      badge: tr('No answer'),
      headline: tr('No answer from the server yet{0}', where),
      text: tr('Check the keys and the server’s address and port.'),
      peer,
    };
  }
  if (isHandshakeStale(peer, now)) {
    const dead = deadTunnelCopy(form.killSwitch);
    return {
      tone: 'warn',
      badge: tr('Not answering'),
      headline: `${dead.headline}${where}`,
      text: tr('{0} Last handshake {1} ago.', dead.text, formatDuration(now - peer.latest_handshake)),
      peer,
    };
  }
  return {
    tone: 'warn',
    badge: tr('No answer'),
    headline: tr('No answer from the server for {0}{1}', formatDuration(now - peer.latest_handshake), where),
    text: form.killSwitch
      ? tr('The kill switch blocks internet access until the VPN reconnects.')
      : tr('Selected devices are using the normal internet connection.'),
    peer,
  };
}

/** A fold that opens itself while something in it needs fixing. */
function Fold({
  title,
  summary,
  mono = false,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary: string;
  mono?: boolean;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}): ReactElement {
  const panel = useId();
  return (
    <div className="border-t">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        onClick={onToggle}
        className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-sm py-2 text-left text-sm font-medium hover:text-primary"
      >
        <ChevronDownIcon
          className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-fast', open && 'rotate-180')}
          aria-hidden
        />
        {title}
        <span className={cn('min-w-0 flex-1 truncate text-right text-xs font-normal text-muted-foreground', mono && 'font-mono')}>
          {summary}
        </span>
      </button>
      <div id={panel} hidden={!open} className="divide-y border-t">
        {children}
      </div>
    </div>
  );
}

const opt = (name: string): ReactElement => <span className="font-mono">{name}</span>;

/** The provider's server and this router's keys and addresses, as their config file gives them. */
function ServerFields({
  form,
  errors,
  set,
}: {
  form: ClientForm;
  errors: Errors;
  set: <K extends keyof ClientForm>(key: K, value: ClientForm[K]) => void;
}): ReactElement {
  return (
    <>
      <Field
        id="vpn-host"
        label="Server"
        hint={tr('Enter the VPN server’s hostname or IP address.')}
        why={
          <>
            {trNodes(
              'Use Endpoint from [Peer]. The router stores the host as {0} on peer {1}.',
              opt('endpoint_host'),
              opt(CLIENT_PEER),
            )}
          </>
        }
        error={errors['host']}
      >
        <Input
          id="vpn-host"
          value={form.endpointHost}
          aria-invalid={errors['host'] !== undefined}
          onChange={(e) => {
            set('endpointHost', e.target.value.trim());
          }}
        />
      </Field>
      <Field
        id="vpn-port"
        label="Port"
        hint={tr('UDP port from the Endpoint field.')}
        why={<>{trNodes('Stored as {0} for peer {1}.', opt('endpoint_port'), opt(CLIENT_PEER))}</>}
        error={errors['port']}
      >
        <Input
          id="vpn-port"
          inputMode="numeric"
          value={form.endpointPort}
          className="max-w-32 tabular"
          aria-invalid={errors['port'] !== undefined}
          onChange={(e) => {
            set('endpointPort', e.target.value.trim());
          }}
        />
      </Field>
      <Field
        id="vpn-public"
        label={tr('Server’s public key')}
        hint={tr('Use the PublicKey value from [Peer].')}
        why={<>{trNodes('Stored as {0} for peer {1}.', opt('public_key'), opt(CLIENT_PEER))}</>}
        error={errors['public']}
      >
        <Input
          id="vpn-public"
          value={form.publicKey}
          className="font-mono text-xs"
          aria-invalid={errors['public'] !== undefined}
          onChange={(e) => {
            set('publicKey', e.target.value.trim());
          }}
        />
      </Field>
      <Field
        id="vpn-private"
        label={tr('This router’s private key')}
        hint={tr('Use the private key from your provider’s configuration. Keep it secret.')}
        why={
          <>
            {trNodes(
              'Use PrivateKey from [Interface]. The router stores it as {0} on interface {1}.',
              opt('private_key'),
              opt(CLIENT),
            )}
          </>
        }
        error={errors['private']}
      >
        <KeyInput
          id="vpn-private"
          value={form.privateKey}
          error={errors['private']}
          onChange={(v) => {
            set('privateKey', v);
          }}
        />
      </Field>
      <Field
        id="vpn-psk"
        label={tr('Preshared key')}
        hint={tr('Leave blank unless your provider supplied a preshared key.')}
        why={<>{trNodes('{0} on peer {1}.', opt('preshared_key'), opt(CLIENT_PEER))}</>}
        error={errors['psk']}
      >
        <KeyInput
          id="vpn-psk"
          value={form.presharedKey}
          error={errors['psk']}
          onChange={(v) => {
            set('presharedKey', v);
          }}
        />
      </Field>
      <Field
        id="vpn-addresses"
        label={tr('Addresses')}
        hint={tr('Enter the tunnel IP addresses assigned by your provider, separated by commas.')}
        why={
          <>
            {trNodes(
              'Use Address from the [Interface] section. Include an IPv6 address to route IPv6 traffic. The router stores {0} on interface {1}.',
              opt('addresses'),
              opt(CLIENT),
            )}
          </>
        }
        error={errors['addresses']}
      >
        <Input
          id="vpn-addresses"
          value={form.addresses.join(', ')}
          className="font-mono"
          aria-invalid={errors['addresses'] !== undefined}
          onChange={(e) => {
            set('addresses', e.target.value.split(/,\s*/));
          }}
        />
      </Field>
      <Field
        id="vpn-mtu"
        label="MTU"
        hint={tr('Leave blank to use the default MTU of 1420 bytes.')}
        why={
          <>
            {trNodes(
              'Only reduce the MTU if your provider recommends it. The router stores {0} on interface {1}.',
              opt('mtu'),
              opt(CLIENT),
            )}
          </>
        }
        error={errors['mtu']}
      >
        <Input
          id="vpn-mtu"
          inputMode="numeric"
          value={form.mtu}
          placeholder="1420"
          className="max-w-32 tabular"
          aria-invalid={errors['mtu'] !== undefined}
          onChange={(e) => {
            set('mtu', e.target.value.trim());
          }}
        />
      </Field>
    </>
  );
}

const SERVER_ERRORS = ['host', 'port', 'public', 'private', 'psk', 'addresses', 'mtu'];

export function VpnClientPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadClient);
  const [edit, setEdit] = useState<ClientForm>();
  const [profilesEdit, setProfilesEdit] = useState<ProfileStore>();
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<string[]>();
  const [details, setDetails] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [renameId, setRenameId] = useState<string>();
  const [renameValue, setRenameValue] = useState('');
  const renew = useRef(false);
  const restartBanip = useRef(false);
  const onApplied = useCallback(() => {
    setEdit(undefined);
    setProfilesEdit(undefined);
    setImported(undefined);
    // a new server, keys or port on a tunnel that was already up
    const refresh = () => {
      if (renew.current)
        void renewInterface(CLIENT)
          .catch(() => undefined)
          .finally(reload);
      else reload();
      renew.current = false;
    };
    const shouldRestartBanip = restartBanip.current;
    restartBanip.current = false;
    if (shouldRestartBanip)
      void runBanipAction('restart')
        .catch(() => undefined)
        .finally(refresh);
    else refresh();
  }, [reload]);
  const { state, apply } = useApply(onApplied);
  const status = usePoll(getWgStatus, 5000).data;

  const saved = data?.form;
  const form = edit ?? saved;
  const profiles = profilesEdit ?? data?.profiles;
  const errors: Errors = form === undefined || data === undefined ? {} : validate(form, data);
  const dirty =
    (edit !== undefined && JSON.stringify(edit) !== JSON.stringify(saved)) ||
    (profilesEdit !== undefined && JSON.stringify(profilesEdit) !== JSON.stringify(data?.profiles));
  const invalid = Object.keys(errors).length > 0;
  const fix = data === undefined || dirty ? [] : drift(data);
  const running = status?.interfaces.find((i) => i.name === CLIENT);
  // the router's clock, which the handshakes are on
  const now = status?.now ?? 0;
  const blank = form?.privateKey === '' && form.publicKey === '';
  const serverWrong = SERVER_ERRORS.some((k) => errors[k] !== undefined);
  const activeName = profiles?.profiles.find((p) => p.id === profiles.active)?.name;

  const set = <K extends keyof ClientForm>(key: K, value: ClientForm[K]): void => {
    if (form !== undefined) setEdit({ ...form, [key]: value });
  };
  const setProfiles = (next: ProfileStore): void => {
    setProfilesEdit(next);
  };
  const useConf = (text: string): string | undefined => {
    if (form === undefined) return tr('Not loaded yet.');
    const conf = parseConf(text);
    if ('error' in conf) return tr('Couldn’t import the WireGuard configuration. {0}', conf.error);
    // a first config turns it on: that's what it's for
    const next = { ...fromConf(form, conf), enabled: form.enabled || blank };
    const notes: string[] = [];
    const skippedDns = conf.dns.filter((x) => !next.dns.includes(x));
    if (skippedDns.length > 0)
      notes.push(
        tr(
          skippedDns.length === 1 ? 'The search domain ({0}) is ignored.' : 'The search domains ({0}) are ignored.',
          skippedDns.join(', '),
        ),
      );
    if (next.dns.length === 0 && next.useVpnDns)
      notes.push(
        tr(
          'The profile has no DNS server. Enter one under “Use VPN’s DNS” or turn that option off to use the router’s DNS servers.',
        ),
      );
    else if (next.dns.length > 0 && !next.useVpnDns)
      notes.push(tr('Saved DNS server {0}. Turn on “Use VPN’s DNS” to use it.', next.dns.join(', ')));
    const all =
      conf.peer.allowedIps.length === 0 || (conf.peer.allowedIps.includes('0.0.0.0/0') && conf.peer.allowedIps.includes('::/0'));
    if (!all)
      notes.push(
        tr(
          'The router replaces AllowedIPs ({0}) to route all traffic from selected devices through the VPN.',
          conf.peer.allowedIps.join(', '),
        ),
      );
    setImported(notes);
    setEdit(next);
    if (profiles !== undefined) {
      const id = newProfileId(profiles.profiles);
      const name = defaultProfileName(
        next.endpointHost,
        profiles.profiles.map((p) => p.name),
      );
      setProfiles(upsertProfile({ ...profiles, active: id }, profileFromForm(next, name, id)));
    }
    // what it read in, to check before saving
    setDetails(true);
    return undefined;
  };
  const conn = form === undefined ? undefined : connectionState(saved ?? form, running, now, activeName);
  const importButton = (
    <Button
      variant={blank ? 'default' : 'outline'}
      size="sm"
      onClick={() => {
        setImporting(true);
      }}
    >
      <FileUpIcon />
      {blank ? tr('Import configuration') : tr('Import another configuration')}
    </Button>
  );

  return (
    <>
      <PageHeader
        title={tr('WireGuard client')}
        description={tr('Connect the router to a VPN provider and choose which devices use the tunnel.')}
      />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || data === undefined || form === undefined || saved === undefined || conn === undefined ? (
          <FormSkeleton />
        ) : !data.installed ? (
          <NoWireGuard />
        ) : (
          <>
            <Card className="gap-0 py-0">
              <div className="flex flex-col gap-1.5 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                    <h2 className="text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">
                      {blank ? tr('No VPN profile configured') : conn.headline}
                    </h2>
                    {/* the heading already says when there's none */}
                    {!blank && (
                      <Badge variant={conn.tone === 'ok' ? 'success' : conn.tone === 'warn' ? 'warning' : 'secondary'}>
                        {conn.badge}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {blank && importButton}
                    <Switch
                      checked={form.enabled}
                      disabled={blank}
                      onCheckedChange={(v) => {
                        set('enabled', v);
                      }}
                      aria-label={tr('Enable WireGuard client')}
                    />
                  </div>
                </div>
                <p className="flex max-w-prose flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                  {blank
                    ? tr('Import the WireGuard configuration from your VPN provider. You can review the settings before saving.')
                    : conn.text}
                  {!blank && conn.peer !== undefined && conn.peer.latest_handshake > 0 && (
                    <Traffic down={conn.peer.rx_bytes} up={conn.peer.tx_bytes} />
                  )}
                </p>
              </div>
              {!blank && (
                <div className="grid divide-y border-t md:grid-cols-3 md:divide-x md:divide-y-0">
                  <Cell
                    title={tr('VPN traffic')}
                    status={
                      <span className="text-sm font-medium">{saved.enabled ? whoSummary(saved, data) : tr('VPN disabled')}</span>
                    }
                  >
                    <p>{tr('Other devices and the router connect directly to the internet.')}</p>
                  </Cell>
                  <Cell
                    title="DNS"
                    status={
                      saved.useVpnDns && activeDnsOf(saved).length > 0 ? (
                        <Badge variant="success">{tr('VPN’s DNS')}</Badge>
                      ) : (
                        <Badge variant="secondary">{tr('Router’s DNS')}</Badge>
                      )
                    }
                  >
                    <p>
                      {saved.useVpnDns && activeDnsOf(saved).length > 0
                        ? tr(
                            'Selected devices use {0} through the VPN. Other devices use the router’s DNS servers.',
                            activeDnsOf(saved).join(', '),
                          )
                        : tr('All devices keep this router’s DNS.')}
                    </p>
                  </Cell>
                  <Cell
                    title={tr('Kill switch')}
                    status={
                      saved.killSwitch ? (
                        <Badge variant="success">{tr('On')}</Badge>
                      ) : (
                        <Badge variant="secondary">{tr('Off')}</Badge>
                      )
                    }
                  >
                    <p>
                      {saved.killSwitch
                        ? tr('If the VPN disconnects, selected devices lose internet access.')
                        : tr('If the VPN disconnects, selected devices use the normal internet connection.')}
                    </p>
                  </Cell>
                </div>
              )}
            </Card>
            {fix.length > 0 && (
              <Alert variant="warning">
                <TriangleAlertIcon />
                <AlertTitle>{tr('VPN settings changed elsewhere')}</AlertTitle>
                <AlertDescription>
                  {tr(
                    'Changes made elsewhere affect these settings ({0}). Saving here will overwrite those changes.',
                    [...new Set(fix.map((c) => ('section' in c ? c.section : c.config)))].join(', '),
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    disabled={state.phase === 'applying'}
                    onClick={() => {
                      void apply(fix, { note: tr('VPN settings restored.') });
                    }}
                  >
                    <Undo2Icon />
                    {tr('Restore VPN settings')}
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            <div className={cn('grid items-start gap-4', !blank && 'xl:grid-cols-[minmax(0,1fr)_22rem]')}>
              <div className="flex min-w-0 flex-col gap-4">
                {!blank && profiles !== undefined && (
                  <Card>
                    <CardHeading
                      title={tr('Profiles')}
                      description={tr('Save multiple server profiles and choose one to use.')}
                      action={
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setImporting(true);
                          }}
                        >
                          <PlusIcon />
                          {tr('Add profile')}
                        </Button>
                      }
                    />
                    <CardContent className="flex flex-col gap-2">
                      {profiles.profiles.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                          {tr('Import a WireGuard configuration to create your first profile.')}
                        </p>
                      ) : (
                        <ul className="divide-y border-t">
                          {profiles.profiles.map((p) => {
                            const active = p.id === profiles.active;
                            return (
                              <li key={p.id} className="flex flex-wrap items-center gap-2 py-3">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-medium">{p.name}</span>
                                    {active && <Badge variant="success">{tr('Active')}</Badge>}
                                  </div>
                                  <p className="truncate font-mono text-xs text-muted-foreground">
                                    {p.endpointHost === '' ? tr('No server yet') : `${p.endpointHost}:${p.endpointPort}`}
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {!active && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      disabled={state.phase === 'applying'}
                                      onClick={() => {
                                        setProfiles(activateProfile(profiles, p.id));
                                        setEdit(applyProfile(form, p));
                                        setDetails(true);
                                      }}
                                    >
                                      {tr('Activate')}
                                    </Button>
                                  )}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                      setRenameId(p.id);
                                      setRenameValue(p.name);
                                    }}
                                  >
                                    {tr('Rename')}
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-destructive hover:bg-destructive-subtle hover:text-destructive"
                                    disabled={profiles.profiles.length <= 1 && active}
                                    onClick={() => {
                                      const next = deleteProfile(profiles, p.id);
                                      setProfiles(next);
                                      const nextActive = next.profiles.find((x) => x.id === next.active);
                                      if (nextActive !== undefined && p.id === profiles.active)
                                        setEdit(applyProfile(form, nextActive));
                                    }}
                                  >
                                    <Trash2Icon />
                                    {tr('Delete')}
                                  </Button>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </CardContent>
                  </Card>
                )}

                <Card>
                  <CardHeading
                    title={tr('Device routing')}
                    description={tr('Other devices and the router continue to use the direct internet connection.')}
                  />
                  <CardContent className="flex flex-col gap-4">
                    <Choice
                      label={tr('Devices on your LAN')}
                      value={form.who}
                      options={whoOptions}
                      columns={2}
                      onChange={(v) => {
                        set('who', v);
                      }}
                    />
                    {errors['who'] !== undefined && <p className="text-xs font-medium text-destructive">{errors['who']}</p>}
                    {(form.who === 'only' || form.who === 'except') && (
                      <DevicePicker
                        macs={form.macs}
                        devices={data.devices}
                        error={errors['macs']}
                        onChange={(m) => {
                          set('macs', m);
                        }}
                      />
                    )}
                    {data.guestZones.length > 0 && (
                      <div className="divide-y border-t">
                        {data.guestZones.map((g) => (
                          <Field
                            key={g.id}
                            id={`vpn-guest-${g.id}`}
                            label={tr('All devices on {0}', g.label)}
                            hint={tr('Route every device on this guest network through the VPN.')}
                          >
                            <Switch
                              id={`vpn-guest-${g.id}`}
                              checked={form.guests.includes(g.id)}
                              onCheckedChange={(v) => {
                                set('guests', v ? [...form.guests, g.id] : form.guests.filter((x) => x !== g.id));
                              }}
                            />
                          </Field>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeading title={tr('Kill switch, DNS and speed limits')} />
                  <CardContent>
                    <div className="divide-y border-t">
                      <Field
                        id="vpn-kill"
                        label={tr('Kill switch')}
                        hint={tr('Block internet access for these devices if the VPN disconnects.')}
                        why={
                          <>
                            {trNodes(
                              'If the tunnel goes down, routing rule {0} blocks VPN traffic. Firewall rules such as {1} prevent it from using the WAN connection.',
                              opt(`${CLIENT}_kill`),
                              opt(`${CLIENT}_leak_lan`),
                            )}
                          </>
                        }
                      >
                        <Switch
                          id="vpn-kill"
                          checked={form.killSwitch}
                          onCheckedChange={(v) => {
                            set('killSwitch', v);
                          }}
                        />
                      </Field>
                      <Field
                        id="vpn-dns"
                        label={tr('Use VPN’s DNS')}
                        hint={tr(
                          'Devices using the VPN send DNS requests through the tunnel. Other devices keep using the router’s DNS settings.',
                        )}
                        why={
                          <>
                            {trNodes(
                              'The local DNS forwarder ({0}) sends queries from selected devices through the tunnel to {1}. dnsmasq still resolves local names. Other devices use the router’s DNS servers.',
                              opt('milkflint-vpn'),
                              opt(`milkflint.${CLIENT_META}`),
                            )}
                          </>
                        }
                        error={errors['dns']}
                      >
                        <div className="flex flex-col gap-2">
                          <Switch
                            id="vpn-dns"
                            checked={form.useVpnDns}
                            onCheckedChange={(v) => {
                              set('useVpnDns', v);
                            }}
                          />
                          {form.useVpnDns && (
                            <Input
                              aria-label={tr('VPN DNS servers')}
                              value={form.dns.join(', ')}
                              placeholder="10.64.0.1"
                              className="font-mono"
                              aria-invalid={errors['dns'] !== undefined}
                              onChange={(e) => {
                                set('dns', e.target.value.split(/,\s*/));
                              }}
                            />
                          )}
                        </div>
                      </Field>
                      {data.sqm && (
                        <Field
                          id="vpn-shaper"
                          label={tr('Smart Queue for VPN traffic')}
                          hint={tr('Share bandwidth between devices so a large download doesn’t slow down other connections.')}
                          why={
                            <>
                              {trNodes(
                                'The WAN queue treats the VPN as a single connection. Queue {2} shares bandwidth between devices inside the tunnel. Start {0}% below your WAN speeds{1}. Lower the limits if latency rises during downloads.',
                                String(Math.round((1 - TUNNEL_SHARE) * 100)),
                                data.wanRates === undefined ? '' : ` (${String(data.wanRates.down)}/${String(data.wanRates.up)})`,
                                opt(`sqm.${CLIENT}`),
                              )}
                            </>
                          }
                          error={errors['shaper']}
                        >
                          <div className="flex flex-col gap-2">
                            <Switch
                              id="vpn-shaper"
                              checked={form.shaper}
                              onCheckedChange={(v) => {
                                set('shaper', v);
                              }}
                            />
                            {form.shaper && (
                              <div className="grid grid-cols-2 gap-2">
                                {(
                                  [
                                    ['downMbit', 'Download', ArrowDownIcon],
                                    ['upMbit', 'Upload', ArrowUpIcon],
                                  ] as const
                                ).map(([key, label, Icon]) => (
                                  <div key={key} className="relative">
                                    <Input
                                      aria-label={`${label}, Mbit/s`}
                                      inputMode="decimal"
                                      value={form[key]}
                                      className="pr-20"
                                      aria-invalid={errors['shaper'] !== undefined}
                                      onChange={(e) => {
                                        set(key, e.target.value.trim());
                                      }}
                                    />
                                    <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center gap-1 text-xs text-muted-foreground">
                                      Mbit/s
                                      <Icon className="size-3.5" aria-hidden />
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </Field>
                      )}
                      <Field
                        id="vpn-bypass"
                        label={tr('VPN exceptions')}
                        {...explain(tr(BYPASS_EXPLAIN), [
                          `milkflint.${CLIENT_META}.bypass_domain`,
                          `dhcp.${CLIENT_BYPASS_DHCP}`,
                          `firewall.${CLIENT_BYPASS4}`,
                        ])}
                        error={errors['bypass']}
                      >
                        <Input
                          id="vpn-bypass"
                          value={form.bypassDomains.join(', ')}
                          placeholder="netflix.com, example.org"
                          aria-invalid={errors['bypass'] !== undefined}
                          onChange={(e) => {
                            set('bypassDomains', e.target.value === '' ? [] : e.target.value.split(/,\s*/));
                          }}
                        />
                      </Field>
                    </div>
                  </CardContent>
                </Card>

                {!blank && (
                  <Card>
                    <CardHeading
                      title={tr('VPN server settings')}
                      description={tr('Use the settings from the configuration file unless your provider specifies a change.')}
                      action={importButton}
                    />
                    <CardContent className="flex flex-col gap-3">
                      {imported !== undefined && imported.length > 0 && (
                        <Note tone="info" icon={<InfoIcon />} title={tr('Import notes')}>
                          <ul className="list-disc pl-4">
                            {imported.map((n) => (
                              <li key={n}>{n}</li>
                            ))}
                          </ul>
                        </Note>
                      )}
                      <Fold
                        title={tr('Server, keys and addresses')}
                        summary={serverWrong ? tr('Check the highlighted fields') : serverText(form)}
                        mono={!serverWrong && form.endpointHost.trim() !== ''}
                        open={details || serverWrong}
                        onToggle={() => {
                          setDetails((d) => !(d || serverWrong));
                        }}
                      >
                        <ServerFields form={form} errors={errors} set={set} />
                      </Fold>
                    </CardContent>
                  </Card>
                )}
              </div>

              <div className="flex flex-col gap-4">
                {!blank && (
                  <Card>
                    <CardHeading
                      title={tr('Configuration summary')}
                      status={dirty ? tr('Pending changes') : tr('Saved settings')}
                    />
                    <CardContent className="flex flex-col gap-4">
                      <ul className="flex flex-col gap-2">
                        {describe(form, data).map((l) => (
                          <CheckItem key={l.text} yes={l.ok}>
                            {l.text}
                          </CheckItem>
                        ))}
                      </ul>
                      <p className="border-t pt-3 text-xs text-muted-foreground">
                        {trNodes(
                          'WireGuard uses interface {0}, routing table {1} and firewall zone {2}. See the {4} for the traffic marking and kill switch rules{3}.',
                          CLIENT,
                          CLIENT_TABLE,
                          CLIENT,
                          data.sqm ? ' ' + tr('and Network → SQM QoS') : '',
                          <a href={`${href('firewall')}/rules`} className="font-medium link underline-offset-4">
                            {tr('Firewall page')}
                          </a>,
                        )}
                      </p>
                    </CardContent>
                  </Card>
                )}
                {data.exists && (
                  <Button
                    variant="ghost"
                    className="self-start text-destructive hover:bg-destructive-subtle hover:text-destructive"
                    disabled={state.phase === 'applying'}
                    onClick={() => {
                      setConfirmRemove(true);
                    }}
                  >
                    <Trash2Icon />
                    {tr('Remove WireGuard client')}
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={invalid}
        onSave={() => {
          if (data === undefined || form === undefined || profiles === undefined) return;
          const synced = syncActiveProfile(profiles, form);
          const applied = summary(data.exists ? data.form : undefined, form, data);
          const changes = toChanges(form, data);
          renew.current =
            form.enabled && changes.some((c) => c.config === 'network' && 'section' in c && c.section === data.peerSection);
          void (async () => {
            try {
              await saveProfiles(synced);
              setProfilesEdit(synced);
            } catch {
              // apply still runs; profiles stay dirty for another try
            }
            void apply(changes, { note: applied.join(' ') });
          })();
        }}
        onRevert={() => {
          setEdit(undefined);
          setProfilesEdit(undefined);
          setImported(undefined);
        }}
      />
      <Dialog
        open={renameId !== undefined}
        onOpenChange={(o) => {
          if (!o) setRenameId(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr('Rename profile')}</DialogTitle>
            <DialogDescription>{tr('A short name for this server, like USA or France.')}</DialogDescription>
          </DialogHeader>
          <Input
            value={renameValue}
            maxLength={64}
            onChange={(e) => {
              setRenameValue(e.target.value);
            }}
          />
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setRenameId(undefined);
              }}
            >
              {tr('Cancel')}
            </Button>
            <Button
              disabled={renameValue.trim() === '' || profiles === undefined || renameId === undefined}
              onClick={() => {
                if (profiles === undefined || renameId === undefined) return;
                setProfiles(renameProfile(profiles, renameId, renameValue));
                setRenameId(undefined);
              }}
            >
              {tr('Rename')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ImportDialog
        open={importing}
        onClose={() => {
          setImporting(false);
        }}
        onUse={useConf}
      />
      <Dialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr('Remove WireGuard client?')}</DialogTitle>
            <DialogDescription>
              {trNodes(
                'This deletes the VPN interface, keys, routing and firewall rules, kill switch{0}. All devices will connect directly to the internet. Turn off the client to keep its settings.{1}',
                data?.sqm === true ? tr(', and its Smart Queue') : '',
                dirty ? ' ' + tr('Unsaved changes will also be lost.') : '',
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setConfirmRemove(false);
              }}
            >
              {tr('Cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmRemove(false);
                if (data === undefined) return;
                setEdit(undefined);
                const changes = removal(data);
                const banipGlobal = data.present.banip?.find((section) => section['.name'] === 'global');
                restartBanip.current =
                  changes.some((change) => change.config === 'banip') && str(banipGlobal, 'ban_enabled') === '1';
                void apply(changes, {
                  note: tr('VPN client removed. All devices now connect directly to the internet.'),
                });
              }}
            >
              {tr('Remove')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
