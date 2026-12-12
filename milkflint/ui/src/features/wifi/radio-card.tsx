// A band's radio, in the band's card under its network's fields: its Wi-Fi
// mode, width, channel and power, then the rarely changed (a hidden name, a
// random address, a forced cipher, beamforming), all shown; the card's foot
// points to the Wi-Fi driver page for the rest.
import { tr, trNodes } from '@/lib/i18n';
import { TriangleAlertIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { randomLocalMac } from '@/lib/api/network';
import type { RegRule } from '@/lib/api/wireless';
import { href } from '@/lib/router';
import { blockOf, describeBlock, isPsc6g } from './channels';
import { explain } from '@/components/explain';
import { cipherOption, cipherOptions, type RadioForm, type RadioOptions, standardsFor, validateNetwork } from './model';
import { radioChoices } from './radio-limits';
import { Note } from '@/components/note';

type Set = <K extends keyof RadioForm>(key: K, value: RadioForm[K]) => void;

export function RadioFields({
  form,
  options,
  rules,
  onChange: set,
}: {
  form: RadioForm;
  options: RadioOptions | undefined;
  /** The country's rules, for each channel's power limit. */
  rules: readonly RegRule[] | undefined;
  onChange: Set;
}): ReactElement {
  const id = (field: string): string => `${form.radio}-${field}`;
  const radio = `wireless.${form.radio}`;
  const iface = form.iface === undefined ? undefined : `wireless.${form.iface}`;
  const bssidError = validateNetwork(form).customBssid;
  const { dfs, channels, available, widthsOn, modeWidths, limitFor, limit, powers, errors } = radioChoices(form, options, rules);
  const hasCurrent = form.channel === 'auto' || channels.some((c) => String(c.channel) === form.channel);
  const standards = standardsFor(form.band, available);
  const standard = standards.find((s) => s.value === `${form.modePrefix}:${form.requireMode}`);
  // the 20 MHz channels the chosen channel and width take up (unknown on Auto)
  const width = form.modePrefix === 'NOHT' || form.width === '' ? 20 : Number(form.width);
  const block = form.channel === 'auto' ? undefined : blockOf(form.band, Number(form.channel), width);
  // 5 and 6 GHz blocks are fixed; 2.4 GHz pairs with the channel 4 above (1–6) or below (7–13)
  const fixedBlocks = form.band !== '2g';
  const widestOn = (channel: string, prefix: string): string =>
    widthsOn(channel, available.find((m) => m.prefix === prefix)?.widths ?? []).at(-1) ?? form.width;
  const savedPower = form.txpower === '' ? undefined : Number(form.txpower);
  // none for Open or a mode set elsewhere: a cipher saved with one stays as it is
  const ciphers = cipherOptions.filter((c) => (c.modes as readonly string[]).includes(form.encryption));
  const cipher = form.cipher === '' ? undefined : cipherOption(form.cipher);
  const cipherHint =
    form.cipher === ''
      ? form.encryption === 'psk-mixed'
        ? tr('Automatic selection excludes TKIP. Devices that require TKIP cannot connect.')
        : tr('OpenWrt selects the default ciphers for this radio and security mode.')
      : cipher === undefined
        ? tr('The current cipher was set outside MilkFlint.')
        : tr('Use {0} for this network.', cipher.label);
  const cipherWarning = cipher?.warning;
  const beamformingShown = ['VHT', 'HE', 'EHT'].includes(form.modePrefix);
  const htmode = form.modePrefix === 'NOHT' ? 'NOHT' : `${form.modePrefix}${form.width}`;

  return (
    // two cells of the band card's grid: the radio's fields under the network's, and the card's foot
    <>
      <div className="divide-y border-t @min-[28rem]:col-start-1">
        <Field
          id={id('mode')}
          label={tr('Wi-Fi mode')}
          error={errors.mode}
          {...explain(
            tr(
              '{0} The newest standard the radio runs, and the oldest a device needs to join. In OpenWrt’s terms: {1}{2}.',
              standard?.hint ?? tr('Set outside this page.'),
              htmode,
              form.requireMode === '' ? '' : `, require_mode ${form.requireMode}`,
            ),
            [`${radio}.htmode`, `${radio}.require_mode`],
          )}
        >
          <Select
            value={`${form.modePrefix}:${form.requireMode}`}
            onValueChange={(v) => {
              const [prefix = '', requireMode = ''] = v.split(':');
              set('modePrefix', prefix);
              set('requireMode', requireMode);
              // keep the width if the new mode has it on this channel, otherwise the widest it has
              const widths = widthsOn(form.channel, available.find((m) => m.prefix === prefix)?.widths ?? []);
              if (!widths.includes(form.width)) set('width', prefix === 'NOHT' ? '' : (widths.at(-1) ?? form.width));
            }}
          >
            <SelectTrigger id={id('mode')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {standards.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
              {standard === undefined && (
                <SelectItem disabled value={`${form.modePrefix}:${form.requireMode}`}>
                  {trNodes(
                    '{0}{1} (set elsewhere)',
                    form.modePrefix,
                    form.requireMode === '' ? '' : `, require_mode ${form.requireMode}`,
                  )}
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        </Field>
        {form.modePrefix !== 'NOHT' && (
          <Field
            id={id('width')}
            label={tr('Channel width')}
            {...explain(
              tr('Wider channels can improve throughput. Narrower channels may reduce interference on busy networks.'),
              [`${radio}.htmode`],
            )}
            error={errors.width}
          >
            <Select
              value={form.width}
              onValueChange={(v) => {
                set('width', v);
              }}
            >
              <SelectTrigger id={id('width')} aria-invalid={!modeWidths.includes(form.width)}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {modeWidths.map((w) => (
                  <SelectItem key={w} value={w}>
                    {w} MHz
                  </SelectItem>
                ))}
                {form.width !== '' && !modeWidths.includes(form.width) && (
                  <SelectItem disabled value={form.width}>
                    {trNodes('{0} MHz (not allowed)', form.width)}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </Field>
        )}
        <Field
          id={id('channel')}
          label={tr('Channel')}
          error={errors.channel}
          {...explain(
            form.band === '6g'
              ? block === undefined
                ? tr(
                    'A fixed Preferred Scanning Channel (PSC), such as 5, 21 or 37, helps devices find the 6 GHz network. Automatic channel selection can prevent some Multi-Link networks from starting on the Flint 4.',
                  )
                : tr(
                    'At {0} MHz, this network uses channels {1}. Channel {2} is the primary channel. A Preferred Scanning Channel (PSC) helps devices find the network.',
                    String(width),
                    describeBlock(form.band, block),
                    form.channel,
                  )
              : block === undefined
                ? tr('The router selects a channel when the radio starts.')
                : block.length === 1
                  ? tr('One 20 MHz channel{0}.', dfs.size > 0 ? tr('; DFS marks the ones that need a radar check first') : '')
                  : tr(
                      'At {0} MHz this takes up channels {1}{2}. Channel {3} is the primary: the network announces itself there, and devices that can’t use the whole width use the part it’s in.',
                      String(width),
                      describeBlock(form.band, block),
                      fixedBlocks ? tr(', whichever of them you pick') : '',
                      form.channel,
                    ),
            [`${radio}.channel`],
          )}
        >
          <Select
            value={form.channel}
            onValueChange={(v) => {
              set('channel', v);
              // a width the new channel can't have would stop the network starting
              if (form.modePrefix !== 'NOHT' && !widthsOn(v, [form.width]).includes(form.width))
                set('width', widestOn(v, form.modePrefix));
              // a power above the new channel's limit would only be cut back to it
              const next = limitFor(v);
              if (savedPower !== undefined && next !== undefined && savedPower > next) set('txpower', '');
            }}
          >
            <SelectTrigger id={id('channel')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">{tr('Auto')}</SelectItem>
              {channels.map((c) => (
                <SelectItem key={c.mhz} value={String(c.channel)}>
                  {c.channel} ({(c.mhz / 1000).toFixed(3)} GHz)
                  {form.band === '6g' && isPsc6g(c.channel) ? ' · PSC' : ''}
                  {dfs.has(c.mhz) ? ' ' + tr('· DFS, radar check') : ''}
                </SelectItem>
              ))}
              {!hasCurrent && (
                <SelectItem disabled value={form.channel}>
                  {form.channel}
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        </Field>
        {form.band === '5g' && dfs.size > 0 && (
          <Field
            id={id('dfs')}
            label={tr('Use DFS channels on Auto')}
            {...explain(
              tr(
                'Allow automatic channel selection to include channels that require radar detection. Manual selections always follow the required radar checks.',
              ),
              [`${radio}.acs_exclude_dfs`],
            )}
          >
            <Switch
              id={id('dfs')}
              checked={form.allowDfs}
              onCheckedChange={(v) => {
                set('allowDfs', v);
              }}
            />
          </Field>
        )}
        <Field
          id={id('txpower')}
          label={tr('Transmit power')}
          error={errors.txpower}
          {...explain(
            limit === undefined
              ? tr('The router uses the highest power allowed by the channel, country and radio.')
              : form.channel === 'auto'
                ? tr('Up to {0} dBm, depending on the channel Auto picks.', String(limit))
                : tr('Up to {0} dBm on channel {1}.', String(limit), form.channel),
            [`${radio}.txpower`],
          )}
        >
          <Select
            value={form.txpower === '' ? 'max' : form.txpower}
            onValueChange={(v) => {
              set('txpower', v === 'max' ? '' : v);
            }}
          >
            <SelectTrigger id={id('txpower')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="max">{tr('Maximum allowed')}</SelectItem>
              {powers.map((d) => (
                <SelectItem key={d} value={String(d)}>
                  {d} dBm ({Math.round(10 ** (d / 10))} mW)
                </SelectItem>
              ))}
              {savedPower !== undefined && !powers.includes(savedPower) && (
                <SelectItem disabled value={form.txpower}>
                  {form.txpower} dBm
                  {limit !== undefined && savedPower > limit ? ' ' + tr('(above {0} dBm)', String(limit)) : ''}
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        </Field>
        {iface !== undefined && (
          <>
            <Field
              id={id('hidden')}
              label={tr('Hide the network name')}
              {...explain(tr('Enter the network name manually when connecting a device.'), [`${iface}.hidden`])}
            >
              <Switch
                id={id('hidden')}
                checked={form.hidden}
                onCheckedChange={(v) => {
                  set('hidden', v);
                }}
              />
            </Field>
            <Field
              id={id('random-bssid')}
              label={tr('Randomise BSSID at startup')}
              {...explain(tr('Generate a new access point address each time Wi-Fi starts. The network name stays the same.'), [
                `${iface}.macaddr`,
              ])}
            >
              <Switch
                id={id('random-bssid')}
                checked={form.randomBssid}
                onCheckedChange={(v) => {
                  set('randomBssid', v);
                }}
              />
            </Field>
            {!form.randomBssid && (
              <Field
                id={id('custom-bssid')}
                label={tr('Custom BSSID (MAC)')}
                {...explain(
                  tr('Leave this blank to use the radio’s default address, or enter a fixed MAC address for this network.'),
                  [`${iface}.macaddr`],
                )}
                error={bssidError}
              >
                <div className="flex flex-wrap gap-2">
                  <Input
                    id={id('custom-bssid')}
                    className="max-w-52 font-mono"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={tr('Hardware default')}
                    value={form.customBssid ?? ''}
                    aria-invalid={bssidError !== undefined}
                    onChange={(e) => {
                      set('customBssid', e.target.value);
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      set('customBssid', randomLocalMac());
                    }}
                  >
                    {tr('Random')}
                  </Button>
                  {(form.customBssid ?? '') !== '' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        set('customBssid', '');
                      }}
                    >
                      {tr('Reset')}
                    </Button>
                  )}
                </div>
              </Field>
            )}
          </>
        )}
        {iface !== undefined && ciphers.length > 0 && (
          <Field id={id('cipher')} label={tr('Encryption cipher')} {...explain(cipherHint, [`${iface}.encryption`])}>
            <Select
              value={form.cipher === '' ? 'auto' : form.cipher}
              onValueChange={(v) => {
                set('cipher', v === 'auto' ? '' : v);
              }}
            >
              <SelectTrigger id={id('cipher')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">{tr('Auto')}</SelectItem>
                {ciphers.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
                {form.cipher !== '' && !ciphers.some((c) => c.value === form.cipher) && (
                  <SelectItem disabled value={form.cipher}>
                    {trNodes('{0} (set elsewhere)', cipher?.label ?? form.cipher)}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
            {cipherWarning !== undefined && (
              <Note tone="warning" icon={<TriangleAlertIcon />}>
                {cipherWarning}
              </Note>
            )}
          </Field>
        )}
        {beamformingShown && (
          <>
            <Field
              id={id('beamforming')}
              label="Beamforming"
              {...explain(
                tr(
                  'Direct the Wi-Fi signal towards compatible devices to improve range and throughput. See Wi-Fi driver for each band’s current settings.',
                ),
                [`${radio}.su_beamformer`, `${radio}.he_su_beamformer`, `${radio}.eht_su_beamformer`],
              )}
            >
              <Switch
                id={id('beamforming')}
                checked={form.beamforming}
                onCheckedChange={(v) => {
                  set('beamforming', v);
                  // MU-MIMO is beamforming to several devices: it can't stay on without it
                  if (!v) set('muMimo', false);
                }}
              />
            </Field>
            <Field
              id={id('mumimo')}
              label="MU-MIMO"
              status={form.beamforming ? undefined : tr('Needs beamforming.')}
              {...explain(
                tr(
                  'MU-MIMO lets the router send data to several devices at once. If an older device disconnects under heavy load, try turning this off.',
                ),
                [`${radio}.mu_beamformer`, `${radio}.he_mu_beamformer`, `${radio}.eht_mu_beamformer`, `${radio}.mu_beamformee`],
              )}
            >
              <Switch
                id={id('mumimo')}
                checked={form.muMimo}
                disabled={!form.beamforming}
                onCheckedChange={(v) => {
                  set('muMimo', v);
                }}
              />
            </Field>
          </>
        )}
      </div>
      {/* the card's foot: where the rest of the radio's settings are */}
      <p className="col-span-full self-end border-t pt-4 text-sm text-muted-foreground">
        {trNodes(
          'For further settings, see the {0}.',
          <a href={href('wifi-driver')} className="font-medium link">
            {tr('Wi-Fi driver page')}
          </a>,
        )}
      </p>
    </>
  );
}
