// 802.11s mesh via mesh11sd: role, shared identity, live peers, first-boot export.
import { CheckIcon, CopyIcon, DownloadIcon, RouterIcon, WaypointsIcon } from 'lucide-react';
import { type ReactElement, useCallback, useId, useMemo, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { GoLink } from '@/components/page-kit';
import { SaveBar } from '@/components/save-bar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { usePoll } from '@/hooks/use-poll';
import { getBoard } from '@/lib/api/system';
import { getConfig } from '@/lib/api/uci';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';
import { getMeshStatus, reloadMesh } from './api';
import { supports25RoamingMesh } from './compat';
import {
  encryptionLabel,
  firstBootScript,
  type GateEncryption,
  gateEncryptions,
  type MeshBand,
  type MeshForm,
  type MeshRole,
  readForm,
  toChanges,
  validateForm,
} from './model';

interface Data {
  form: MeshForm;
  mesh: Awaited<ReturnType<typeof getConfig>>;
  milkflint: Awaited<ReturnType<typeof getConfig>>;
  wireless: Awaited<ReturnType<typeof getConfig>>;
  compatible: boolean;
  versionLabel: string;
}

async function load(): Promise<Data> {
  const [mesh, milkflint, wireless, board] = await Promise.all([
    getConfig('mesh11sd'),
    getConfig('milkflint').catch(() => []),
    getConfig('wireless'),
    getBoard().catch(() => undefined),
  ]);
  const dist = board?.release?.distribution ?? 'OpenWrt';
  const ver = board?.release?.version ?? '?';
  return {
    form: readForm(mesh, milkflint),
    mesh,
    milkflint,
    wireless,
    compatible: supports25RoamingMesh(board),
    versionLabel: `${dist} ${ver}`,
  };
}

function copyText(text: string): void {
  if (window.isSecureContext && 'clipboard' in navigator) {
    void navigator.clipboard.writeText(text);
    return;
  }
  const t = document.createElement('textarea');
  t.value = text;
  document.body.append(t);
  t.select();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- plain-http fallback
  document.execCommand('copy');
  t.remove();
}

function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const ROLE_HELP: Record<MeshRole, string> = {
  'main-auto':
    'The router checks the WAN connection to choose its role. Connect the main router to your modem. Leave WAN disconnected on peers.',
  'main-fixed': 'Always use this router as the main mesh gateway, even when the WAN cable is disconnected.',
  peer: 'Use this router as a mesh access point. Leave WAN disconnected so mesh11sd keeps it in peer mode.',
};

export function MeshPage(): ReactElement {
  const id = useId();
  const { data, error, reload, loading } = useLoad(load);
  const [form, setForm] = useState<MeshForm | undefined>();
  const current = form ?? data?.form;
  const statusPoll = usePoll(getMeshStatus, 8000, data !== undefined ? 'on' : 'off');
  const status = statusPoll.data;
  const [sync, setSync] = useState<'idle' | 'pending' | 'failed'>('idle');
  const syncService = (): void => {
    setSync('pending');
    void reloadMesh()
      .then(() => {
        setSync('idle');
      })
      .catch(() => {
        setSync('failed');
      })
      .finally(() => {
        statusPoll.refresh();
        reload();
      });
  };
  const { state, apply, reset } = useApply(() => {
    setForm(undefined);
    syncService();
  });
  const [copied, setCopied] = useState(false);

  const dirty = useMemo(() => {
    if (data === undefined || current === undefined) return false;
    return JSON.stringify(current) !== JSON.stringify(data.form);
  }, [current, data]);

  const set = useCallback(
    <K extends keyof MeshForm>(key: K, value: MeshForm[K]) => {
      setForm((prev) => {
        const base = prev ?? data?.form;
        if (base === undefined) return prev;
        return { ...base, [key]: value };
      });
    },
    [data?.form],
  );

  const hasMeshInterface =
    data?.wireless.some((section) => section['.type'] === 'wifi-iface' && section['mode'] === 'mesh') ?? false;
  const disabling =
    data?.form.enabled === true &&
    current?.enabled === false &&
    JSON.stringify({ ...data.form, enabled: false }) === JSON.stringify(current);
  const gates = gateEncryptions(data?.wireless ?? []);
  const gateError = current === undefined ? undefined : validateForm(current, true, gates);
  const formError = current === undefined || disabling ? undefined : validateForm(current, hasMeshInterface, gates);
  const script = current === undefined || gateError !== undefined ? '' : firstBootScript(current);

  if (error !== undefined && data === undefined) {
    return (
      <>
        <PageHeader title="Mesh" description="Set up an 802.11s mesh network with mesh11sd." />
        <LoadError
          error={error}
          retry={() => {
            reload();
          }}
        />
      </>
    );
  }
  if (data === undefined || current === undefined) {
    return (
      <>
        <PageHeader title="Mesh" description="Set up an 802.11s mesh network with mesh11sd." />
        <FormSkeleton />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Mesh" description="Choose a role for this router, configure the mesh network and add access points." />

      {!data.compatible && (
        <Alert variant="destructive" className="mb-4">
          <AlertTitle>Check the OpenWrt version</AlertTitle>
          <AlertDescription>
            The mesh11sd setup script supports OpenWrt 25.12 or later and MilkFlint4 builds based on OpenWrt main. This device
            reports <code className="font-mono">{data.versionLabel}</code>.
          </AlertDescription>
        </Alert>
      )}

      {(sync === 'failed' ||
        (sync === 'idle' &&
          !dirty &&
          status?.installed === true &&
          status.enabled !== undefined &&
          (status.enabled !== data.form.enabled || status.running !== data.form.enabled))) && (
        <Alert variant="warning" className="mb-4">
          <AlertTitle>The mesh service does not match the saved settings</AlertTitle>
          <AlertDescription>
            <Button size="sm" variant="outline" onClick={syncService}>
              Apply saved service settings
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {current.enabled && current.autoConfig && (
        <Alert variant="warning" className="mb-4">
          <AlertTitle>Automatic mesh configuration is enabled</AlertTitle>
          <AlertDescription>
            Use this page to change the mesh role and network settings. Manual edits to the wireless or network configuration may
            be overwritten. Use <GoLink href={href('wifi-roaming')}>Wi-Fi roaming</GoLink> to help devices move between access
            points.
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-4 pb-24">
        <Card>
          <CardHeading
            title="Role"
            description="Select Main for the router connected to your internet provider. Use Peer for each additional access point."
          />
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              For a typical setup, select <strong className="text-foreground">Main · auto</strong> and connect the WAN port to
              your modem. Use the script below to set up additional access points.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  { role: 'main-auto' as const, label: 'Main · auto', Icon: RouterIcon },
                  { role: 'main-fixed' as const, label: 'Main · fixed', Icon: RouterIcon },
                  { role: 'peer' as const, label: 'Access point', Icon: WaypointsIcon },
                ] as const
              ).map(({ role, label, Icon }) => {
                const on = current.role === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      set('role', role);
                    }}
                    className={cn(
                      'flex flex-col items-start gap-2 rounded-lg border px-3 py-3 text-left transition-colors',
                      on ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/40',
                    )}
                  >
                    <Icon className={cn('size-5', on ? 'text-primary' : 'text-muted-foreground')} />
                    <span className="text-sm font-semibold text-foreground">{label}</span>
                    <span className="text-xs text-muted-foreground">{ROLE_HELP[role]}</span>
                  </button>
                );
              })}
            </div>
            {current.role === 'peer' && (
              <Alert variant="warning">
                <AlertTitle>Leave the WAN port disconnected</AlertTitle>
                <AlertDescription>
                  Automatic role detection stays enabled for access points. Connecting a WAN cable can make this node the main
                  router.
                </AlertDescription>
              </Alert>
            )}
            <Field
              id={`${id}-auto`}
              label="Auto-config (mesh11sd)"
              {...explain(
                'Let mesh11sd configure the network and wireless interfaces. Leave this off if you configured a mesh interface manually.',
                ['mesh11sd.setup.auto_config'],
              )}
            >
              <Switch
                id={`${id}-auto`}
                checked={current.autoConfig}
                onCheckedChange={(v) => {
                  set('autoConfig', v);
                }}
              />
            </Field>
            <Field
              id={`${id}-en`}
              label="mesh11sd daemon"
              status={
                status === undefined || status.error !== undefined ? (
                  <Badge variant="secondary">Status unavailable</Badge>
                ) : status.running === true ? (
                  <Badge variant="success">Running</Badge>
                ) : (
                  <Badge variant="secondary">Stopped</Badge>
                )
              }
              {...explain('Start mesh11sd now and at boot. Turning this off stops the service and disables automatic startup.', [
                'mesh11sd.setup.enabled',
              ])}
            >
              <Switch
                id={`${id}-en`}
                checked={current.enabled}
                onCheckedChange={(v) => {
                  set('enabled', v);
                }}
              />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeading
            title="Shared identity"
            description="Use the same settings on every node. You can copy them manually or use the setup script."
          />
          <CardContent className="flex flex-col gap-1">
            <Field
              id={`${id}-mid`}
              label="Mesh ID"
              {...explain('Enter the same name on every access point. The router uses it to generate the 802.11s mesh ID.', [
                'mesh11sd.setup.auto_mesh_id',
              ])}
            >
              <Input
                id={`${id}-mid`}
                value={current.autoMeshId}
                className="max-w-md font-mono"
                onChange={(e) => {
                  set('autoMeshId', e.target.value);
                }}
              />
            </Field>
            <Field
              id={`${id}-mkey`}
              label="Mesh key (optional)"
              {...explain(
                'An optional secret used to generate the mesh encryption key. If you set one, use the same value on all nodes.',
                ['mesh11sd.setup.auto_mesh_key'],
              )}
            >
              <Input
                id={`${id}-mkey`}
                type="password"
                autoComplete="new-password"
                value={current.autoMeshKey}
                className="max-w-md font-mono"
                onChange={(e) => {
                  set('autoMeshKey', e.target.value);
                }}
              />
            </Field>
            <Field
              id={`${id}-band`}
              label="Mesh band"
              {...explain(
                'Choose the band that connects the access points. Use the same band on every node. Nearby access points generally work well on 5 GHz. Try 2.4 GHz for longer distances or through walls.',
                ['mesh11sd.setup.auto_mesh_band'],
              )}
            >
              <Select
                value={current.band}
                onValueChange={(v) => {
                  set('band', v as MeshBand);
                }}
              >
                <SelectTrigger id={`${id}-band`} className="max-w-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2g">2.4 GHz (20 MHz)</SelectItem>
                  <SelectItem value="2g40">2.4 GHz (40 MHz)</SelectItem>
                  <SelectItem value="5g">5 GHz</SelectItem>
                  <SelectItem value="6g">6 GHz</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field
              id={`${id}-ssid`}
              label="Gate SSID base"
              {...explain(
                'The Wi-Fi name that devices see. The limit is 22 bytes with the MAC suffix or 30 bytes without it. mesh11sd removes spaces.',
                ['mesh11sd.setup.mesh_gate_base_ssid'],
              )}
            >
              <Input
                id={`${id}-ssid`}
                value={current.gateSsid}
                maxLength={current.ssidSuffix ? 22 : 30}
                className="max-w-md"
                onChange={(e) => {
                  set('gateSsid', e.target.value);
                }}
              />
            </Field>
            <Field
              id={`${id}-suffix`}
              label="SSID MAC suffix"
              {...explain(
                'Append the last four digits of each mesh MAC address to the network name. This helps identify access points during setup.',
                ['mesh11sd.setup.ssid_suffix_enable'],
              )}
            >
              <Switch
                id={`${id}-suffix`}
                checked={current.ssidSuffix}
                onCheckedChange={(v) => {
                  set('ssidSuffix', v);
                }}
              />
            </Field>
            <Field
              id={`${id}-enc`}
              label="Gate encryption"
              {...explain(
                'mesh11sd uses one security mode for every gate access point. Choose WPA3 SAE for a password or OWE to encrypt traffic while allowing anyone nearby to join.',
                ['mesh11sd.setup.mesh_gate_encryption'],
              )}
            >
              <Select
                value={current.gateEncryption}
                onValueChange={(v) => {
                  set('gateEncryption', v as GateEncryption);
                }}
              >
                <SelectTrigger id={`${id}-enc`} className="max-w-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {!gates.includes(current.gateEncryption) && (
                    <SelectItem value={current.gateEncryption} disabled>
                      {encryptionLabel(current.gateEncryption)} (unsupported)
                    </SelectItem>
                  )}
                  {gates.map((v) => (
                    <SelectItem key={v} value={v}>
                      {encryptionLabel(v)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {current.gateEncryption !== '0' && current.gateEncryption !== '4' && (
              <Field
                id={`${id}-gkey`}
                label="Gate key"
                {...explain('Use the same Wi-Fi password on every access point that shares this network.', [
                  'mesh11sd.setup.mesh_gate_key',
                ])}
              >
                <Input
                  id={`${id}-gkey`}
                  type="password"
                  autoComplete="new-password"
                  value={current.gateKey}
                  className="max-w-md font-mono"
                  onChange={(e) => {
                    set('gateKey', e.target.value);
                  }}
                />
              </Field>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeading title="Topology" description="View this router and its connected mesh peers." />
          <CardContent className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              The map shows this router’s role and its peers. Signal strength improves as dBm approaches zero. Lower routing
              metrics indicate a preferred path.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{status?.local?.hostname ?? 'This node'}</Badge>
              {status?.running === true &&
                status.local?.portalType !== undefined &&
                status.local.portalType !== null &&
                status.local.portalType !== '' && (
                  <Badge variant="outline">
                    {status.local.portalType === 'MRP'
                      ? 'Main'
                      : status.local.portalType === 'MPE'
                        ? 'Peer'
                        : status.local.portalType}
                  </Badge>
                )}
              {status?.error === undefined && status?.installed === false && (
                <Badge variant="warning">mesh11sd is not installed</Badge>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {(status?.peers ?? []).length === 0 && (
                <p className="text-sm text-muted-foreground sm:col-span-2">
                  No peers connected. Check that the mesh ID, key and band match on all access points. Allow a minute after
                  startup for peers to appear.
                </p>
              )}
              {(status?.peers ?? []).map((p) => (
                <div key={p.id ?? p.mac ?? '?'} className="flex flex-col gap-1 rounded-lg border px-3 py-2 text-sm">
                  <div className="flex items-center gap-2">
                    <WaypointsIcon className="size-4 text-muted-foreground" />
                    <span className="font-medium">{p.hostname ?? p.mac ?? p.id ?? 'Peer'}</span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-muted-foreground">
                    {p.role !== undefined && p.role !== null && p.role !== '' && <span>{p.role}</span>}
                    {p.mac !== undefined && p.mac !== null && p.mac !== '' && <span>{p.mac}</span>}
                    {p.signal !== null && p.signal !== undefined && <span>{p.signal} dBm</span>}
                    {p.metric !== null && p.metric !== undefined && <span>metric {p.metric}</span>}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeading
            title="Deploy other APs"
            description="Add the first-boot script to an OpenWrt 25.12 or later image for another access point."
          />
          <CardContent className="flex flex-col gap-3">
            <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
              <li>
                Open{' '}
                <a
                  className="link underline-offset-2 hover:underline"
                  href="https://firmware-selector.openwrt.org"
                  target="_blank"
                  rel="noreferrer"
                >
                  firmware-selector.openwrt.org
                </a>
                , choose the access point model and OpenWrt <strong className="text-foreground">25.12+</strong>.
              </li>
              <li>
                In the package list, replace the basic wpad package and add the mesh packages using{' '}
                <code className="font-mono text-foreground">-wpad-basic-mbedtls wpad-mbedtls mesh11sd ip-full vxlan</code>.
              </li>
              <li>Paste the script into the first-boot field, request the build and install it on the new access point.</li>
              <li>
                Start the new access point with <strong className="text-foreground">WAN unplugged</strong>. Only the main router
                needs a WAN connection. Check that the mesh ID and band match.
              </li>
              <li>
                The script leaves <code className="font-mono text-foreground">mesh11sd</code> disabled. To start it, configure a
                mesh interface manually or enable auto-configuration, then enable and start the service. The script includes the
                commands.
              </li>
              <li>
                Then open <GoLink href={href('wifi-roaming')}>Wi-Fi roaming</GoLink> and enable the same Fast Transition options
                on every gate SSID.
              </li>
            </ol>
            <pre className="max-h-56 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-5">
              {gateError ?? script}
            </pre>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={script === ''}
                onClick={() => {
                  copyText(script);
                  setCopied(true);
                  window.setTimeout(() => {
                    setCopied(false);
                  }, 1500);
                }}
              >
                {copied ? <CheckIcon /> : <CopyIcon />} {copied ? 'Copied' : 'Copy first-boot script'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={script === ''}
                onClick={() => {
                  downloadText('milkflint-mesh-firstboot.sh', script);
                }}
              >
                <DownloadIcon /> Download
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {formError !== undefined && (
        <p className="mb-2 text-sm text-destructive" role="status">
          {formError}
        </p>
      )}

      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying' || sync === 'pending'}
        invalid={loading || formError !== undefined || !data.compatible}
        onSave={() => {
          if (formError !== undefined || !data.compatible) return;
          void apply(toChanges(current, data.mesh, data.milkflint));
        }}
        onRevert={() => {
          setForm(undefined);
          reset();
        }}
      />
      <ApplyStatus
        state={
          sync === 'pending'
            ? { phase: 'applying' }
            : sync === 'failed'
              ? { phase: 'failed', message: 'Settings saved. mesh11sd could not apply them.' }
              : state
        }
      />
    </>
  );
}
