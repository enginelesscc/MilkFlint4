// The router switches modes in the background. Keep polling across a
// brief disconnect so the page can show a successful switch or rollback.
import { tr, trNodes } from '@/lib/i18n';
import {
  CableIcon,
  CheckCircle2Icon,
  LaptopIcon,
  LoaderCircleIcon,
  NetworkIcon,
  RadioTowerIcon,
  RouterIcon,
  ServerOffIcon,
  TriangleAlertIcon,
  Undo2Icon,
  WifiIcon,
} from 'lucide-react';
import { type ReactElement, useCallback, useEffect, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useApply } from '@/hooks/use-apply';
import { useLoad } from '@/hooks/use-load';
import { href } from '@/lib/router';
import { refreshRouterMode, type RouterMode } from '@/lib/router-mode';
import { routerUrl } from '@/lib/router-url';
import { errorMessage } from '@/lib/utils';
import { Answer, AnswerCell, ChoiceCards, Figure, GoLink } from '@/components/page-kit';
import { MoreSettings } from '@/components/more-settings';
import { bridgeOffloadChange, getModeStatus, type LastSwitch, type ModeStatus, modeError, switchMode } from './api';
import { addressText, type ApForm, apAddress, initialForm, modeName, netmaskOf, prefixes, toRequest, validate } from './model';
import { BridgeField, ChangeItem, ModeChoice } from './parts';

const POLL_MS = 2000;
// Keep the most recent result visible after reconnecting.
const RECENT_S = 15 * 60;

/** How MilkFlint runs now, and whether that's working: the page's answer. */
function ModeAnswer({ status }: { status: ModeStatus }): ReactElement {
  const now = status.lan_now;
  if (status.mode === 'ap') {
    const up = now?.up === true;
    return (
      <Answer columns={3}>
        <AnswerCell title={tr('Mode now')} value={<Figure>{tr('Access point')}</Figure>}>
          {status.handmade === true
            ? tr('This mode was configured outside this page.')
            : tr('Your main router manages the network. MilkFlint provides Wi-Fi and extra LAN ports.')}
        </AnswerCell>
        <AnswerCell
          title={tr('On your main router’s network')}
          value={
            up ? <Badge variant="success">{tr('Connected')}</Badge> : <Badge variant="destructive">{tr('Not connected')}</Badge>
          }
        >
          {addressText(now) === undefined ? (
            tr('Waiting for an address.')
          ) : (
            <>
              {tr('At')} <span className="font-mono text-foreground">{addressText(now)}</span>
              {status.lan.proto === 'dhcp' ? tr(', from your main router.') : tr(', a fixed address.')}
            </>
          )}
        </AnswerCell>
        <AnswerCell title={tr('Main router')} value={<Figure>{now?.gateway ?? status.lan.gateway ?? '—'}</Figure>}>
          {tr('Manage IP addresses, the firewall and internet access on your main router.')}
        </AnswerCell>
      </Answer>
    );
  }
  const wan = status.uplink;
  const lanAddress = now?.ipaddr ?? status.lan.ipaddr;
  return (
    <Answer columns={3}>
      <AnswerCell title={tr('Mode now')} value={<Figure>Router</Figure>}>
        {tr('MilkFlint connects to the internet and runs your network.')}
      </AnswerCell>
      <AnswerCell
        title={tr('Internet (WAN port)')}
        value={
          wan?.up === true ? (
            <Badge variant="success">{tr('Connected')}</Badge>
          ) : (
            <Badge variant="destructive">{tr('Not connected')}</Badge>
          )
        }
        action={<GoLink href={href('internet')}>Internet</GoLink>}
      >
        {addressText(wan) === undefined ? (
          tr('Waiting for a WAN address.')
        ) : (
          <>
            {tr('At')} <span className="font-mono text-foreground">{addressText(wan)}</span>
            {wan?.gateway !== undefined && wan.gateway !== null && (
              <>
                {tr(', via')} <span className="font-mono text-foreground">{wan.gateway}</span>
              </>
            )}
            .
          </>
        )}
      </AnswerCell>
      <AnswerCell
        title={tr('MilkFlint address')}
        value={<Figure>{lanAddress ?? '—'}</Figure>}
        action={<GoLink href={href('lan')}>LAN</GoLink>}
      >
        {tr('Use this address to open the router settings.')}
      </AnswerCell>
    </Answer>
  );
}

/** Router mode, access point picked: its address on the main router's network, what changes, and the switch. */
function ToAccessPoint({
  status,
  busy,
  onSwitch,
}: {
  status: ModeStatus;
  busy: boolean;
  onSwitch: (form: ApForm) => void;
}): ReactElement {
  const [form, setForm] = useState(() => initialForm(status.uplink, status.bridge_offload));
  const errors = validate(form);
  const set = <K extends keyof ApForm>(key: K, value: ApForm[K]): void => {
    setForm((f) => ({ ...f, [key]: value }));
  };
  const port = status.wan_port ?? 'WAN';
  const network = status.uplink?.up === true ? addressText(status.uplink) : undefined;
  return (
    <Card>
      <CardHeading
        title={tr('Switch to access point mode')}
        description={tr('The router keeps your other settings so you can switch back later.')}
      />
      <CardContent className="flex flex-col gap-6">
        <section aria-labelledby="ap-address" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h3 id="ap-address" className="text-sm font-medium">
              {tr('Address in access point mode')}
            </h3>
            <p className="text-xs text-muted-foreground">
              {trNodes(
                'Use this address to reopen the settings.{0}',
                network !== undefined && (
                  <>
                    {' '}
                    {tr('Current WAN network:')} <span className="font-mono text-foreground">{network}</span>
                    {status.uplink?.gateway !== undefined && status.uplink.gateway !== null && (
                      <>
                        {tr(', gateway:')} <span className="font-mono text-foreground">{status.uplink.gateway}</span>
                      </>
                    )}
                    .
                  </>
                ),
              )}
            </p>
          </div>
          <ChoiceCards
            label={tr('MilkFlint address')}
            columns={2}
            value={form.proto}
            disabled={busy}
            onChange={(v) => {
              set('proto', v);
            }}
            options={[
              {
                value: 'dhcp',
                label: tr('From your main router'),
                hint: tr('Find the assigned address in your main router’s device list.'),
              },
              {
                value: 'static',
                label: tr('A fixed address'),
                hint: tr('Choose an unused address on the same network, outside your main router’s DHCP range.'),
              },
            ]}
          />
          {form.proto === 'static' && (
            <div className="divide-y">
              <Field id="ap-ipaddr" label={tr('IP address')} error={errors.ipaddr}>
                <Input
                  id="ap-ipaddr"
                  className="font-mono"
                  placeholder="192.168.0.2"
                  value={form.ipaddr}
                  aria-invalid={errors.ipaddr !== undefined}
                  onChange={(e) => {
                    set('ipaddr', e.target.value.trim());
                  }}
                />
              </Field>
              <Field id="ap-prefix" label={tr('Network size')}>
                <Select
                  value={form.prefix}
                  onValueChange={(v) => {
                    set('prefix', v);
                  }}
                >
                  <SelectTrigger id="ap-prefix">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {prefixes.map((p) => (
                      <SelectItem key={p} value={p}>
                        /{p} · {netmaskOf(Number(p))}
                      </SelectItem>
                    ))}
                    {!(prefixes as readonly string[]).includes(form.prefix) && (
                      <SelectItem value={form.prefix}>/{form.prefix}</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </Field>
              <Field id="ap-gateway" label={tr('Main router')} hint={tr('Its address on this network.')} error={errors.gateway}>
                <Input
                  id="ap-gateway"
                  className="font-mono"
                  placeholder="192.168.0.1"
                  value={form.gateway}
                  aria-invalid={errors.gateway !== undefined}
                  onChange={(e) => {
                    set('gateway', e.target.value.trim());
                  }}
                />
              </Field>
              <Field
                id="ap-dns"
                label={tr('DNS servers')}
                hint={tr('DNS servers for MilkFlint. Leave blank to use your main router.')}
                error={errors.dns}
              >
                <Input
                  id="ap-dns"
                  className="font-mono"
                  placeholder={form.gateway === '' ? '192.168.0.1' : form.gateway}
                  value={form.dns}
                  aria-invalid={errors.dns !== undefined}
                  onChange={(e) => {
                    set('dns', e.target.value);
                  }}
                />
              </Field>
            </div>
          )}
        </section>
        <section aria-labelledby="ap-changes" className="flex flex-col gap-1">
          <h3 id="ap-changes" className="text-sm font-medium">
            {tr('What changes')}
          </h3>
          <ul className="divide-y">
            <ChangeItem icon={CableIcon}>
              {trNodes(
                'The WAN port ({0}) becomes a LAN port. You can connect your main router to any LAN port.',
                <span className="font-mono">{port}</span>,
              )}
            </ChangeItem>
            <ChangeItem icon={ServerOffIcon}>
              {tr('MilkFlint stops assigning addresses on local networks. Your main router provides DHCP and IPv6 settings.')}
            </ChangeItem>
            <ChangeItem icon={RouterIcon}>
              {tr(
                'MilkFlint turns off Smart Queue on the WAN port, UPnP and guest Wi-Fi. Router settings disappear from the menu.',
              )}
            </ChangeItem>
            <ChangeItem icon={WifiIcon}>{tr('Your Wi-Fi networks keep their names and passwords.')}</ChangeItem>
            <ChangeItem icon={Undo2Icon}>
              {tr('MilkFlint returns to router mode if it cannot reach your main router within two minutes.')}
            </ChangeItem>
          </ul>
        </section>
        <div className="-mt-3">
          <MoreSettings summary={form.bridgeOffload && status.bridge_offload_available ? tr('faster bridging on') : undefined}>
            <BridgeField
              checked={form.bridgeOffload}
              available={status.bridge_offload_available}
              disabled={busy}
              onChange={(on) => {
                set('bridgeOffload', on);
              }}
            />
          </MoreSettings>
        </div>
      </CardContent>
      <CardFooter className="flex-wrap gap-x-4 gap-y-2">
        <Button
          disabled={busy || Object.keys(errors).length > 0}
          onClick={() => {
            onSwitch(form);
          }}
        >
          <RadioTowerIcon />
          {tr('Switch to access point mode')}
        </Button>
        <p className="text-xs text-muted-foreground">
          {tr('Switching modes briefly disconnects you. You can review the change first.')}
        </p>
      </CardFooter>
    </Card>
  );
}

/** Access point mode, router picked: what comes back, and the switch. */
function ToRouter({ status, busy, onSwitch }: { status: ModeStatus; busy: boolean; onSwitch: () => void }): ReactElement {
  const address = status.router_address ?? '192.168.1.1';
  const handmade = status.handmade === true;
  return (
    <Card>
      <CardHeading
        title={handmade ? tr('Switch to router mode') : tr('Back to router mode')}
        status={
          handmade
            ? tr('There are no saved router settings. MilkFlint will use the OpenWrt defaults.')
            : tr('MilkFlint will restore your saved router settings.')
        }
      />
      <CardContent className="flex flex-col gap-5">
        <section aria-labelledby="router-changes" className="flex flex-col gap-1">
          <h3 id="router-changes" className="text-sm font-medium">
            {tr('What changes')}
          </h3>
          <ul className="divide-y">
            <ChangeItem icon={NetworkIcon}>
              {trNodes('After the switch, open MilkFlint at {0}.', <span className="font-mono">{routerUrl(address)}</span>)}
            </ChangeItem>
            <ChangeItem icon={CableIcon}>{tr('Connect your modem or main router to the WAN port.')}</ChangeItem>
            <ChangeItem icon={RouterIcon}>
              {handmade
                ? tr('Faster bridging turns off.')
                : tr('MilkFlint restores DHCP, Smart Queue, UPnP and guest Wi-Fi settings. It turns off faster bridging.')}
            </ChangeItem>
            <ChangeItem icon={LaptopIcon}>{tr('Reconnect your device to MilkFlint over Wi-Fi or a LAN cable.')}</ChangeItem>
          </ul>
        </section>
      </CardContent>
      <CardFooter className="flex-wrap gap-x-4 gap-y-2">
        <Button disabled={busy} onClick={onSwitch}>
          <RouterIcon />
          {tr('Switch to router mode')}
        </Button>
        <p className="text-xs text-muted-foreground">
          {tr('Switching modes briefly disconnects you. You can review the change first.')}
        </p>
      </CardFooter>
    </Card>
  );
}

/** Access point mode as it is: the bridge fast path, applied as it's switched. */
function Bridging({ status, onReload }: { status: ModeStatus; onReload: () => void }): ReactElement {
  const onApplied = useCallback(() => {
    onReload();
  }, [onReload]);
  const { state, apply } = useApply(onApplied);
  const section = status.firewall_defaults;
  const toggle = (on: boolean): void => {
    if (section !== undefined && section !== null) void apply([bridgeOffloadChange(section, on)]);
  };
  return (
    <>
      <ApplyStatus state={state} />
      <Card>
        <CardHeading
          title={tr('Bridging')}
          description={tr(
            'Choose how the router connects its Ethernet ports and Wi-Fi networks. Changes take effect immediately.',
          )}
        />
        <CardContent>
          <BridgeField
            checked={status.bridge_offload}
            available={status.bridge_offload_available}
            disabled={state.phase === 'applying' || section === undefined || section === null}
            onChange={toggle}
          />
        </CardContent>
      </Card>
    </>
  );
}

type Progress =
  | { phase: 'idle' }
  | { phase: 'starting'; target: RouterMode }
  /** at: when it started by the browser's clock (for the countdown); routerAt: by the router's */
  | { phase: 'started'; target: RouterMode; seconds: number; at: number; routerAt: number; url: string | undefined }
  | { phase: 'error'; message: string };

/** The switch under way, and how the last one ended. */
function SwitchStatus({
  progress,
  status,
  reachable,
  now,
}: {
  progress: Progress;
  status: ModeStatus;
  reachable: boolean;
  now: number;
}): ReactElement | null {
  // during a switch, only its own outcome (an earlier one's is in the file until it starts)
  const last: LastSwitch | null | undefined =
    progress.phase === 'started' && (status.last?.started ?? 0) < progress.routerAt ? undefined : status.last;
  if (progress.phase === 'error') {
    return (
      <Alert variant="destructive" role="alert">
        <TriangleAlertIcon />
        <AlertTitle>{tr('Couldn’t start the switch')}</AlertTitle>
        <AlertDescription>{progress.message}</AlertDescription>
      </Alert>
    );
  }
  if (
    progress.phase === 'starting' ||
    (progress.phase === 'started' && last?.state !== 'failed' && last?.state !== 'done') ||
    (progress.phase === 'idle' && status.switching && last?.target !== undefined)
  ) {
    const target = progress.phase === 'idle' ? (last?.target ?? status.mode) : progress.target;
    const left = progress.phase === 'started' ? Math.max(0, Math.ceil(progress.seconds - (now - progress.at) / 1000)) : undefined;
    const url = progress.phase === 'started' ? progress.url : undefined;
    return (
      <Alert variant="info" role="status">
        <LoaderCircleIcon className="animate-spin" />
        <AlertTitle>{trNodes('Switching to {0} mode…', modeName(target))}</AlertTitle>
        <AlertDescription>
          <span>
            {reachable ? tr('The connection may drop briefly.') + ' ' : tr('The router is temporarily unreachable.') + ' '}
            {tr('Reconnect to Wi-Fi or reconnect the Ethernet cable. Then open MilkFlint')}{' '}
            {url !== undefined ? (
              <>
                {trNodes(
                  'at {0}',
                  <a href={url} className="font-medium text-foreground underline underline-offset-2">
                    {url}
                  </a>,
                )}
              </>
            ) : (
              tr('at the address listed for MilkFlint on your main router')
            )}
            .{' '}
            {left !== undefined &&
              (left > 0
                ? tr('If the connection fails, MilkFlint will restore the previous settings in about {0} seconds.', String(left))
                : tr('If you still cannot connect, try the previous address.'))}
          </span>
        </AlertDescription>
      </Alert>
    );
  }
  if (last?.state === 'failed' && last.finished !== undefined && status.now - last.finished < RECENT_S) {
    return (
      <Alert variant="warning">
        <Undo2Icon />
        <AlertTitle>{trNodes('Current mode: {0}', modeName(status.mode))}</AlertTitle>
        <AlertDescription>
          {trNodes(
            'Could not switch to {0} mode. {1}',
            modeName(last.target ?? 'ap'),
            last.error === undefined ? tr('The router did not report a reason.') : modeError(last.error),
          )}
        </AlertDescription>
      </Alert>
    );
  }
  if (last?.state === 'done' && last.finished !== undefined && status.now - last.finished < RECENT_S) {
    return (
      <Alert variant="success" role="status">
        <CheckCircle2Icon />
        <AlertTitle>{trNodes('In {0} mode', modeName(last.mode ?? status.mode))}</AlertTitle>
        {last.address !== undefined && last.address !== null && (
          <AlertDescription>
            {tr('At')} <span className="font-mono">{last.address}</span>.
          </AlertDescription>
        )}
      </Alert>
    );
  }
  return null;
}

export function ModePage(): ReactElement {
  const { data, error, loading, reload } = useLoad(getModeStatus);
  const [choice, setChoice] = useState<RouterMode>();
  const [pending, setPending] = useState<{ target: RouterMode; form?: ApForm }>();
  const [progress, setProgress] = useState<Progress>({ phase: 'idle' });
  const [live, setLive] = useState<{ status?: ModeStatus; reachable: boolean }>({ reachable: true });
  const [now, setNow] = useState(() => Date.now());

  const status = live.status ?? data;
  // Continue following the switch if the user reopens the page while it runs.
  const started =
    progress.phase === 'started' ? progress.routerAt : status?.switching === true ? (status.last?.started ?? 0) : undefined;
  useEffect(() => {
    if (started === undefined) return undefined;
    let cancelled = false;
    let pending = false;
    const t = window.setInterval(() => {
      setNow(Date.now());
      if (pending) return;
      pending = true;
      getModeStatus().then(
        (s) => {
          pending = false;
          if (cancelled || (s.last?.started !== undefined && s.last.started < started)) return;
          setLive({ status: s, reachable: true });
          if (s.switching) return;
          window.clearInterval(t);
          setChoice(undefined);
          setProgress({ phase: 'idle' });
          void refreshRouterMode();
        },
        () => {
          pending = false;
          if (!cancelled) setLive((l) => ({ ...l, reachable: false }));
        },
      );
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [started]);

  const current = status?.mode ?? 'router';
  const selected = choice ?? current;
  const busy = progress.phase === 'starting' || progress.phase === 'started' || status?.switching === true;

  const start = (target: RouterMode, form?: ApForm): void => {
    setPending(undefined);
    setProgress({ phase: 'starting', target });
    const address =
      target === 'ap' ? (form === undefined ? undefined : apAddress(form)) : (status?.router_address ?? '192.168.1.1');
    switchMode(target === 'ap' && form !== undefined ? toRequest(form) : { mode: 'router' }).then(
      ({ at, seconds }) => {
        setNow(Date.now());
        setProgress({
          phase: 'started',
          target,
          seconds,
          at: Date.now(),
          routerAt: at,
          url: address === undefined ? undefined : routerUrl(address),
        });
      },
      (err: unknown) => {
        setProgress({ phase: 'error', message: errorMessage(err) });
      },
    );
  };

  return (
    <>
      <PageHeader
        title={tr('Operating mode')}
        description={tr('Use the Flint 4 as your main router or as an access point on an existing network.')}
      />
      <div className="flex flex-col gap-4">
        {status !== undefined && <SwitchStatus progress={progress} status={status} reachable={live.reachable} now={now} />}
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading || status === undefined ? (
          <FormSkeleton />
        ) : (
          <>
            <ModeAnswer status={status} />
            <Card>
              <CardHeading
                title={tr('Router or access point')}
                status={
                  selected === current
                    ? tr('Select a mode to see what will change.')
                    : tr('Review the changes below before switching.')
                }
              />
              <CardContent>
                <ModeChoice value={selected} current={current} disabled={busy} onChange={setChoice} />
              </CardContent>
            </Card>
            {selected === 'ap' && current === 'router' && (
              <ToAccessPoint
                status={status}
                busy={busy}
                onSwitch={(form) => {
                  setPending({ target: 'ap', form });
                }}
              />
            )}
            {selected === 'router' && current === 'ap' && (
              <ToRouter
                status={status}
                busy={busy}
                onSwitch={() => {
                  setPending({ target: 'router' });
                }}
              />
            )}
            {selected === 'ap' && current === 'ap' && (
              <Bridging
                status={status}
                onReload={() => {
                  setLive({ reachable: true });
                  reload();
                }}
              />
            )}
          </>
        )}
      </div>
      <Dialog
        open={pending !== undefined}
        onOpenChange={(open) => {
          if (!open) setPending(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{trNodes('Switch to {0} mode?', modeName(pending?.target ?? 'ap'))}</DialogTitle>
            <DialogDescription>
              {pending?.target === 'ap'
                ? tr(
                    'After reconnecting, open MilkFlint {0}. If MilkFlint cannot reach your main router within two minutes, it will return to router mode.',
                    pending.form !== undefined && apAddress(pending.form) !== undefined
                      ? tr('at {0}', routerUrl(apAddress(pending.form) ?? ''))
                      : tr('at the address listed for MilkFlint on your main router'),
                  )
                : tr(
                    'Reconnect to MilkFlint over Wi-Fi or a LAN cable and open {0}. If the LAN fails to start, MilkFlint will return to access point mode.',
                    routerUrl(status?.router_address ?? '192.168.1.1'),
                  )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setPending(undefined);
              }}
            >
              {tr('Cancel')}
            </Button>
            <Button
              onClick={() => {
                if (pending !== undefined) start(pending.target, pending.form);
              }}
            >
              {tr('Switch')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
