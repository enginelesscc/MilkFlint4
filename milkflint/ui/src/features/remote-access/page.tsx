// WireGuard server and device profiles for the wg_in interface.
import { tr, trNodes } from '@/lib/i18n';
import {
  ChevronRightIcon,
  DownloadIcon,
  LoaderCircleIcon,
  PlusIcon,
  QrCodeIcon,
  Trash2Icon,
  TriangleAlertIcon,
  Undo2Icon,
} from 'lucide-react';
import { type ReactElement, type ReactNode, useCallback, useRef, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { EditorSheet } from '@/components/editor-sheet';
import { Field } from '@/components/field';
import { KeyInput } from '@/components/key-input';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { QrCode } from '@/components/qr-code';
import { SaveBar } from '@/components/save-bar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import { getWgStatus, isConnected, newKeys, renewInterface, type WgInterface, type WgPeer } from '@/lib/api/wireguard';
import { formatDuration } from '@/lib/format';
import { href } from '@/lib/router';
import { cn, errorMessage } from '@/lib/utils';
import { MoreSettings } from '@/components/more-settings';
import { loadServer } from './api';
import {
  confFileName,
  describe,
  drift,
  endpointHost,
  type Errors,
  moveTo,
  newPeerSection,
  nextPeerIp,
  type PeerForm,
  peerConfig,
  peerLabel,
  reachOf,
  removal,
  type ServerData,
  type ServerForm,
  subnetOf,
  summary,
  toChanges,
  validate,
} from './model';
import { CheckItem, Cell, NoWireGuard, Traffic } from './parts';
import { PEER_TYPE, SERVER } from './sections';
import { explain } from '@/components/explain';

type Tone = 'connected' | 'seen' | 'never' | 'paused' | 'off';

/** A device's state from the running interface, on the router's clock. */
function peerState(
  peer: PeerForm,
  status: WgPeer | undefined,
  now: number,
  running: boolean,
): { tone: Tone; text: string; from?: string } {
  if (!running) return { tone: 'off', text: tr('WireGuard server is off') };
  if (!peer.enabled || status === undefined) return { tone: 'paused', text: tr('Paused') };
  if (status.latest_handshake === 0) return { tone: 'never', text: tr('Never connected') };
  const from = status.endpoint === null ? undefined : status.endpoint.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  if (isConnected(status, now)) return { tone: 'connected', text: tr('Connected'), ...(from === undefined ? {} : { from }) };
  return { tone: 'seen', text: tr('Last connected {0} ago', formatDuration(now - status.latest_handshake)) };
}

function StateBadge({ tone, text }: { tone: Tone; text: string }): ReactElement {
  return (
    <Badge variant={tone === 'connected' ? 'success' : tone === 'seen' || tone === 'never' ? 'outline' : 'secondary'}>
      {text}
    </Badge>
  );
}

interface Row {
  peer: PeerForm;
  status: WgPeer | undefined;
  state: ReturnType<typeof peerState>;
}

/** The devices: a table on a wide screen, a list on a phone; a row opens its sheet. */
function Devices({
  rows,
  onOpen,
  onAdd,
}: {
  rows: readonly Row[];
  onOpen: (section: string) => void;
  onAdd: () => void;
}): ReactElement {
  const add = (
    <Button variant="outline" size="sm" onClick={onAdd}>
      <PlusIcon />
      {tr('Add a device')}
    </Button>
  );
  return (
    <Card className="pb-0">
      <CardHeading
        title={tr('Devices')}
        description={
          rows.length === 0
            ? tr('Each device gets its own key pair and connection profile.')
            : tr('Each device has a separate key pair. Select a device to view its QR code or download its configuration.')
        }
        action={add}
      />
      {rows.length === 0 ? (
        <CardContent className="border-t py-5">
          <p className="text-sm text-muted-foreground">{tr('No devices added yet.')}</p>
        </CardContent>
      ) : (
        <>
          <div className="hidden border-t lg:block">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2.5 pr-3 pl-5 font-medium">{tr('Device')}</th>
                  <th className="px-3 py-2.5 font-medium">{tr('Address')}</th>
                  <th className="px-3 py-2.5 font-medium">{tr('Now')}</th>
                  <th className="px-3 py-2.5 font-medium">{tr('Data transferred')}</th>
                  <th className="py-2.5 pr-5 pl-3">
                    <span className="sr-only">{tr('Open')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ peer, status, state }) => (
                  <tr
                    key={peer.section}
                    onClick={() => {
                      onOpen(peer.section);
                    }}
                    className={cn(
                      'cursor-pointer border-b last:border-b-0 hover:bg-muted/60',
                      !peer.enabled && 'text-muted-foreground',
                    )}
                  >
                    <td className="max-w-64 py-2.5 pr-3 pl-5 font-medium">
                      <span className="block truncate">{peerLabel(peer)}</span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs">{peer.ip}</td>
                    <td className="px-3 py-2.5">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <StateBadge tone={state.tone} text={state.text} />
                        {state.from !== undefined && (
                          <span className="text-xs text-muted-foreground">
                            {tr('from')} <span className="font-mono">{state.from}</span>
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">
                      {status === undefined || status.latest_handshake === 0 ? (
                        '–'
                      ) : (
                        <Traffic down={status.tx_bytes} up={status.rx_bytes} />
                      )}
                    </td>
                    <td className="py-1.5 pr-5 pl-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={tr('Open {0}', peerLabel(peer))}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpen(peer.section);
                        }}
                      >
                        <QrCodeIcon />
                        <ChevronRightIcon />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y border-t lg:hidden">
            {rows.map(({ peer, status, state }) => (
              <li key={peer.section}>
                <button
                  type="button"
                  onClick={() => {
                    onOpen(peer.section);
                  }}
                  className="flex w-full cursor-pointer items-center gap-3 px-5 py-3 text-left hover:bg-muted/60"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="flex min-w-0 items-baseline gap-2">
                      <span className="truncate text-sm font-medium">{peerLabel(peer)}</span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">{peer.ip}</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <StateBadge tone={state.tone} text={state.text} />
                      {status !== undefined && status.latest_handshake > 0 && (
                        <Traffic down={status.tx_bytes} up={status.rx_bytes} />
                      )}
                    </span>
                  </span>
                  <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/** A device's config for its WireGuard app: QR code, the text, a download. */
function DeviceConfig({ peer, form, data }: { peer: PeerForm; form: ServerForm; data: ServerData }): ReactElement {
  const [everything, setEverything] = useState(true);
  const conf = peerConfig(peer, form, data, everything);
  const download = (): void => {
    if (conf === undefined) return;
    const url = URL.createObjectURL(new Blob([conf], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = confFileName(peer);
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {tr(
          'In the WireGuard app, add a tunnel and scan the QR code or import the file. Both contain this device’s private key. Keep them private.',
        )}
      </p>
      <Field
        id="conf-everything"
        label={tr('Route all traffic through the VPN')}
        hint={
          everything
            ? tr('Use your home internet connection for all traffic from this device.')
            : tr('Only traffic to your home network uses the VPN. Other traffic uses the device’s local connection.')
        }
      >
        <Switch id="conf-everything" checked={everything} onCheckedChange={setEverything} />
      </Field>
      {conf === undefined ? (
        <Note tone="warning" icon={<TriangleAlertIcon />}>
          {peer.privateKey === ''
            ? tr('The router only has this device’s public key. Use the original configuration file on the device.')
            : tr('The WAN port has no address. Enter a public IP address or hostname under Server address.')}
        </Note>
      ) : (
        <>
          <div className="flex justify-center">
            <QrCode
              text={conf}
              label={tr('WireGuard QR code for {0}', peerLabel(peer))}
              className="size-64 max-w-full rounded-lg border"
            />
          </div>
          <pre className="overflow-x-auto rounded-lg border bg-muted p-3 font-mono text-xs leading-relaxed select-all">
            {conf}
          </pre>
          <Button variant="outline" className="self-start" onClick={download}>
            <DownloadIcon />
            {trNodes('Download {0}', confFileName(peer))}
          </Button>
        </>
      )}
    </div>
  );
}

/** A device's sheet: its name, whether it may connect, and its config once saved. Edits go into the page's form, saved with the save bar. */
function DeviceSheet({
  peer,
  row,
  form,
  saved,
  data,
  canShow,
  errors,
  onChange,
  onRemove,
  onClose,
}: {
  peer: PeerForm;
  row: Row | undefined;
  form: ServerForm;
  saved: ServerForm;
  data: ServerData;
  canShow: boolean;
  errors: Errors;
  onChange: (p: PeerForm) => void;
  onRemove: () => void;
  onClose: () => void;
}): ReactElement {
  const at = `peer-${peer.section}`;
  const state = row?.state;
  const connect = (
    <section className={cn('flex flex-col gap-3', !canShow && 'border-t pt-4')} aria-labelledby={`${at}-conf`}>
      <h3 id={`${at}-conf`} className="text-sm font-semibold">
        {tr('Connect this device')}
      </h3>
      {canShow ? (
        <DeviceConfig peer={peer} form={saved} data={data} />
      ) : (
        <Note tone="info" icon={<QrCodeIcon />}>
          {!saved.enabled && saved.peers.some((p) => p.section === peer.section)
            ? tr('Enable the WireGuard server to view the QR code or download the configuration file.')
            : tr('Save your changes to see the QR code and download the configuration file.')}
        </Note>
      )}
    </section>
  );
  return (
    <EditorSheet
      title={peerLabel(peer)}
      description={
        state === undefined ? undefined : (
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            {state.text}
            {state.from !== undefined && (
              <span className="text-xs">
                {tr('from')} <span className="font-mono">{state.from}</span>
              </span>
            )}
            {row?.status !== undefined && row.status.latest_handshake > 0 && (
              <Traffic down={row.status.tx_bytes} up={row.status.rx_bytes} />
            )}
          </span>
        )
      }
      status={
        <Button
          variant="ghost"
          className="text-destructive hover:bg-destructive-subtle hover:text-destructive"
          onClick={onRemove}
        >
          <Trash2Icon />
          {tr('Remove')}
        </Button>
      }
      actions={<Button onClick={onClose}>{tr('Done')}</Button>}
      onClose={onClose}
    >
      <div className="flex flex-col gap-6 px-6 py-4">
        {canShow && connect}
        <div className={cn('divide-y', canShow && 'border-t')}>
          <Field id={`${at}-name`} label={tr('Name')} hint={tr('A name to identify this device.')} error={errors[`${at}-name`]}>
            <Input
              id={`${at}-name`}
              value={peer.name}
              placeholder={peerLabel(peer)}
              maxLength={40}
              aria-invalid={errors[`${at}-name`] !== undefined}
              onChange={(e) => {
                onChange({ ...peer, name: e.target.value });
              }}
            />
          </Field>
          <Field
            id={`${at}-enabled`}
            label={tr('Allow connections')}
            hint={tr('Turn this off to block this device without deleting its keys.')}
          >
            <Switch
              id={`${at}-enabled`}
              checked={peer.enabled}
              onCheckedChange={(v) => {
                onChange({ ...peer, enabled: v });
              }}
            />
          </Field>
          <Field
            id={`${at}-ip`}
            label={tr('Device IP address')}
            status={tr('Tunnel subnet: {0}', subnetOf(form.address, form.prefix))}
            why={
              <>
                {trNodes(
                  'The router saves this address in {0} for peer {1} on {2}.',
                  <span className="font-mono">allowed_ips</span>,
                  <span className="font-mono">{peer.section}</span>,
                  SERVER,
                )}
                {peer.otherIps.length > 0 && (
                  <> {tr('Other addresses for this device stay the same ({0}).', peer.otherIps.join(', '))}</>
                )}
              </>
            }
            error={errors[`${at}-ip`]}
          >
            {errors[`${at}-ip`] === undefined ? (
              <span className="py-2 font-mono text-sm">{peer.ip}</span>
            ) : (
              <Input
                id={`${at}-ip`}
                value={peer.ip}
                aria-invalid
                className="max-w-48 font-mono"
                onChange={(e) => {
                  onChange({ ...peer, ip: e.target.value.trim() });
                }}
              />
            )}
          </Field>
          <Field
            id={`${at}-psk`}
            label={tr('Preshared key')}
            hint={tr('Use the same key on this device and the router. To stop using a preshared key, clear it on both.')}
            error={errors[`${at}-psk`]}
          >
            <KeyInput
              key={peer.section}
              id={`${at}-psk`}
              value={peer.presharedKey}
              error={errors[`${at}-psk`]}
              onChange={(presharedKey) => {
                onChange({ ...peer, presharedKey });
              }}
            />
          </Field>
          {errors[`${at}-key`] !== undefined && (
            <p className="py-3 text-xs font-medium text-destructive">{errors[`${at}-key`]}</p>
          )}
        </div>
        {!canShow && connect}
      </div>
    </EditorSheet>
  );
}

function AddSheet({ onClose, onAdd }: { onClose: () => void; onAdd: (name: string) => Promise<void> }): ReactElement {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const add = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      await onAdd(name.trim());
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditorSheet
      title={tr('Add a device')}
      description={tr('Each device has its own keys. You can pause or remove it independently. Save to display its QR code.')}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr('Cancel')}
          </Button>
          <Button disabled={name.trim() === '' || busy} onClick={() => void add()}>
            {busy && <LoaderCircleIcon className="animate-spin" />}
            {tr('Add')}
          </Button>
        </>
      }
      onClose={onClose}
    >
      <div className="px-6 py-2">
        <Field
          id="new-peer-name"
          label={tr('Name')}
          hint={tr('Enter a name you’ll recognise, such as Sam’s phone.')}
          error={error}
        >
          <Input
            id="new-peer-name"
            value={name}
            maxLength={40}
            onChange={(e) => {
              setName(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && name.trim() !== '' && !busy) void add();
            }}
          />
        </Field>
      </div>
    </EditorSheet>
  );
}

/** Whether a device outside can reach the router, and what to do when it can't. */
function reachText(form: ServerForm, data: ServerData): { badge: ReactElement; text: ReactNode } {
  const reach = reachOf(data.wan);
  const host = endpointHost(form, data);
  switch (reach) {
    case 'public':
      return {
        badge: <Badge variant="success">{tr('Reachable')}</Badge>,
        text: trNodes(
          'The router has a public IP address. Devices connect to {0}.',
          <span className="font-mono">{host === undefined ? data.wan.ipv4 : `${host}:${form.port}`}</span>,
        ),
      };
    case 'private':
      return {
        badge: <Badge variant="warning">{tr('Behind another router')}</Badge>,
        text: tr(
          'To allow incoming connections, forward UDP port {1} on the upstream router{0} to {2}.',
          data.wan.gateway === undefined ? '' : ` (${data.wan.gateway})`,
          form.port,
          data.wan.ipv4 ?? tr('this router'),
        ),
      };
    case 'shared':
      return {
        badge: <Badge variant="warning">{tr('Not reachable')}</Badge>,
        text: tr(
          'Your provider uses a shared IPv4 address (CGNAT). The WAN address {0} can’t accept incoming connections. Ask your provider for a public IPv4 address{1}.',
          data.wan.ipv4 ?? tr('a shared address'),
          data.wan.ipv6 === undefined
            ? ''
            : tr(', or use the router’s IPv6 address ({0}) if your devices support IPv6', data.wan.ipv6),
        ),
      };
    case 'none':
      return {
        badge: <Badge variant="warning">{tr('No address')}</Badge>,
        text: tr('The internet port has no IPv4 address right now.'),
      };
  }
}

/** The answer: on or off, how many devices are connected, and whether the internet can reach the router. */
function Answer({
  form,
  saved,
  data,
  rows,
  running,
  onToggle,
}: {
  form: ServerForm;
  saved: ServerForm;
  data: ServerData;
  rows: readonly Row[];
  running: WgInterface | undefined;
  onToggle: (v: boolean) => void;
}): ReactElement {
  // the devices as saved: one added here and not saved yet doesn't count
  const known = rows.filter((r) => saved.peers.some((p) => p.section === r.peer.section));
  const connected = known.filter((r) => r.state.tone === 'connected').length;
  const on = saved.enabled && data.exists;
  const reach = reachText(saved, data);
  const allowed = [
    saved.internet && tr('the internet through home'),
    saved.lan && tr('your home network'),
    saved.admin && tr('this router’s settings'),
    saved.between && tr('each other'),
  ].filter((x) => x !== false);
  return (
    <Card className="gap-0 py-0">
      <div className="flex flex-col gap-1.5 p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-lg font-semibold tracking-tight">
              {!on
                ? data.exists
                  ? tr('Server disabled')
                  : tr('Not set up yet')
                : known.length === 0
                  ? tr('No devices yet')
                  : connected === 0
                    ? tr('0 of {0} connected', String(known.length))
                    : tr(
                        '{0} of {1} {2} connected',
                        String(connected),
                        String(known.length),
                        known.length === 1 ? tr('device') : tr('devices'),
                      )}
            </h2>
            {/* the heading already says when it isn't set up */}
            {data.exists && (on ? <Badge variant="success">{tr('On')}</Badge> : <Badge variant="secondary">{tr('Off')}</Badge>)}
          </div>
          <Switch
            checked={form.enabled}
            onCheckedChange={(v) => {
              onToggle(v);
            }}
            aria-label={tr('Enable WireGuard server')}
          />
        </div>
        <p className="max-w-prose text-sm text-muted-foreground">
          {on
            ? running === undefined
              ? tr('WireGuard will listen on UDP port {0} when the interface starts.', saved.port)
              : tr('WireGuard listens on UDP port {0}.', saved.port)
            : data.exists
              ? tr('The server is off. You can turn it back on without replacing device keys.')
              : tr('Enable the server, add a device and save. Then scan the QR code in the WireGuard app.')}
        </p>
      </div>
      {on && (
        <div className="grid divide-y border-t md:grid-cols-2 md:divide-x md:divide-y-0">
          <Cell title={tr('External access')} status={reach.badge}>
            <p>{reach.text}</p>
          </Cell>
          <Cell
            title={tr('Allowed connections')}
            status={
              <span className="text-sm font-medium">
                {allowed.length === 0 ? tr('Only DNS on the router') : tr('{0} of 4', String(allowed.length))}
              </span>
            }
          >
            <p>
              {allowed.length === 0
                ? tr('Enable access under Settings to allow other connections.')
                : `${allowed.join(', ').replace(/^./, (c) => c.toUpperCase())}.`}
            </p>
          </Cell>
        </div>
      )}
    </Card>
  );
}

export function RemoteAccessPage(): ReactElement {
  const { data, error, loading, reload } = useLoad(loadServer);
  // a static IP from the provider doesn't change; DHCP and PPPoE addresses can
  const fixedAddress = data?.wan.proto === 'static';
  const [edit, setEdit] = useState<ServerForm>();
  const [open, setOpen] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [keyError, setKeyError] = useState<string>();
  const showAfter = useRef<string | undefined>(undefined);
  const { data: status, refresh: refreshStatus } = usePoll(getWgStatus, 5000);
  const renew = useRef(false);
  const onApplied = useCallback(() => {
    setEdit(undefined);
    setKeyError(undefined);
    refreshStatus();
    // a device added and saved: its sheet opens on its QR code
    if (showAfter.current !== undefined) setOpen(showAfter.current);
    showAfter.current = undefined;
    // devices added, changed or removed on a server that was already up
    if (renew.current)
      void renewInterface(SERVER)
        .catch(() => undefined)
        .finally(reload);
    else reload();
    renew.current = false;
  }, [reload, refreshStatus]);
  const { state, apply } = useApply(onApplied);

  const saved = data?.form;
  const form = edit ?? saved;
  const errors = form === undefined || data === undefined ? {} : validate(form, data);
  const dirty = edit !== undefined && JSON.stringify(edit) !== JSON.stringify(saved);
  const invalid = Object.keys(errors).length > 0;
  const fix = data === undefined || dirty ? [] : drift(data);
  const running = status?.interfaces.find((i) => i.name === SERVER);
  // the router's clock, which the handshakes are on
  const now = status?.now ?? 0;

  const set = <K extends keyof ServerForm>(key: K, value: ServerForm[K]): void => {
    if (form !== undefined) setEdit({ ...form, [key]: value });
  };
  const savedPeer = (p: PeerForm): boolean => saved?.peers.some((s) => JSON.stringify(s) === JSON.stringify(p)) === true;

  const save = async (): Promise<void> => {
    if (data === undefined || form === undefined) return;
    let f = form;
    setKeyError(undefined);
    // the server's own key, made the first time there's something to save
    if (f.privateKey === '' && (f.enabled || f.peers.length > 0)) {
      try {
        f = { ...f, privateKey: (await newKeys()).privateKey };
      } catch (err) {
        setKeyError(errorMessage(err));
        return;
      }
    }
    const applied = summary(data.exists ? data.form : undefined, f);
    showAfter.current = f.enabled
      ? f.peers.find((p) => !data.form.peers.some((s) => s.section === p.section))?.section
      : undefined;
    const changes = toChanges(f, data);
    const peers = new Set([...f.peers, ...data.form.peers].map((p) => p.section));
    renew.current =
      f.enabled &&
      changes.some(
        (c) => c.config === 'network' && ('section' in c ? peers.has(c.section) : c.op === 'add' && c.type === PEER_TYPE),
      );
    await apply(changes, { note: applied.join(' ') });
  };

  const addPeer = async (name: string): Promise<void> => {
    if (data === undefined || form === undefined) return;
    const ip = nextPeerIp(form);
    if (ip === undefined) throw new Error(tr('The tunnel’s network has no address left.'));
    const keys = await newKeys();
    const peer: PeerForm = {
      section: newPeerSection(form, data),
      name,
      ip,
      otherIps: [],
      enabled: true,
      publicKey: keys.publicKey,
      privateKey: keys.privateKey,
      presharedKey: keys.presharedKey,
    };
    // a first device turns it on: that's what it's for
    setEdit({ ...form, enabled: form.enabled || (!data.exists && form.peers.length === 0), peers: [...form.peers, peer] });
  };

  const rows: Row[] =
    form?.peers.map((p) => {
      const st = running?.peers.find((x) => x.public_key === p.publicKey);
      // added here and not saved yet: nothing to say about it
      if (saved?.peers.some((x) => x.section === p.section) !== true)
        return { peer: p, status: undefined, state: { tone: 'never', text: tr('Not saved yet') } };
      return { peer: p, status: st, state: peerState(p, st, now, running !== undefined) };
    }) ?? [];
  const openPeer = form?.peers.find((p) => p.section === open);

  return (
    <>
      <PageHeader
        title={tr('WireGuard server')}
        description={tr('Connect to your home network from a phone or laptop when you’re away.')}
      />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {keyError !== undefined && (
          <Alert variant="destructive">
            <TriangleAlertIcon />
            <AlertTitle>{tr('Couldn’t save')}</AlertTitle>
            <AlertDescription>{keyError}</AlertDescription>
          </Alert>
        )}
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || data === undefined || form === undefined || saved === undefined ? (
          <FormSkeleton />
        ) : !data.installed ? (
          <NoWireGuard />
        ) : (
          <>
            <Answer
              form={form}
              saved={saved}
              data={data}
              rows={rows}
              running={running}
              onToggle={(v) => {
                set('enabled', v);
              }}
            />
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
            <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
              <div className="flex min-w-0 flex-col gap-4">
                <Devices
                  rows={rows}
                  onOpen={setOpen}
                  onAdd={() => {
                    setAdding(true);
                  }}
                />
                <Card>
                  <CardHeading
                    title={tr('Settings')}
                    description={tr('Set the router’s public address and choose which networks remote devices can reach.')}
                  />
                  <CardContent className="flex flex-col">
                    <div className="divide-y border-t">
                      <Field
                        id="endpoint"
                        label={tr('Server address')}
                        {...explain(
                          tr(
                            'Enter a public IP address or hostname for the device profiles. Leave blank to use the router’s WAN address{0}. {1}',
                            data.wan.ipv4 === undefined ? '' : ` (${data.wan.ipv4})`,
                            fixedAddress
                              ? tr('The WAN address is static.')
                              : tr(
                                  'If your provider changes your IP address, use a Dynamic DNS hostname to avoid updating each device manually.',
                                ),
                          ),
                          ['milkflint.remote_access.endpoint'],
                        )}
                        error={errors['endpoint']}
                      >
                        <Input
                          id="endpoint"
                          value={form.endpoint}
                          placeholder={data.wan.ipv4 ?? 'home.example.com'}
                          aria-invalid={errors['endpoint'] !== undefined}
                          onChange={(e) => {
                            set('endpoint', e.target.value);
                          }}
                        />
                      </Field>
                      {!fixedAddress && (
                        <a className="block py-3.5 text-sm font-medium link underline-offset-4" href={href('dynamic-dns')}>
                          {tr('Configure Dynamic DNS')}
                        </a>
                      )}
                      {(
                        [
                          [
                            'internet',
                            tr('Internet access via VPN'),
                            tr('Allow devices to use your home internet connection through the tunnel.'),
                            tr('the forwarding {0}_wan', SERVER),
                          ],
                          [
                            'lan',
                            tr('Your home network'),
                            tr('Allow access to devices on your LAN, including printers and file servers.'),
                            tr('the forwarding {0}_lan', SERVER),
                          ],
                          [
                            'admin',
                            tr('This router’s settings'),
                            tr('Allow access to the web interface and SSH. DNS stays available when this is off.'),
                            tr('zone {0}’s input policy', SERVER),
                          ],
                          [
                            'between',
                            tr('VPN clients'),
                            tr('Allow VPN clients to communicate with one another.'),
                            tr('zone {0}’s forward policy', SERVER),
                          ],
                        ] as const
                      ).map(([key, label, hint, option]) => (
                        <Field
                          key={key}
                          id={`access-${key}`}
                          label={label}
                          hint={hint}
                          why={<>{trNodes('In the firewall: {0}.', option)}</>}
                        >
                          <Switch
                            id={`access-${key}`}
                            checked={form[key]}
                            onCheckedChange={(v) => {
                              set(key, v);
                            }}
                          />
                        </Field>
                      ))}
                    </div>
                    <MoreSettings
                      summary={
                        errors['port'] !== undefined || errors['address'] !== undefined
                          ? tr('Check the highlighted fields')
                          : tr('UDP {0}, tunnel {1}', form.port, subnetOf(form.address, form.prefix))
                      }
                    >
                      <Field
                        id="port"
                        label="Port"
                        hint={tr('UDP port used by WireGuard clients.')}
                        why={
                          <>
                            {trNodes(
                              'Changing the port requires a new profile on each device. The router updates {0} on interface {1} and firewall rule {2}.',
                              <span className="font-mono">listen_port</span>,
                              SERVER,
                              <span className="font-mono">{SERVER}_port</span>,
                            )}
                          </>
                        }
                        error={errors['port']}
                      >
                        <Input
                          id="port"
                          inputMode="numeric"
                          value={form.port}
                          className="max-w-32 tabular"
                          aria-invalid={errors['port'] !== undefined}
                          onChange={(e) => {
                            set('port', e.target.value.trim());
                          }}
                        />
                      </Field>
                      <Field
                        id="address"
                        label={tr('Tunnel address')}
                        hint={tr(
                          'The router’s VPN address. Clients receive addresses from {0}.',
                          subnetOf(form.address, form.prefix) === '' ? tr('its network') : subnetOf(form.address, form.prefix),
                        )}
                        why={
                          <>
                            {trNodes(
                              'Changing the subnet assigns new IP addresses. Update each device’s profile. The router stores the address in {0} on {1}.',
                              <span className="font-mono">addresses</span>,
                              SERVER,
                            )}
                          </>
                        }
                        error={errors['address']}
                      >
                        <Input
                          id="address"
                          value={form.address}
                          className="max-w-48 font-mono"
                          aria-invalid={errors['address'] !== undefined}
                          onChange={(e) => {
                            setEdit(moveTo(form, e.target.value.trim()));
                          }}
                        />
                      </Field>
                    </MoreSettings>
                  </CardContent>
                </Card>
              </div>

              <div className="flex flex-col gap-4">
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
                        'OpenWrt uses interface {0} with one peer per device. See the {1} for zone {2} and the {3} for DNS settings.',
                        SERVER,
                        <a href={`${href('firewall')}/zones`} className="font-medium link underline-offset-4">
                          {tr('Firewall page')}
                        </a>,
                        SERVER,
                        <a href={href('dns')} className="font-medium link underline-offset-4">
                          {tr('DNS page')}
                        </a>,
                      )}
                    </p>
                  </CardContent>
                </Card>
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
                    {tr('Remove WireGuard server')}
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
          void save();
        }}
        onRevert={() => {
          setEdit(undefined);
        }}
      />
      {data !== undefined && saved !== undefined && form !== undefined && openPeer !== undefined && (
        <DeviceSheet
          key={openPeer.section}
          peer={openPeer}
          row={rows.find((r) => r.peer.section === openPeer.section)}
          form={form}
          saved={saved}
          data={data}
          canShow={!dirty && savedPeer(openPeer) && data.form.enabled}
          errors={errors}
          onChange={(np) => {
            set(
              'peers',
              form.peers.map((x) => (x.section === openPeer.section ? np : x)),
            );
          }}
          onRemove={() => {
            set(
              'peers',
              form.peers.filter((x) => x.section !== openPeer.section),
            );
            setOpen(undefined);
          }}
          onClose={() => {
            setOpen(undefined);
          }}
        />
      )}
      {adding && (
        <AddSheet
          onClose={() => {
            setAdding(false);
          }}
          onAdd={addPeer}
        />
      )}
      <Dialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr('Remove WireGuard server?')}</DialogTitle>
            <DialogDescription>
              {trNodes(
                'This deletes the server, device keys and firewall rules. Existing profiles will stop working. To keep the profiles, turn off the server instead.{0}',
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
                showAfter.current = undefined;
                renew.current = false;
                void apply(removal(data), {
                  note: tr(
                    '{0} Deleted the WireGuard interface, its devices and its firewall zone and rules.',
                    data.form.enabled ? tr('Closed UDP port {0}.', data.form.port) : tr('The UDP port was already closed.'),
                  ),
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
