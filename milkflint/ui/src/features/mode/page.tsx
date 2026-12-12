// Operating mode: MilkFlint as the main router, or as an access point on
// another router's network. It opens on how it runs now and whether that's
// working, then the two modes to pick from with their diagrams; picking the
// other shows what the switch changes and the button that starts it (the
// router does it in the background, and goes back by itself if the new mode
// doesn't work). In access point mode the bridge fast path can be turned on.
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
import { bridgeOffloadChange, getModeStatus, type LastSwitch, type ModeStatus, switchMode } from './api';
import { addressText, type ApForm, apAddress, initialForm, modeName, netmaskOf, prefixes, toRequest, validate } from './model';
import { BridgeField, ChangeItem, ModeChoice } from './parts';

const POLL_MS = 2000;
// a failed switch is worth a word on the page for this long afterwards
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
            : tr('Your main router runs the network; MilkFlint adds its Wi-Fi and ports.')}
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
          {tr('Its own settings page runs addresses, the firewall and the internet connection.')}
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
          tr('No address on it yet.')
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
        title={tr('Its address')}
        value={<Figure>{lanAddress ?? '—'}</Figure>}
        action={<GoLink href={href('lan')}>LAN</GoLink>}
      >
        {tr('Where your devices find it, and this page.')}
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
              {tr('Its address after the switch')}
            </h3>
            <p className="text-xs text-muted-foreground">
              {trNodes(
                'Where you’ll open this page.{0}',
                network !== undefined && (
                  <>
                    {' '}
                    {tr('The WAN port is on your main router’s network now, at')}{' '}
                    <span className="font-mono text-foreground">{network}</span>
                    {status.uplink?.gateway !== undefined && status.uplink.gateway !== null && (
                      <>
                        {tr(', with the router at')} <span className="font-mono text-foreground">{status.uplink.gateway}</span>
                      </>
                    )}
                    .
                  </>
                ),
              )}
            </p>
          </div>
          <ChoiceCards
            label={tr('Its address')}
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
                hint: tr('Its DHCP server gives MilkFlint an address: look for MilkFlint in its list of devices.'),
              },
              {
                value: 'static',
                label: tr('A fixed address'),
                hint: tr('One you pick on its network, outside the range its DHCP server hands out, so it always answers there.'),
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
                hint={tr('For MilkFlint’s own lookups. Blank: your main router.')}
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
              {tr('The WAN port (')}
              <span className="font-mono">{port}</span>
              {tr(') becomes one more LAN port. Plug your main router into it, or into any port.')}
            </ChangeItem>
            <ChangeItem icon={ServerOffIcon}>
              {tr('MilkFlint stops handing out addresses and IPv6 settings: your main router does that for every device.')}
            </ChangeItem>
            <ChangeItem icon={RouterIcon}>
              {tr(
                'Smart Queue, UPnP and guest Wi-Fi turn off. Their pages leave the menu, with the others only a router needs: Internet, LAN, IPv6, Firewall, DNS, VPN and Data usage.',
              )}
            </ChangeItem>
            <ChangeItem icon={WifiIcon}>{tr('Your Wi-Fi networks keep their names and passwords.')}</ChangeItem>
            <ChangeItem icon={Undo2Icon}>
              {tr('If MilkFlint can’t reach your main router within two minutes, it goes back to router mode by itself.')}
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
        <p className="text-xs text-muted-foreground">{tr('This page loses its connection; it asks first.')}</p>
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
            ? tr('This access point was set up outside this page, so MilkFlint takes OpenWrt’s router settings.')
            : tr('MilkFlint takes back the settings it had before.')
        }
      />
      <CardContent className="flex flex-col gap-5">
        <section aria-labelledby="router-changes" className="flex flex-col gap-1">
          <h3 id="router-changes" className="text-sm font-medium">
            {tr('What changes')}
          </h3>
          <ul className="divide-y">
            <ChangeItem icon={NetworkIcon}>
              {handmade ? tr('Its own network') : tr('Its own network again')}
              {tr(', at')} <span className="font-mono">{routerUrl(address)}</span>
              {tr(', with its DHCP server')}
              {handmade ? tr(', its firewall and IPv6 settings, turned on if they were off') : ''}.
            </ChangeItem>
            <ChangeItem icon={CableIcon}>
              {tr(
                'The WAN port goes back to the internet (or to your main router, as its internet). Move the cable if it’s in a LAN port.',
              )}
            </ChangeItem>
            <ChangeItem icon={RouterIcon}>
              {handmade
                ? tr('Faster bridging turns off.')
                : tr('Smart Queue, UPnP and guest Wi-Fi come back as they were. Faster bridging turns off.')}
            </ChangeItem>
            <ChangeItem icon={LaptopIcon}>{tr('Your device then needs MilkFlint’s Wi-Fi or a LAN port to reach it.')}</ChangeItem>
          </ul>
        </section>
      </CardContent>
      <CardFooter className="flex-wrap gap-x-4 gap-y-2">
        <Button disabled={busy} onClick={onSwitch}>
          <RouterIcon />
          {tr('Switch to router mode')}
        </Button>
        <p className="text-xs text-muted-foreground">{tr('This page loses its connection; it asks first.')}</p>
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
          title="Bridging"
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
  if (progress.phase === 'starting' || (progress.phase === 'started' && last?.state !== 'failed' && last?.state !== 'done')) {
    const target = progress.target;
    const left = progress.phase === 'started' ? Math.max(0, Math.ceil(progress.seconds - (now - progress.at) / 1000)) : undefined;
    const url = progress.phase === 'started' ? progress.url : undefined;
    return (
      <Alert variant="info" role="status">
        <LoaderCircleIcon className="animate-spin" />
        <AlertTitle>{trNodes('Switching to {0} mode…', modeName(target))}</AlertTitle>
        <AlertDescription>
          <span>
            {reachable
              ? tr('This page stops answering in a moment.') + ' '
              : tr('This page has lost the router, as expected.') + ' '}
            {tr('Reconnect your device (rejoin the Wi-Fi, or unplug and replug the cable), then open MilkFlint')}{' '}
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
              tr('at the address your main router gives it (look for MilkFlint in its list of devices)')
            )}
            .{' '}
            {left !== undefined &&
              (left > 0
                ? tr(
                    'If the new mode doesn’t work, it goes back by itself in about {0} s, and this page works again.',
                    String(left),
                  )
                : tr('If the new mode didn’t work, it is back as it was: reload this page.'))}
          </span>
        </AlertDescription>
      </Alert>
    );
  }
  if (last?.state === 'failed' && last.finished !== undefined && status.now - last.finished < RECENT_S) {
    return (
      <Alert variant="warning">
        <Undo2Icon />
        <AlertTitle>{trNodes('Still in {0} mode', modeName(last.mode ?? last.from ?? 'router'))}</AlertTitle>
        <AlertDescription>
          {trNodes(
            'The switch to {0} mode didn’t work ({1}), so MilkFlint went back to how it was.',
            modeName(last.target ?? 'ap'),
            last.error ?? tr('no reason given'),
          )}
        </AlertDescription>
      </Alert>
    );
  }
  if (progress.phase === 'started' && last?.state === 'done') {
    return (
      <Alert variant="success" role="status">
        <CheckCircle2Icon />
        <AlertTitle>{trNodes('In {0} mode', modeName(last.mode ?? progress.target))}</AlertTitle>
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

  // while a switch runs: follow it as long as the router answers
  const following = progress.phase === 'started';
  useEffect(() => {
    if (!following) return undefined;
    let cancelled = false;
    const t = window.setInterval(() => {
      setNow(Date.now());
      getModeStatus().then(
        (s) => {
          if (cancelled) return;
          setLive({ status: s, reachable: true });
          if (!s.switching && s.last?.state !== 'switching') {
            void refreshRouterMode();
            reload();
          }
        },
        () => {
          if (!cancelled) setLive((l) => ({ ...l, reachable: false }));
        },
      );
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [following, reload]);

  const status = following ? (live.status ?? data) : data;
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
                  selected === current ? tr('Pick the other one to switch.') : tr('Nothing changes until you switch, below.')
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
            {selected === 'ap' && current === 'ap' && <Bridging status={status} onReload={reload} />}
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
                    'This page loses its connection. MilkFlint then answers {0}, once your device has reconnected. If it can’t reach your main router within two minutes, it goes back to router mode by itself.',
                    pending.form !== undefined && apAddress(pending.form) !== undefined
                      ? tr('at {0}', routerUrl(apAddress(pending.form) ?? ''))
                      : tr('at the address your main router gives it (look for MilkFlint in its list of devices)'),
                  )
                : tr(
                    'This page loses its connection. MilkFlint then answers at {0} on its own Wi-Fi and LAN ports. If its LAN doesn’t come up, it goes back to access point mode by itself.',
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
