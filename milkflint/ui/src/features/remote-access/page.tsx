// Remote access: a WireGuard server on the router (wg_in) that phones and
// laptops connect to from anywhere. It opens on the answer (on or off, the
// devices and when each last connected, and whether the internet can reach
// the router at all), then the devices, a side sheet each with its QR code
// and .conf file, then the settings. "What this sets up" says in words what
// a save will do; the save result says what it did.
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
  if (!running) return { tone: 'off', text: tr('Remote access is off') };
  if (!peer.enabled || status === undefined) return { tone: 'paused', text: tr('Paused') };
  if (status.latest_handshake === 0) return { tone: 'never', text: tr('Never connected yet') };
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
            ? tr('Add a device to create its own keys and connection profile.')
            : tr('Each device has a separate key pair. Select a device to view its QR code or download its configuration.')
        }
        action={add}
      />
      {rows.length === 0 ? (
        <CardContent className="border-t py-5">
          <p className="text-sm text-muted-foreground">
            {tr('No device is set up. Add one, save, then scan its QR code in the WireGuard app.')}
          </p>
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
                  <th className="px-3 py-2.5 font-medium">{tr('Carried')}</th>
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
          'In the WireGuard app (App Store, Google Play, wireguard.com for computers): add a tunnel, then scan this code or import the file. It holds the device’s own key, so keep it to that device.',
        )}
      </p>
      <Field
        id="conf-everything"
        label={tr('Send all its traffic through home')}
        hint={
          everything
            ? tr('Safe on any Wi-Fi: everything goes through your connection.')
            : tr('Only your home network goes through; the rest goes out where the device is.')
        }
      >
        <Switch id="conf-everything" checked={everything} onCheckedChange={setEverything} />
      </Field>
      {conf === undefined ? (
        <Note tone="warning" icon={<TriangleAlertIcon />}>
          {peer.privateKey === ''
            ? tr('It was set up elsewhere with only its public key, so its config can’t be made here: its own device has it.')
            : tr(
                'There’s no address for devices to connect to yet: the internet port has none. Set one under “Address devices connect to”.',
              )}
        </Note>
      ) : (
        <>
          <div className="flex justify-center">
            <QrCode
              text={conf}
              label={tr('QR code with the WireGuard config for {0}', peerLabel(peer))}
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
        {tr('Connect it')}
      </h3>
      {canShow ? (
        <DeviceConfig peer={peer} form={saved} data={data} />
      ) : (
        <Note tone="info" icon={<QrCodeIcon />}>
          {!saved.enabled && saved.peers.some((p) => p.section === peer.section)
            ? tr('Its QR code and config file show here while Remote access is on.')
            : tr('Save first: its QR code and config file show here once the settings are saved.')}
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
          <Field id={`${at}-name`} label="Name" hint={tr('What this page calls it.')} error={errors[`${at}-name`]}>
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
            label={tr('May connect')}
            hint={tr('Off pauses it: its key stops working until you turn it back on.')}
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
            label={tr('Address in the tunnel')}
            status={`In ${subnetOf(form.address, form.prefix)}.`}
            why={
              <>
                {tr('Its')} <span className="font-mono">allowed_ips</span> {tr('on peer')}{' '}
                <span className="font-mono">{peer.section}</span> {tr('of')} {SERVER}
                {peer.otherIps.length > 0
                  ? tr(', with {0} retained from the existing configuration', peer.otherIps.join(', '))
                  : ''}
                .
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
        <Field id="new-peer-name" label="Name" hint={tr('What this page calls it, e.g. Sam’s phone.')} error={error}>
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
        text: (
          <>
            {tr('Devices connect to')}{' '}
            <span className="font-mono">{host === undefined ? data.wan.ipv4 : `${host}:${form.port}`}</span>
            {tr(', the router’s own public address')}
            {form.endpoint.trim() === '' ? '' : ' ' + tr('(by its name)')}
            {tr('. Nothing needs forwarding anywhere else.')}
          </>
        ),
      };
    case 'private':
      return {
        badge: <Badge variant="warning">{tr('Behind another router')}</Badge>,
        text: tr(
          'On that router{0}, forward UDP port {1} to {2}, or devices can’t connect from outside.',
          data.wan.gateway === undefined ? '' : ` (${data.wan.gateway})`,
          form.port,
          data.wan.ipv4 ?? tr('this router'),
        ),
      };
    case 'shared':
      return {
        badge: <Badge variant="warning">{tr('Not reachable')}</Badge>,
        text: tr(
          'Your provider shares one public address between customers (CGNAT: the internet port has {0}), so nothing outside can start a connection to this router. Ask your provider for a public IPv4 address{1}.',
          data.wan.ipv4 ?? tr('a shared address'),
          data.wan.ipv6 === undefined
            ? ''
            : tr(
                ', or set the address devices connect to to this router’s IPv6 address ({0}) for devices that have IPv6',
                data.wan.ipv6,
              ),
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
                  ? tr('No port is open')
                  : tr('Not set up yet')
                : known.length === 0
                  ? tr('No devices yet')
                  : connected === 0
                    ? tr('No device connected now, {0} set up', String(known.length))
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
            aria-label={tr('Remote access on')}
          />
        </div>
        <p className="max-w-prose text-sm text-muted-foreground">
          {on
            ? tr(
                'WireGuard answers at UDP port {0}{1}.',
                saved.port,
                running === undefined ? tr(', once its interface is up') : '',
              )
            : data.exists
              ? tr('No device can connect. Turn it on to open its port again; the devices keep their keys.')
              : tr('Turn it on, add a phone or a laptop, save, then scan its QR code in the WireGuard app.')}
        </p>
      </div>
      {on && (
        <div className="grid divide-y border-t md:grid-cols-2 md:divide-x md:divide-y-0">
          <Cell title={tr('From outside')} status={reach.badge}>
            <p>{reach.text}</p>
          </Cell>
          <Cell
            title={tr('Devices can reach')}
            status={
              <span className="text-sm font-medium">
                {allowed.length === 0 ? tr('Only DNS on the router') : tr('{0} of 4', String(allowed.length))}
              </span>
            }
          >
            <p>
              {allowed.length === 0
                ? tr('Nothing else: each switch under Settings is off.')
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
  const renew = useRef(false);
  const onApplied = useCallback(() => {
    setEdit(undefined);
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
  }, [reload]);
  const { state, apply } = useApply(onApplied);
  const status = usePoll(getWgStatus, 5000).data;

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
      <PageHeader title={tr('Remote access')} description={tr('Connect to your home network over WireGuard when you’re away.')} />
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
                <AlertTitle>{tr('Changed outside this page')}</AlertTitle>
                <AlertDescription>
                  {tr('Some of its parts were changed outside this page or on the Firewall page (')}
                  {[...new Set(fix.map((c) => ('section' in c ? c.section : c.config)))].join(', ')}
                  {tr('). Saving here puts them back as this page sets them.')}
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    disabled={state.phase === 'applying'}
                    onClick={() => {
                      void apply(fix, { note: tr('Put its parts back as this page sets them.') });
                    }}
                  >
                    <Undo2Icon />
                    {tr('Put back')}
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
                        label={tr('Address devices connect to')}
                        {...explain(
                          tr(
                            'Empty: this router’s internet address{0}. It goes into each device’s config (its file or QR code), so it’s the address devices dial. {1} OpenWrt has no option for this, so MilkFlint saves it in its own settings.',
                            data.wan.ipv4 === undefined ? '' : ` (${data.wan.ipv4})`,
                            fixedAddress
                              ? tr('Your provider gives this router a fixed address, so devices can rely on it.')
                              : tr(
                                  'Your provider hands this address out and can change it, and devices then stop connecting until they get a new config: until MilkFlint has dynamic DNS (below), remote access is dependable with a static IP from your provider, or a hostname you keep up to date yourself.',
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
                      {/* not built yet: said here so the address above is chosen knowing it */}
                      <div className="@container">
                        <div className="grid gap-2 py-3.5 @min-[40rem]:grid-cols-[minmax(10rem,15rem)_minmax(0,1fr)] @min-[40rem]:gap-8">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-medium @min-[40rem]:pt-2">
                            {tr('Dynamic DNS')}
                            <Badge variant="outline">{tr('Coming soon')}</Badge>
                          </p>
                          <p className="max-w-prose text-sm text-muted-foreground @min-[40rem]:pt-2">
                            {trNodes(
                              'Will keep a hostname pointing at your internet address, so devices still find home after your provider changes it. {0}',
                              fixedAddress
                                ? tr('Your address is fixed, so you don’t need it.')
                                : tr('Until then, remote access is dependable with a static IP from your provider.'),
                            )}
                          </p>
                        </div>
                      </div>
                      {(
                        [
                          [
                            'internet',
                            tr('Internet through home'),
                            tr('For devices whose config sends all their traffic home: safe browsing on any Wi-Fi.'),
                            tr('the forwarding {0}_wan', SERVER),
                          ],
                          [
                            'lan',
                            tr('Your home network'),
                            tr('Devices, printers and drives at home, as if the device were there.'),
                            tr('the forwarding {0}_lan', SERVER),
                          ],
                          [
                            'admin',
                            tr('This router’s settings'),
                            tr('MilkFlint and SSH, from anywhere. Off, devices still get DNS from it.'),
                            tr('zone {0}’s input policy', SERVER),
                          ],
                          [
                            'between',
                            tr('Each other'),
                            tr('Devices connected this way reach one another.'),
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
                          ? tr('Something to fix here')
                          : tr('UDP {0}, tunnel {1}', form.port, subnetOf(form.address, form.prefix))
                      }
                    >
                      <Field
                        id="port"
                        label="Port"
                        hint={tr('UDP. Devices’ configs carry it.')}
                        why={
                          <>
                            {tr('Changing it means giving each device its config again. It’s')}{' '}
                            <span className="font-mono">listen_port</span> {tr('on interface')} {SERVER}
                            {tr(', and the rule')} <span className="font-mono">{SERVER}_port</span> {tr('that opens it.')}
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
                          'The router’s address inside the tunnel; devices get others in {0}.',
                          subnetOf(form.address, form.prefix) === '' ? tr('its network') : subnetOf(form.address, form.prefix),
                        )}
                        why={
                          <>
                            {tr('Changing it renumbers the devices, and each needs its config again. It’s')}{' '}
                            <span className="font-mono">{tr('addresses')}</span> {tr('on interface')} {SERVER}.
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
                  <CardHeading title={tr('What this sets up')} status={dirty ? tr('Once saved.') : tr('As saved.')} />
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
                        'This uses OpenWrt’s standard WireGuard interface ({0}, with a peer per device) and firewall zone. On the {1} it’s zone {2}; DNS follows the {3}.',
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
                    {tr('Remove remote access')}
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
            <DialogTitle>{tr('Remove remote access?')}</DialogTitle>
            <DialogDescription>
              {trNodes(
                'The WireGuard interface, every device’s keys, its firewall zone and rules are removed, and every device’s config stops working. To only pause it, turn it off instead.{0}',
                dirty ? ' ' + tr('Changes you haven’t saved are dropped too.') : '',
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
                void apply(removal(data), {
                  note: tr(
                    '{0} Deleted the WireGuard interface, its devices and its firewall zone and rules.',
                    data.form.enabled ? tr('Closed UDP port {0}.', data.form.port) : tr('Nothing was open.'),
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
