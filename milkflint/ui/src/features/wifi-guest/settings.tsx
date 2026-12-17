// One guest network's settings, in tiers: its name, password, security and
// bands first; what the page calls it, one name per band, isolation, the
// speed limit, its address and lease time under More settings. Each "Why?"
// names the UCI options the control writes.
import { BssidField } from '../wifi/bssid-field';
import { tr, trNodes } from '@/lib/i18n';
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, EyeIcon, EyeOffIcon, RefreshCwIcon, Trash2Icon } from 'lucide-react';
import { type ReactElement, type ReactNode, useState } from 'react';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { intToIp, ipToInt } from '@/lib/api/network';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';
import { explain } from '@/components/explain';
import { SECURITY_PLAIN } from '../wifi/model';
import { MoreSettings } from '@/components/more-settings';
import { personalKey, securityFor } from '../wifi/security';
import { KindChoice } from './kind';
import {
  apSections,
  bandCreds,
  bandLabel,
  type Creds,
  type Errors,
  generateKey,
  type GuestData,
  type Kind,
  labelOf,
  LEASE_TIMES,
  leaseLabel,
  moreSummary,
  type NetData,
  type NetForm,
  networkSummary,
  speedOk,
} from './model';

const options = (aps: readonly string[], option: string): string[] => aps.map((a) => `wireless.${a}.${option}`);

function PasswordInput({
  id,
  value,
  invalid,
  onChange,
  onGenerate,
}: {
  id: string;
  value: string;
  invalid: boolean;
  onChange: (v: string) => void;
  onGenerate: () => void;
}): ReactElement {
  const [show, setShow] = useState(false);
  return (
    <div className="flex gap-2">
      <div className="relative flex-1">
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
      <Button
        variant="outline"
        size="icon"
        aria-label={tr('Generate a password')}
        title={tr('Generate a password')}
        onClick={() => {
          onGenerate();
          setShow(true);
        }}
      >
        <RefreshCwIcon />
      </Button>
    </div>
  );
}

/** A network name, password and security: the network's own, or one band's. */
function CredsFields({
  sixGhz,
  at,
  creds,
  saved,
  errors,
  aps,
  onChange,
}: {
  /** the fields' id prefix, which is also their errors' */
  at: string;
  sixGhz: boolean;
  creds: Creds;
  /** as on the router, for a cipher set in LuCI */
  saved: Creds;
  errors: Errors;
  /** the access points these are written to */
  aps: readonly string[];
  onChange: (c: Creds) => void;
}): ReactElement {
  const set = (patch: Partial<Creds>): void => {
    onChange({ ...creds, ...patch });
  };
  const ssidError = errors[`${at}-ssid`];
  const keyError = errors[`${at}-key`];
  const securityOptions = securityFor(sixGhz);
  const security = securityOptions.find((o) => o.value === creds.encryption);
  return (
    <>
      <Field
        id={`${at}-ssid`}
        label={tr('Wi-Fi name')}
        error={ssidError}
        {...explain(tr('The name devices see in their list of Wi-Fi networks. 1 to 32 characters.'), options(aps, 'ssid'))}
      >
        <Input
          id={`${at}-ssid`}
          value={creds.ssid}
          maxLength={32}
          aria-invalid={ssidError !== undefined}
          aria-describedby={ssidError === undefined ? undefined : `${at}-ssid-error`}
          onChange={(e) => {
            set({ ssid: e.target.value });
          }}
        />
      </Field>
      {personalKey(creds.encryption) && (
        <Field
          id={`${at}-key`}
          label={tr('Password')}
          error={keyError}
          {...explain(
            tr('Use 8 to 63 characters. After a password change, devices must reconnect with the new password.'),
            options(aps, 'key'),
          )}
        >
          <PasswordInput
            id={`${at}-key`}
            value={creds.key}
            invalid={keyError !== undefined}
            onChange={(key) => {
              set({ key });
            }}
            onGenerate={() => {
              set({ key: generateKey() });
            }}
          />
        </Field>
      )}
      <Field
        id={`${at}-security`}
        label={tr('Security')}
        error={errors[`${at}-security`]}
        {...explain(
          `${security?.hint ?? tr('Set outside this page.')}${security === undefined ? '' : ' ' + tr('In OpenWrt’s terms: {0} ({1}).', security.label, security.value)}`,
          options(aps, 'encryption'),
        )}
      >
        <Select
          value={creds.encryption}
          onValueChange={(v) => {
            // a cipher chosen in LuCI belongs to the mode it was chosen for
            set({ encryption: v, cipher: v === saved.encryption ? saved.cipher : '' });
          }}
        >
          <SelectTrigger id={`${at}-security`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {securityOptions.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {SECURITY_PLAIN[o.value] ?? o.label}
              </SelectItem>
            ))}
            {security === undefined && (
              <SelectItem disabled={sixGhz} value={creds.encryption}>
                {trNodes('{0} (set elsewhere)', creds.encryption)}
              </SelectItem>
            )}
          </SelectContent>
        </Select>
      </Field>
    </>
  );
}

function SpeedInput({
  id,
  label,
  way,
  value,
  invalid,
  onChange,
}: {
  id: string;
  label: string;
  way: 'down' | 'up';
  value: string;
  invalid: boolean;
  onChange: (v: string) => void;
}): ReactElement {
  const Icon = way === 'down' ? ArrowDownIcon : ArrowUpIcon;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex items-center gap-1 text-xs text-muted-foreground">
        <Icon className="size-3" aria-hidden />
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          inputMode="decimal"
          placeholder={tr('No limit')}
          value={value}
          className="pr-16 tabular"
          aria-invalid={invalid}
          onChange={(e) => {
            onChange(e.target.value.trim());
          }}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">
          Mbit/s
        </span>
      </div>
    </div>
  );
}

export function NetworkSettings({
  form,
  net,
  data,
  errors,
  kind,
  setUp,
  busy,
  onChange,
  onKind,
  onRemove,
}: {
  form: NetForm;
  net: NetData;
  data: GuestData;
  errors: Errors;
  /** What a network not saved yet was added for: its two kinds stay shown, to switch. */
  kind: Kind | undefined;
  /** It's on the router (saved at least once): Remove takes it off; otherwise it's just dropped. */
  setUp: boolean;
  busy: boolean;
  onChange: (f: NetForm) => void;
  onKind: (k: Kind) => void;
  onRemove: () => void;
}): ReactElement {
  const id = form.id;
  const set = <K extends keyof NetForm>(key: K, value: NetForm[K]): void => {
    onChange({ ...form, [key]: value });
  };
  const offBands = data.radios.filter((r) => form.bands[r.name] === true && !r.on);
  const range = ipToInt(form.ipaddr);
  const several = data.radios.length > 1;
  const savedOwn = (radio: string): Creds => net.form.own[radio] ?? net.form.shared;
  const bandsError = errors[`${id}-bands`];
  const aps = apSections(form, net, data.radios);
  const apOf = (radio: string): string => net.aps[radio]?.['.name'] ?? `${id}_${radio}`;
  const pool = net.dhcp?.['.name'] ?? id;
  const queue = net.shaper?.['.name'] ?? id;
  const label = labelOf(form);
  const enabledChanged = form.enabled !== net.form.enabled && setUp;

  // why it can't be changed here: shown in every theme
  const addressFixed = net.addressFixed
    ? tr('Interface {0} uses a custom configuration. Edit the address in LuCI.', id)
    : undefined;
  let addressHint: string | undefined;
  if (range !== undefined && !net.addressFixed)
    addressHint = tr(
      'Guest addresses range from {0} to {1}.',
      intToIp(Math.floor(range / 256) * 256 + 100),
      intToIp(Math.floor(range / 256) * 256 + 249),
    );

  const bandsField: ReactNode = (
    <Field
      id={`${id}-bands`}
      label={tr('Bands')}
      error={bandsError}
      {...explain(
        tr('Select the bands for this network. Saving changes briefly disconnects devices on the affected bands.'),
        options(
          data.radios.map((r) => apOf(r.name)),
          'disabled',
        ),
      )}
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Bands')}>
        {data.radios.map((r) => {
          const on = form.bands[r.name] === true;
          return (
            <button
              key={r.name}
              type="button"
              aria-pressed={on}
              onClick={() => {
                set('bands', { ...form.bands, [r.name]: !on });
              }}
              className={cn(
                'flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm transition-colors duration-fast',
                on
                  ? 'border-primary bg-primary-subtle font-medium text-primary-subtle-foreground'
                  : 'bg-card text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              {on ? <CheckIcon className="size-4" aria-hidden /> : <span className="size-4" aria-hidden />}
              {bandLabel(r.band)}
            </button>
          );
        })}
      </div>
      {offBands.length > 0 && (
        <p className="text-xs text-warning">
          {trNodes(
            offBands.length === 1
              ? '{0} {1} off in {2}: this network starts there once it’s on.'
              : '{0} {1} off in {2}: this network starts there once they’re on.',
            offBands.map((r) => bandLabel(r.band)).join(' ' + tr('and') + ' '),
            offBands.length === 1 ? tr('is') : tr('are'),
            <a href={href('wifi')} className="font-medium underline underline-offset-2">
              {tr('Networks & radios')}
            </a>,
          )}
        </p>
      )}
    </Field>
  );

  return (
    <Card aria-labelledby={`${id}-settings-title`} className="gap-0">
      <CardHeader className="flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <CardTitle id={`${id}-settings-title`}>{trNodes('{0}: settings', label)}</CardTitle>
          <CardDescription className="truncate">{networkSummary(form, data.radios)}</CardDescription>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          {enabledChanged && (
            <span className="text-xs font-medium text-muted-foreground">
              {form.enabled ? tr('On when saved') : tr('Off when saved')}
            </span>
          )}
          <Switch
            checked={form.enabled}
            onCheckedChange={(v) => {
              set('enabled', v);
            }}
            aria-label={tr('{0} on', label)}
          />
        </div>
      </CardHeader>
      {kind !== undefined && (
        <div className="flex flex-col gap-2 px-5 pt-4">
          <p className="text-sm font-medium">{tr('Network type')}</p>
          <KindChoice label={tr('Network type')} value={kind} onPick={onKind} />
          <p className="text-xs text-muted-foreground">{tr('Changing the network type resets the settings below.')}</p>
        </div>
      )}
      <CardContent className="mt-4">
        <div className="divide-y border-t">
          {form.same ? (
            <CredsFields
              at={id}
              sixGhz={data.radios.some((r) => r.band === '6g' && form.bands[r.name] === true)}
              creds={form.shared}
              saved={net.form.shared}
              errors={errors}
              aps={aps}
              onChange={(c) => {
                set('shared', c);
              }}
            />
          ) : (
            bandCreds(form, data.radios).map(({ radio, creds }) => (
              <section key={radio.name} aria-label={bandLabel(radio.band)}>
                <h3 className="pt-4 text-sm font-medium">{bandLabel(radio.band)}</h3>
                <div className="divide-y">
                  <CredsFields
                    at={`${id}-${radio.name}`}
                    sixGhz={radio.band === '6g'}
                    creds={creds}
                    saved={savedOwn(radio.name)}
                    errors={errors}
                    aps={[apOf(radio.name)]}
                    onChange={(c) => {
                      set('own', { ...form.own, [radio.name]: c });
                    }}
                  />
                </div>
              </section>
            ))
          )}
          {bandsField}
        </div>
        <MoreSettings summary={moreSummary(form, data.radios)}>
          <Field
            id={`${id}-label`}
            label={tr('Local label')}
            error={errors[`${id}-label`]}
            {...explain(tr('A label for this network in MilkFlint. Devices see the Wi-Fi name instead.'), [
              `milkflint.${id}.label`,
            ])}
          >
            <Input
              id={`${id}-label`}
              value={form.label}
              maxLength={32}
              aria-invalid={errors[`${id}-label`] !== undefined}
              onChange={(e) => {
                set('label', e.target.value);
              }}
            />
          </Field>
          {several && (
            <Field
              id={`${id}-same`}
              label={
                data.radios.length === 2 ? tr('Share Wi-Fi settings across both bands') : tr('Share Wi-Fi settings across bands')
              }
              {...explain(
                tr(
                  'Use the same Wi-Fi name, security mode and password on all bands. Turn this off to configure each band separately.',
                ),
                [],
              )}
            >
              <Switch
                id={`${id}-same`}
                checked={form.same}
                onCheckedChange={(v) => {
                  if (v) {
                    // the first band that's on is what every band broadcasts from now on
                    const first = data.radios.find((r) => form.bands[r.name] === true) ?? data.radios[0];
                    onChange({
                      ...form,
                      same: true,
                      shared: (first === undefined ? undefined : form.own[first.name]) ?? form.shared,
                    });
                  } else {
                    onChange({
                      ...form,
                      same: false,
                      own: Object.fromEntries(data.radios.map((r) => [r.name, { ...form.shared }])),
                    });
                  }
                }}
              />
            </Field>
          )}
          <Field
            id={`${id}-isolate`}
            label={tr('Client isolation')}
            {...explain(
              tr(
                'Prevent devices on this network from connecting to each other, even across bands. Turn this off if they need to share a printer or stream to a TV.',
              ),
              [...options(aps, 'isolate'), ...options(aps, 'bridge_isolate')],
            )}
          >
            <Switch
              id={`${id}-isolate`}
              checked={form.isolate}
              onCheckedChange={(v) => {
                set('isolate', v);
              }}
            />
          </Field>
          {net.shaper !== undefined && (
            <Field
              id={`${id}-down`}
              label={tr('Speed limit')}
              error={errors[`${id}-speed`]}
              {...explain(
                tr(
                  'All devices on this network share the limit. Leave a field blank for unlimited speed in that direction. On the guest bridge, SQM upload corresponds to guest downloads.',
                ),
                [`sqm.${queue}.upload`, `sqm.${queue}.download`],
              )}
            >
              <div className="grid grid-cols-2 gap-2">
                <SpeedInput
                  id={`${id}-down`}
                  label="Download"
                  way="down"
                  value={form.downMbit}
                  invalid={errors[`${id}-speed`] !== undefined && !speedOk(form.downMbit)}
                  onChange={(v) => {
                    set('downMbit', v);
                  }}
                />
                <SpeedInput
                  id={`${id}-up`}
                  label="Upload"
                  way="up"
                  value={form.upMbit}
                  invalid={errors[`${id}-speed`] !== undefined && !speedOk(form.upMbit)}
                  onChange={(v) => {
                    set('upMbit', v);
                  }}
                />
              </div>
            </Field>
          )}
          {data.radios
            .filter((r) => form.bands[r.name] === true)
            .map((r) => (
              <BssidField
                key={r.name}
                id={`${id}-${r.name}-bssid`}
                band={bandLabel(r.band)}
                section={`wireless.${apOf(r.name)}`}
                value={form.bssid[r.name] ?? ''}
                error={errors[`${id}-${r.name}-bssid`]}
                onChange={(v) => {
                  set('bssid', { ...form.bssid, [r.name]: v });
                }}
              />
            ))}
          <Field
            id={`${id}-ip`}
            label={tr('Router address')}
            error={errors[`${id}-ip`]}
            status={addressFixed}
            {...explain(addressHint ?? tr('The router’s address on this network.'), [`network.${id}.ipaddr`])}
          >
            <Input
              id={`${id}-ip`}
              className="font-mono"
              value={form.ipaddr}
              disabled={net.addressFixed}
              aria-invalid={errors[`${id}-ip`] !== undefined}
              onChange={(e) => {
                set('ipaddr', e.target.value.trim());
              }}
            />
          </Field>
          <Field
            id={`${id}-lease`}
            label={tr('DHCP lease time')}
            {...explain(tr('A shorter DHCP lease makes IP addresses available sooner when guests leave.'), [
              `dhcp.${pool}.leasetime`,
            ])}
          >
            <Select
              value={form.leasetime}
              onValueChange={(v) => {
                set('leasetime', v);
              }}
            >
              <SelectTrigger id={`${id}-lease`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEASE_TIMES.map((l) => (
                  <SelectItem key={l.value} value={l.value}>
                    {l.label}
                  </SelectItem>
                ))}
                {!LEASE_TIMES.some((l) => l.value === form.leasetime) && (
                  <SelectItem value={form.leasetime}>{trNodes('{0} (set elsewhere)', leaseLabel(form.leasetime))}</SelectItem>
                )}
              </SelectContent>
            </Select>
          </Field>
        </MoreSettings>
      </CardContent>
      <div className="flex flex-wrap items-center gap-3 border-t px-5 pt-4">
        <Button
          variant="ghost"
          className="-ml-3 text-destructive hover:bg-destructive-subtle hover:text-destructive"
          disabled={busy}
          onClick={onRemove}
        >
          <Trash2Icon />
          {setUp ? tr('Remove this network') : tr('Discard network')}
        </Button>
        {setUp && <p className="text-xs text-muted-foreground">{tr('Turn off the network to keep its settings.')}</p>}
      </div>
    </Card>
  );
}
