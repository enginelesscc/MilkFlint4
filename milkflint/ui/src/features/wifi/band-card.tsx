// A band's card on Networks & radios, the whole band in one place: whether
// it's on air and how it's doing now, its network (name, password, security,
// the QR code to join it), then its radio (radio-card.tsx).
import { tr, trNodes } from '@/lib/i18n';
import { ArrowDownIcon, ArrowUpIcon, EyeIcon, EyeOffIcon } from 'lucide-react';
import { type ReactElement, type ReactNode, useState } from 'react';
import { SNR_HINT } from '@/components/charts/signal-bars';
import { Sparkline } from '@/components/charts/sparkline';
import { Field } from '@/components/field';
import { QrCode } from '@/components/qr-code';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { formatBitrate, formatBytes, formatPercent } from '@/lib/format';
import { wifiQrText } from '@/lib/qr';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';
import { explain } from '@/components/explain';
import { channelLabel, LIVE_HISTORY, LIVE_POLL_MS, type LiveBand, modeLabel } from './live';
import { bandLabel, cipherFits, type RadioForm, type RadioOptions, SECURITY_PLAIN, validateNetwork } from './model';
import { personalKey, securityFor, sixGhzSecurity } from './security';
import type { RegRule } from '@/lib/api/wireless';
import { RadioFields } from './radio-card';

type Set = <K extends keyof RadioForm>(key: K, value: RadioForm[K]) => void;

function StatusBadge({ live }: { live: LiveBand | undefined }): ReactElement | null {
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

/** One line under the band's name: what it runs on, or why it isn't on air and what to do. */
function StatusLine({
  live,
  form,
  onShowRadar,
}: {
  live: LiveBand | undefined;
  form: RadioForm;
  onShowRadar: (() => void) | undefined;
}): ReactNode {
  if (live === undefined)
    return (
      <span className="inline-block h-4 w-48 rounded-md bg-muted align-middle motion-safe:animate-pulse">
        <span className="sr-only">{tr('Reading its state…')}</span>
      </span>
    );
  switch (live.state) {
    case 'online':
      return [channelLabel(live), modeLabel(live.htmode)].filter((x) => x !== undefined).join(' · ');
    case 'off':
      // its radio is on for the Multi-Link network's link: the band isn't off
      if (!form.enabled && live.mlo !== undefined) return tr('Its own network is off; the radio carries Multi-Link.');
      return form.enabled ? tr('This network will start when you save.') : tr('This network is off.');
    case 'failed':
      return (
        <>
          {trNodes(
            'The network couldn’t start. {0} has more details. Filter for hostapd.',
            <a href={href('logs')} className="font-medium text-foreground underline underline-offset-2">
              {tr('The system log')}
            </a>,
          )}
        </>
      );
    case 'checking':
      return (
        <>
          {trNodes(
            'Choosing a channel or checking for radar. This may take a minute or longer.{0}',
            onShowRadar !== undefined && (
              <>
                {' '}
                <button type="button" onClick={onShowRadar} className="cursor-pointer font-medium link">
                  {tr('Radar detection')}
                </button>
              </>
            ),
          )}
        </>
      );
    case 'starting':
      return tr('Waiting for the radio.');
  }
}

/**
 * A reading: its label, its value and a second line, kept even when empty, so
 * the bands' cards keep the same rows and their settings below line up.
 */
function Stat({
  label,
  value,
  sub,
  subTitle,
  subStrong = false,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  subTitle?: string;
  subStrong?: boolean;
}): ReactElement {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-col">
        <span className="text-sm font-medium [overflow-wrap:anywhere] tabular">{value}</span>
        <span
          title={subTitle}
          className={cn(
            '[overflow-wrap:anywhere] tabular',
            subStrong ? 'text-sm font-medium' : 'text-xs text-muted-foreground',
            subTitle !== undefined && 'cursor-help',
          )}
        >
          {sub ?? '\u00a0'}
        </span>
      </dd>
    </div>
  );
}

/** A rate or total going down to the band's devices, or up from them: an arrow and the word for screen readers. */
function Way({ way, children, className }: { way: 'down' | 'up'; children: ReactNode; className?: string }): ReactElement {
  const Icon = way === 'down' ? ArrowDownIcon : ArrowUpIcon;
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      <Icon className={cn('size-[1em] shrink-0', way === 'down' ? 'text-chart-2' : 'text-chart-1')} aria-hidden />
      <span className="sr-only">{way === 'down' ? tr('Down') : tr('Up')}</span>
      {children}
    </span>
  );
}

/** What the band is doing now: throughput, devices, the weakest signal, airtime, noise. */
function LiveStats({ b }: { b: LiveBand }): ReactElement {
  const peak = Math.max(1_000_000, ...b.history.map((v) => v ?? 0));
  const weakest = b.weakest;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-lg font-semibold tabular">
          <Way way="down">{b.down === undefined ? '—' : formatBitrate(b.down)}</Way>
          <Way way="up">{b.up === undefined ? '—' : formatBitrate(b.up)}</Way>
        </div>
        <figure className="flex flex-col gap-1">
          {/* a baseline under the line, so a quiet band reads as a flat chart, not a stray mark */}
          <div className="border-b border-border">
            <Sparkline
              values={b.history}
              max={peak}
              slots={LIVE_HISTORY}
              className="h-8"
              label="Down + up"
              format={formatBitrate}
              timeOf={(slot) => Date.now() / 1000 - ((LIVE_HISTORY - 1 - slot) * LIVE_POLL_MS) / 1000}
            />
          </div>
          <figcaption className="flex justify-between text-xs text-muted-foreground">
            <span>{tr('Download and upload over the last two minutes')}</span>
            <span>{tr('Now')}</span>
          </figcaption>
        </figure>
      </div>
      <dl className="grid grid-cols-3 gap-x-4 gap-y-2.5">
        <Stat
          label={tr('Devices')}
          value={b.clients}
          sub={b.guests === undefined ? undefined : tr('{0} on guest', String(b.guests))}
        />
        <Stat
          label={tr('Weakest signal')}
          value={weakest === undefined ? '—' : `${String(weakest.signal)} dBm`}
          sub={
            weakest === undefined
              ? undefined
              : [weakest.snr === undefined ? undefined : `SNR ${String(weakest.snr)} dB`, weakest.name]
                  .filter((x) => x !== undefined)
                  .join(' · ')
          }
          {...(weakest?.snr === undefined ? {} : { subTitle: tr(SNR_HINT) })}
        />
        <Stat label={tr('Airtime used')} value={b.airtime === undefined ? '—' : formatPercent(b.airtime)} />
        <Stat label={tr('Noise')} value={b.noise === undefined ? '—' : `${String(b.noise)} dBm`} />
        <Stat label={tr('Transmit power')} value={b.txpower === undefined ? '—' : `${String(b.txpower)} dBm`} />
        <Stat
          label={tr('Since Wi-Fi started')}
          value={b.sent === undefined ? '—' : <Way way="down">{formatBytes(b.sent)}</Way>}
          sub={b.received === undefined ? undefined : <Way way="up">{formatBytes(b.received)}</Way>}
          subStrong
        />
      </dl>
    </div>
  );
}

/**
 * The QR code to join the band's network as saved (the router broadcasts
 * that until a save), with a larger one to point a camera at.
 */
function JoinCode({ saved, edited }: { saved: RadioForm; edited: boolean }): ReactElement | null {
  const [large, setLarge] = useState(false);
  if (!saved.enabled || saved.iface === undefined || saved.ssid === '') return null;
  // OWE is open to the phone; enterprise networks need a username, which the code can't carry
  const encryption = saved.encryption === 'owe' ? 'none' : saved.encryption;
  if (encryption !== 'none' && !/^(psk|sae)/.test(encryption))
    return (
      <p className="border-t py-3.5 text-xs text-muted-foreground @min-[28rem]:max-w-32 @min-[28rem]:border-t-0">
        {tr('QR codes are unavailable for networks that require a username.')}
      </p>
    );
  const text = wifiQrText(saved.ssid, encryption, saved.key, saved.hidden);
  return (
    <div className="flex items-center gap-4 border-t py-3.5 @min-[28rem]:flex-col @min-[28rem]:gap-2 @min-[28rem]:border-t-0 @min-[28rem]:pb-0">
      <button
        type="button"
        onClick={() => {
          setLarge(true);
        }}
        aria-label={tr('Show a larger QR code to join {0}', saved.ssid)}
        className="shrink-0 cursor-pointer rounded-lg border bg-white p-1 transition-colors duration-fast hover:border-primary"
      >
        <QrCode text={text} label={tr('QR code to join {0}', saved.ssid)} className="block size-24 @min-[28rem]:size-28" />
      </button>
      <div className="flex min-w-0 flex-col gap-0.5 @min-[28rem]:max-w-32 @min-[28rem]:items-center @min-[28rem]:text-center">
        <span className="text-sm font-medium">{tr('Scan to join')}</span>
        <span className="text-xs text-muted-foreground">
          {edited ? tr('This code uses the saved settings.') : tr('Select the code to enlarge it.')}
        </span>
      </div>
      <Dialog open={large} onOpenChange={setLarge}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{trNodes('Join {0} with a camera', bandLabel(saved.band))}</DialogTitle>
            <DialogDescription>{trNodes('Scan the code with your phone to join {0}.', saved.ssid)}</DialogDescription>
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

export function BandCard({
  form,
  saved,
  live,
  onChange: set,
  onShowRadar,
  options,
  rules,
}: {
  form: RadioForm;
  /** The band as saved: what's on air, and what its QR code joins */
  saved: RadioForm;
  live: LiveBand | undefined;
  onChange: Set;
  /** Scrolls to the radar card, for a 5 GHz band waiting on a radar check */
  onShowRadar: (() => void) | undefined;
  /** What the radio can do, for its section of the card */
  options: RadioOptions | undefined;
  /** The country's rules, for each channel's power limit */
  rules: readonly RegRule[] | undefined;
}): ReactElement {
  const errors = validateNetwork(form);
  const id = (field: string): string => `${form.radio}-${field}`;
  const band = bandLabel(form.band);
  const iface = form.iface;
  const securityOptions = securityFor(form.band === '6g');
  const security = securityOptions.find((o) => o.value === form.encryption);
  const credentialsEdited =
    form.ssid !== saved.ssid || form.key !== saved.key || form.encryption !== saved.encryption || form.hidden !== saved.hidden;

  return (
    <Card aria-labelledby={id('title')}>
      <CardHeader className="flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle id={id('title')}>{band}</CardTitle>
            <StatusBadge live={live} />
          </div>
          <CardDescription>
            <StatusLine live={live} form={form} onShowRadar={onShowRadar} />
          </CardDescription>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          {form.enabled !== saved.enabled && (
            <span className="text-xs font-medium text-muted-foreground">
              {form.enabled ? tr('On when saved') : tr('Off when saved')}
            </span>
          )}
          <Switch
            checked={form.enabled}
            onCheckedChange={(v) => {
              if (v && form.band === '6g' && !sixGhzSecurity(form.encryption, form.cipher)) {
                set('encryption', 'sae');
                set('cipher', '');
              }
              set('enabled', v);
            }}
            aria-label={tr('{0} Wi-Fi on', band)}
          />
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        {live?.state === 'online' && <LiveStats b={live} />}
        {/* one list of the band's settings, network then radio, the QR code beside its top; the foot
            sits at the bottom, so side-by-side cards of different lengths still line up */}
        <div className="@container flex flex-1 flex-col border-t">
          <div className="grid flex-1 grid-rows-[auto_auto_auto_1fr] @min-[28rem]:grid-cols-[minmax(0,1fr)_auto] @min-[28rem]:grid-rows-[auto_auto_1fr] @min-[28rem]:gap-x-6">
            {iface === undefined ? (
              <p className="py-4 text-sm text-muted-foreground">
                {trNodes(
                  'This band has no separate Wi-Fi network. {0}.',
                  <a href={href('wifi')} className="font-medium link">
                    {tr('Set it up in Networks & radios')}
                  </a>,
                )}
              </p>
            ) : (
              <div className="divide-y">
                <Field
                  id={id('ssid')}
                  label={tr('Network name')}
                  error={errors.ssid}
                  {...explain(tr('Enter a network name of 1 to 32 bytes. Some characters use more than one byte.'), [
                    `wireless.${iface}.ssid`,
                  ])}
                >
                  <Input
                    id={id('ssid')}
                    value={form.ssid}
                    maxLength={32}
                    aria-invalid={errors.ssid !== undefined}
                    aria-describedby={errors.ssid === undefined ? undefined : `${id('ssid')}-error`}
                    onChange={(e) => {
                      set('ssid', e.target.value);
                    }}
                  />
                </Field>
                {personalKey(form.encryption) && (
                  <Field
                    id={id('key')}
                    label={tr('Password')}
                    error={errors.key}
                    {...explain(tr('Use 8 to 63 bytes. Reconnect devices with the new password after saving.'), [
                      `wireless.${iface}.key`,
                    ])}
                  >
                    <PasswordInput
                      id={id('key')}
                      value={form.key}
                      invalid={errors.key !== undefined}
                      onChange={(v) => {
                        set('key', v);
                      }}
                    />
                  </Field>
                )}
                <Field
                  id={id('security')}
                  label={tr('Security')}
                  error={errors.security}
                  {...explain(
                    tr(
                      '{0} {1} The cipher is further down this card.',
                      security?.hint ?? tr('Set outside this page.'),
                      security === undefined ? '' : tr('In OpenWrt’s terms: {0} ({1}).', security.label, security.value),
                    ),
                    [`wireless.${iface}.encryption`],
                  )}
                >
                  <Select
                    value={form.encryption}
                    onValueChange={(v) => {
                      set('encryption', v);
                      // a cipher the new mode can't have would keep the network from starting
                      if (form.cipher !== '' && !cipherFits(form.cipher, v)) set('cipher', '');
                    }}
                  >
                    <SelectTrigger id={id('security')}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {securityOptions.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {SECURITY_PLAIN[o.value] ?? o.label}
                        </SelectItem>
                      ))}
                      {security === undefined && (
                        <SelectItem disabled={form.band === '6g'} value={form.encryption}>
                          {trNodes('{0}{1} (set elsewhere)', form.encryption, form.cipher === '' ? '' : `+${form.cipher}`)}
                        </SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            )}
            <div className="@min-[28rem]:col-start-2 @min-[28rem]:row-span-2 @min-[28rem]:row-start-1">
              <JoinCode saved={saved} edited={credentialsEdited} />
            </div>
            <RadioFields form={form} options={options} rules={rules} onChange={set} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
