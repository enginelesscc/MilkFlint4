// The Multi-Link (MLO) network's card on Networks & radios, below the bands'
// cards: whether it's on, its name and password, the bands it links (each
// with what that band is doing now), and what can go wrong with it. Off, it
// is one short explanation and the switch; the page saves (page.tsx).
import { tr, trNodes } from '@/lib/i18n';
import { EyeIcon, EyeOffIcon, FlaskConicalIcon, TriangleAlertIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useState } from 'react';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Note } from '@/components/note';
import { QrCode } from '@/components/qr-code';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { wifiQrText } from '@/lib/qr';
import { cn } from '@/lib/utils';
import type { LiveBand } from './live';
import { MLO_MIN_LINKS, MLO_SECTION, type MloCardProps, type MloForm, type MloSecurity, mloSecurity } from './mlo';
import { bandLabel, bandOrder, type RadioForm } from './model';

/** "5 GHz", "5 GHz and 6 GHz", "2.4 GHz, 5 GHz and 6 GHz". */
function sentenceList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return tr('{0} and {1}', items.slice(0, -1).join(', '), items.at(-1) ?? '');
}

/**
 * ACS (channel Auto) on the 5 and 6 GHz links of one Multi-Link network can
 * hang on the Flint 4 while it starts (see 99-milkflint4-flint4-wifi); 2.4
 * GHz picks its channel without a radar check and isn't affected.
 */
function autoChannelRisk(b: RadioForm): boolean {
  return b.channel === 'auto' && (b.band === '5g' || b.band === '6g');
}

/** The radios picked after a band is switched: the bands' in band order, then any the page doesn't show, as they were. */
function withRadio(radios: readonly string[], bands: readonly RadioForm[], radio: string, picked: boolean): string[] {
  const known = bands.filter((b) => (b.radio === radio ? picked : radios.includes(b.radio))).map((b) => b.radio);
  return [...known, ...radios.filter((r) => !bands.some((b) => b.radio === r))];
}

/** A band's state now, in the words of its own card's badge. */
function BandState({ live }: { live: LiveBand | undefined }): ReactElement | null {
  if (live === undefined) return null;
  switch (live.state) {
    case 'online':
      return <Badge variant="success">Online</Badge>;
    case 'off':
      return <Badge variant="outline">{tr('Off')}</Badge>;
    case 'failed':
      return <Badge variant="destructive">{tr('Didn’t start')}</Badge>;
    case 'checking':
    case 'starting':
      return <Badge variant="warning">{tr('Starting…')}</Badge>;
  }
}

/**
 * The network as a whole, from the bands it links as saved: on air once
 * every link is. A link's own state (LiveBand.mlo) where the page has it,
 * as a band whose own network is off still carries its link; else the band's.
 */
function MloState({ saved, links }: { saved: MloForm; links: readonly (LiveBand | undefined)[] }): ReactElement | null {
  if (!saved.enabled || saved.iface === undefined) return <Badge variant="outline">{tr('Off')}</Badge>;
  if (links.length === 0 || links.some((l) => l === undefined)) return null;
  const own = links.flatMap((l) => (l?.mlo === undefined ? [] : [l.mlo.state]));
  if (own.length === links.length) {
    if (own.every((s) => s === 'online')) return <Badge variant="success">Online</Badge>;
    if (own.some((s) => s === 'failed')) return <Badge variant="destructive">{tr('Didn’t start')}</Badge>;
    if (own.some((s) => s === 'off')) return <Badge variant="warning">{tr('A link is off')}</Badge>;
    return <Badge variant="warning">{tr('Starting…')}</Badge>;
  }
  if (links.every((l) => l?.state === 'online')) return <Badge variant="success">Online</Badge>;
  if (links.some((l) => l?.state === 'failed')) return <Badge variant="destructive">{tr('A band didn’t start')}</Badge>;
  if (links.some((l) => l?.state === 'off')) return <Badge variant="warning">{tr('A band is off')}</Badge>;
  return <Badge variant="warning">{tr('Starting…')}</Badge>;
}

/** One line under the title: what's on air, or what the switch and a save will do. */
function statusLine(mlo: MloForm, saved: MloForm, savedBands: readonly string[]): string {
  const onAir = saved.enabled && saved.iface !== undefined;
  if (!mlo.enabled)
    return onAir ? tr('Saving turns off Multi-Link and keeps the network name and password.') : tr('Multi-Link is off.');
  if (!onAir) return tr('Multi-Link will start when you save.');
  return `${saved.ssid} · ${sentenceList(savedBands)}`;
}

/** What a band's row says under its name: its channel, and what its own network has to do with the link. */
function bandLine(b: RadioForm, picked: boolean): string {
  if (b.modePrefix !== 'EHT') return tr('Select Wi-Fi 7 on this band to use it for Multi-Link.');
  const channel = b.channel === 'auto' ? tr('Channel: Auto') : tr('Channel {0}', b.channel);
  if (b.enabled) return tr('{0} · Separate network enabled', channel);
  return picked ? tr('{0} · Radio active for Multi-Link only', channel) : tr('{0} · Radio off', channel);
}

/** What the password's line says, by the network's security as saved. */
const SECURITY_STATUS: Record<Exclude<MloSecurity, 'other'>, string> = {
  get wpa3(): string {
    return tr('This network requires WPA3. WPA2-only devices cannot connect.');
  },
  get mixed(): string {
    return tr('Currently WPA2/WPA3. Saving changes to this Multi-Link network switches it to WPA3 only.');
  },
  get wpa2(): string {
    return tr('Currently WPA2. Saving changes to this Multi-Link network switches it to WPA3 only.');
  },
};

/** The password's "Why?", by the network's security as saved. */
const SECURITY_WHY: Record<Exclude<MloSecurity, 'other'>, string> = {
  get wpa3(): string {
    return tr(
      'Use 8 to 63 bytes. Multi-Link requires WPA3 and protected management frames. For devices that need WPA2, use the separate 2.4 or 5 GHz network.',
    );
  },
  get mixed(): string {
    return tr('Use 8 to 63 bytes. WPA2 devices can use the separate 2.4 or 5 GHz network.');
  },
  get wpa2(): string {
    return tr('Use 8 to 63 bytes. WPA2 devices can use the separate 2.4 or 5 GHz network.');
  },
};

/** The QR code's security for wifiQrText: WPA3 only says so, WPA2 or both is WPA. */
function qrSecurity(security: MloSecurity): string | undefined {
  if (security === 'wpa3') return 'sae';
  if (security === 'other') return undefined;
  return 'sae-mixed';
}

function PasswordInput({
  id,
  value,
  invalid,
  onChange,
}: {
  id: string;
  value: string;
  invalid: boolean;
  onChange: (v: string) => void;
}): ReactElement {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={show ? 'text' : 'password'}
        autoComplete="new-password"
        value={value}
        className="pr-10 font-mono"
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
      <button
        type="button"
        onClick={() => {
          setShow((v) => !v);
        }}
        className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center rounded-r-lg text-muted-foreground hover:text-foreground"
        aria-label={show ? tr('Hide password') : tr('Show password')}
        aria-pressed={show}
      >
        {show ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
      </button>
    </div>
  );
}

/**
 * The QR code to join the network as saved (the router broadcasts that until
 * a save), with a larger one to point a camera at.
 */
function JoinCode({ saved, edited }: { saved: MloForm; edited: boolean }): ReactElement | null {
  const [large, setLarge] = useState(false);
  // security set up by hand without a password here (open, OWE, enterprise) has no code
  const security = mloSecurity(saved);
  const qr = qrSecurity(security);
  if (!saved.enabled || saved.iface === undefined || saved.ssid === '' || saved.key === '' || qr === undefined) return null;
  const text = wifiQrText(saved.ssid, qr, saved.key, saved.hidden);
  return (
    <div className="flex items-center gap-4 border-t py-3.5 @min-[40rem]:flex-col @min-[40rem]:gap-2 @min-[40rem]:border-t-0 @min-[40rem]:pb-0">
      <button
        type="button"
        onClick={() => {
          setLarge(true);
        }}
        aria-label={tr('Show a larger QR code to join {0}', saved.ssid)}
        className="shrink-0 cursor-pointer rounded-lg border bg-white p-1 transition-colors duration-fast hover:border-primary"
      >
        <QrCode text={text} label={tr('QR code to join {0}', saved.ssid)} className="block size-24 @min-[40rem]:size-28" />
      </button>
      <div className="flex min-w-0 flex-col gap-0.5 @min-[40rem]:max-w-32 @min-[40rem]:items-center @min-[40rem]:text-center">
        <span className="text-sm font-medium">{tr('Scan to join')}</span>
        <span className="text-xs text-muted-foreground">
          {edited ? tr('This code uses the saved settings.') : tr('Select the code to enlarge it.')}
        </span>
      </div>
      <Dialog open={large} onOpenChange={setLarge}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr('Scan to join the Multi-Link network')}</DialogTitle>
            <DialogDescription>
              {trNodes(
                'Scan the code on a Wi-Fi 7 phone to join {0}.{1}',
                saved.ssid,
                security === 'wpa3' ? tr('This network requires WPA3.') : '',
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-1.5">
            <QrCode
              text={text}
              label={tr('QR code to join {0}', saved.ssid)}
              className="size-60 rounded-lg border bg-white p-1"
            />
            <span className="text-xs text-muted-foreground">{saved.ssid}</span>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** A band in the picker: what it's doing now, and the switch that makes it one of the network's links. */
function BandRow({
  band,
  live,
  picked,
  onPick,
}: {
  band: RadioForm;
  live: LiveBand | undefined;
  picked: boolean;
  onPick: (picked: boolean) => void;
}): ReactElement {
  const name = bandLabel(band.band);
  const id = `mlo-link-${band.radio}`;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={id} className="cursor-pointer text-sm font-medium">
            {name}
          </label>
          <BandState live={live} />
        </div>
        <span
          id={`${id}-state`}
          className={cn(
            'text-xs [overflow-wrap:anywhere]',
            picked && autoChannelRisk(band) ? 'text-foreground' : 'text-muted-foreground',
          )}
        >
          {bandLine(band, picked)}
        </span>
      </div>
      <Switch
        id={id}
        checked={picked}
        disabled={!picked && band.modePrefix !== 'EHT'}
        onCheckedChange={onPick}
        aria-label={`Link ${name}`}
        aria-describedby={`${id}-state`}
      />
    </li>
  );
}

/** A heading and its hint over a part of the card that isn't one control (the band picker). */
function Part({ title, hint, children }: { title: string; hint: ReactNode; children: ReactNode }): ReactElement {
  return (
    <div className="flex flex-col gap-1 py-3.5">
      <h3 className="text-sm font-medium">{title}</h3>
      <p className="text-xs text-muted-foreground">{hint}</p>
      {children}
    </div>
  );
}

export function MloCard({ mlo, saved, bands: unordered, live, errors, onChange: set }: MloCardProps): ReactElement | null {
  const bands = [...unordered].sort((a, b) => bandOrder(a.band) - bandOrder(b.band));
  // one band can't be linked to anything: there's nothing to offer
  if (bands.length < MLO_MIN_LINKS) return null;

  const enoughRadios = bands.filter((b) => b.modePrefix === 'EHT').length >= MLO_MIN_LINKS;
  const section = `wireless.${mlo.iface ?? MLO_SECTION}`;
  const liveOf = (radio: string): LiveBand | undefined => live?.find((l) => l.radio === radio);
  const picked = bands.filter((b) => mlo.radios.includes(b.radio));
  const savedLinks = bands.filter((b) => saved.radios.includes(b.radio));
  const onAuto = picked.filter(autoChannelRisk);
  const sameName = mlo.ssid === '' ? undefined : bands.find((b) => b.iface !== undefined && b.enabled && b.ssid === mlo.ssid);
  const credentialsEdited = mlo.ssid !== saved.ssid || mlo.key !== saved.key || mlo.hidden !== saved.hidden;
  const security = mloSecurity(mlo);
  // on, with no band's own network on: it's the only Wi-Fi left
  const onlyNetwork = mlo.enabled && bands.every((b) => !b.enabled);

  return (
    <Card aria-labelledby="mlo-title">
      <CardHeader className="flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle id="mlo-title">{tr('Multi-Link network')}</CardTitle>
            <Badge variant="outline">Wi-Fi 7</Badge>
            <MloState saved={saved} links={savedLinks.map((b) => liveOf(b.radio))} />
          </div>
          <CardDescription>
            {statusLine(
              mlo,
              saved,
              savedLinks.map((b) => bandLabel(b.band)),
            )}
          </CardDescription>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          {mlo.enabled !== saved.enabled && (
            <span className="text-xs font-medium text-muted-foreground">
              {mlo.enabled ? tr('On when saved') : tr('Off when saved')}
            </span>
          )}
          <Switch
            checked={mlo.enabled}
            disabled={!mlo.enabled && !enoughRadios}
            onCheckedChange={(v) => {
              set('enabled', v);
            }}
            aria-label={tr('Multi-Link network on')}
          />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!enoughRadios && (
          <p className="text-sm text-muted-foreground">
            {tr('Select Wi-Fi 7 on at least two bands before enabling Multi-Link.')}
          </p>
        )}
        <p className="max-w-prose text-sm text-muted-foreground">
          {trNodes(
            'Multi-Link lets compatible Wi-Fi 7 devices connect to a single network across multiple bands.{0}',
            onlyNetwork ? '' : tr('Other devices can use the separate networks above.'),
          )}
        </p>
        {onlyNetwork && (
          <Note tone="warning" icon={<TriangleAlertIcon />} title={tr('All single-band networks are off')}>
            {security === 'wpa3'
              ? tr(
                  'Only the Multi-Link network is available. Devices without WPA3 cannot connect. Some older WPA3 devices may also have trouble joining.',
                )
              : tr('Only the Multi-Link network is available. Some older devices may have trouble joining.')}
            {tr('Enable a separate network above for older devices.')}
          </Note>
        )}
        {mlo.enabled && (
          <div className="@container border-t">
            <div className="grid @min-[40rem]:grid-cols-[minmax(0,1fr)_auto] @min-[40rem]:gap-x-6">
              <div className="divide-y">
                <Field
                  id="mlo-ssid"
                  label={tr('Network name')}
                  error={errors.ssid}
                  status={
                    sameName !== undefined && (
                      <span className="text-warning">
                        {trNodes(
                          '{0} already uses this name. Choose a different name to distinguish the two networks.',
                          bandLabel(sameName.band),
                        )}
                      </span>
                    )
                  }
                  {...explain(
                    tr('Give this network a distinct name so you can identify Multi-Link connections. Use 1 to 32 bytes.'),
                    [`${section}.ssid`],
                  )}
                >
                  <Input
                    id="mlo-ssid"
                    value={mlo.ssid}
                    maxLength={32}
                    aria-invalid={errors.ssid !== undefined}
                    aria-describedby={errors.ssid === undefined ? undefined : 'mlo-ssid-error'}
                    onChange={(e) => {
                      set('ssid', e.target.value);
                    }}
                  />
                </Field>
                {security === 'other' ? (
                  <Part
                    title={tr('Security')}
                    hint={tr(
                      'This security mode ({0}) was configured elsewhere. There is no password to edit here.',
                      mlo.encryption ?? tr('none'),
                    )}
                  >
                    {errors.security !== undefined && (
                      <p role="alert" className="text-sm text-destructive">
                        {errors.security}
                      </p>
                    )}
                  </Part>
                ) : (
                  <Field
                    id="mlo-key"
                    label={tr('Password')}
                    error={errors.key ?? errors.security}
                    status={SECURITY_STATUS[security]}
                    {...explain(SECURITY_WHY[security], [`${section}.key`, `${section}.encryption`])}
                  >
                    <PasswordInput
                      id="mlo-key"
                      value={mlo.key}
                      invalid={errors.key !== undefined || errors.security !== undefined}
                      onChange={(v) => {
                        set('key', v);
                      }}
                    />
                  </Field>
                )}
                <Part
                  title={tr('Bands it links')}
                  hint={tr(
                    'Choose at least {0} bands. Each radio keeps its channel and width and stays active for Multi-Link even if its separate network is off.',
                    String(MLO_MIN_LINKS),
                  )}
                >
                  <ul className="divide-y" aria-label={tr('Bands it links')}>
                    {bands.map((b) => (
                      <BandRow
                        key={b.radio}
                        band={b}
                        live={liveOf(b.radio)}
                        picked={mlo.radios.includes(b.radio)}
                        onPick={(v) => {
                          set('radios', withRadio(mlo.radios, bands, b.radio, v));
                        }}
                      />
                    ))}
                  </ul>
                  {errors.radios !== undefined && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {errors.radios}
                    </p>
                  )}
                  {onAuto.length > 0 && (
                    <Note
                      tone="warning"
                      icon={<TriangleAlertIcon />}
                      title={tr(
                        '{0} {1} channel automatically',
                        sentenceList(onAuto.map((b) => bandLabel(b.band))),
                        onAuto.length === 1 ? tr('picks its') : tr('pick their'),
                      )}
                      className="pt-1.5"
                    >
                      {tr(
                        'With automatic channel selection, some 5 and 6 GHz Multi-Link networks on the Flint 4 may fail to start. Choose a fixed channel above before saving.',
                      )}
                    </Note>
                  )}
                </Part>
                <Field
                  id="mlo-hidden"
                  label={tr('Hide the network name')}
                  {...explain(tr('Enter the network name manually when connecting a device.'), [`${section}.hidden`])}
                >
                  <Switch
                    id="mlo-hidden"
                    checked={mlo.hidden}
                    onCheckedChange={(v) => {
                      set('hidden', v);
                    }}
                  />
                </Field>
              </div>
              <div className="@min-[40rem]:col-start-2">
                <JoinCode saved={saved} edited={credentialsEdited} />
              </div>
            </div>
            <Note tone="info" icon={<FlaskConicalIcon />} className="border-t pt-3.5">
              {tr('If a device disconnects frequently, try connecting it to a separate network on one band.')}
            </Note>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
