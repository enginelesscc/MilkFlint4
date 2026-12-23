import { tr } from '@/lib/i18n';
import type { Frequency, RegRule } from '@/lib/api/wireless';
import { bands } from './channels';
import { channelLimit, modesFor, type RadioForm, type RadioOptions, usable, widthAllowed } from './model';

interface Choices {
  dfs: Set<number>;
  channels: Frequency[];
  available: ReturnType<typeof modesFor>;
  widthsOn: (channel: string, widths: readonly string[]) => string[];
  modeWidths: string[];
  limitFor: (channel: string) => number | undefined;
  limit: number | undefined;
  powers: number[];
  errors: Partial<Record<'mode' | 'channel' | 'width' | 'txpower', string>>;
}

/** The picker and Save must agree, including after a country change.
 * An absent capability report is not evidence that an existing setting is invalid.
 */
export function radioChoices(
  form: Pick<RadioForm, 'band' | 'modePrefix' | 'width' | 'channel' | 'txpower' | 'allowDfs'>,
  options: Pick<RadioOptions, 'channels' | 'htmodes' | 'dfs' | 'txpowers'> | undefined,
  rules: readonly RegRule[] | undefined,
): Choices {
  // A switched-off radio may have no frequency list. We can still check its
  // saved channel against the country without offering unreported channels.
  const reportedChannels = options?.channels ?? [];
  const all =
    reportedChannels.length > 0 || rules === undefined
      ? reportedChannels
      : (bands[form.band]?.channels ?? []).map(([channel, mhz]) => ({ channel, mhz }));
  const legal = all.filter((c) => usable(c, rules));
  const channels = reportedChannels.length === 0 ? [] : legal;
  const dfs = new Set(
    rules === undefined
      ? options?.dfs
      : legal.filter((c) => rules.some((r) => r.dfs && c.mhz - 10 >= r.start && c.mhz + 10 <= r.end)).map((c) => c.mhz),
  );
  // acs_exclude_dfs applies to automatic selection only. A fixed DFS
  // channel still goes through the driver's mandatory radar check.
  const candidates = (channel: string): Frequency[] =>
    legal.filter((c) => (channel === 'auto' ? form.allowDfs || !dfs.has(c.mhz) : String(c.channel) === channel));
  const htmodes = options?.htmodes;
  const available = modesFor(form.band, htmodes?.length === 0 ? undefined : htmodes);
  const widthsOn = (channel: string, widths: readonly string[]): string[] => {
    if (rules === undefined || all.length === 0) return [...widths];
    const eligible = candidates(channel);
    return widths.filter((w) => eligible.some((c) => widthAllowed(form.band, c.channel, Number(w), all, rules)));
  };
  const mode = available.find((m) => m.prefix === form.modePrefix);
  const knownEht = form.modePrefix === 'EHT' && (htmodes?.length ?? 0) === 0;
  const modeWidths = widthsOn(form.channel, mode?.widths ?? (knownEht ? [form.width] : []));
  const limitFor = (channel: string): number | undefined => {
    if (rules === undefined) return undefined;
    const limits = candidates(channel).flatMap((c) => channelLimit(rules, c.mhz) ?? []);
    // A fixed power must be valid on every channel Auto can select.
    return limits.length === 0 ? undefined : Math.min(...limits);
  };
  const limit = limitFor(form.channel);
  const reported = options?.txpowers ?? [];
  const powers = [...new Set(reported)].filter((d) => limit === undefined || d <= limit).sort((a, b) => a - b);
  const errors: Choices['errors'] = {};
  if (mode === undefined && !knownEht) errors.mode = tr('Choose a mode supported on this band.');
  if (all.length > 0 && candidates(form.channel).length === 0)
    errors.channel = tr('No matching channel is available. Check the country and channel settings.');
  else if ((mode !== undefined || knownEht) && form.modePrefix !== 'NOHT' && !modeWidths.includes(form.width))
    errors.width = tr('This width is unavailable. Choose a narrower width or another channel.');
  if (
    form.txpower !== '' &&
    ((limit !== undefined && Number(form.txpower) > limit) || (reported.length > 0 && !powers.includes(Number(form.txpower))))
  )
    errors.txpower = tr('Choose a supported power level or Maximum allowed.');
  return { dfs, channels, available, widthsOn, modeWidths, limitFor, limit, powers, errors };
}
