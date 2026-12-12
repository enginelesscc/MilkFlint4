// The Wi-Fi country, searchable, with what that country's law lets Wi-Fi
// do (Linux's regulatory database, read on the router for any country).
import { language, tr, trNodes } from '@/lib/i18n';
import { TriangleAlertIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Field } from '@/components/field';
import { type SearchOption, SearchSelect } from '@/components/search-select';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { usePoll } from '@/hooks/use-poll';
import { type Country, getRegulatory, type RegRule } from '@/lib/api/wireless';
import { explain } from '@/components/explain';
import { Note } from '@/components/note';
import { bands } from './channels';
import { bandLabel, type RadioCountry } from './model';

/** Names people search by that aren't in the list's own names. */
const aliases: Record<string, string> = {
  GB: 'uk britain great britain england scotland wales northern ireland',
  US: 'usa america united states',
  AE: 'uae emirates dubai',
  NL: 'holland',
  KR: 'south korea',
  CZ: 'czech republic czechia',
  RU: 'russia',
  TW: 'taiwan',
};

/** "36–48, 52–64": the 20 MHz channels that fit in a rule's range. */
function channelRanges(band: string, rule: RegRule): string {
  if (rule.no_ofdm === true) return '';
  const step = band === '2g' ? 1 : 4;
  // 144 → 149 isn't a step of 4, so 100–144 and 149–165 stay separate
  const fit = (bands[band]?.channels ?? []).filter(([, mhz]) => mhz - 10 >= rule.start && mhz + 10 <= rule.end).map(([ch]) => ch);
  const runs: string[] = [];
  let first: number | undefined;
  let last: number | undefined;
  for (const ch of [...fit, Number.NaN]) {
    if (first !== undefined && last !== undefined && ch === last + step) {
      last = ch;
      continue;
    }
    if (first !== undefined && last !== undefined) runs.push(first === last ? String(first) : `${String(first)}–${String(last)}`);
    first = last = Number.isNaN(ch) ? undefined : ch;
  }
  return runs.join(', ');
}

// The radar-detection (DFS) standard a country's rules follow: many countries
// adopt one of these three rather than their own (the channels and power are
// still the country's).
const regionNames: Record<string, string> = {
  get ETSI(): string {
    return tr('the ETSI standard');
  },
  get FCC(): string {
    return tr('the FCC standard');
  },
  get JP(): string {
    return tr('the Japanese radar detection standard');
  },
};

function Rules({ country, bandsHere }: { country: string; bandsHere: readonly string[] }): ReactElement | null {
  const reg = usePoll(() => (country === '' ? Promise.resolve(undefined) : getRegulatory(country)), 3_600_000, country).data;
  if (country === '' || reg === undefined) return null;
  const rows = bandsHere.flatMap((band) => {
    const b = bands[band];
    if (b === undefined) return [];
    const rules = reg.rules.filter((r) => r.end > b.from && r.start < b.to && channelRanges(band, r) !== '');
    return [{ band, label: b.label, rules }];
  });
  return (
    // one compact table for every band: channels, the most power, the widest width, and what's special
    <div className="@container flex min-w-0 flex-col gap-2">
      <table className="w-full text-sm">
        <caption className="sr-only">{trNodes('What {0} allows on each band', country)}</caption>
        <thead>
          <tr className="border-b text-left text-xs whitespace-nowrap text-muted-foreground">
            <th scope="col" className="pr-3 pb-1.5 font-medium">
              Band
            </th>
            <th scope="col" className="pr-3 pb-1.5 font-medium">
              {tr('Channels')}
            </th>
            <th scope="col" className="pr-3 pb-1.5 font-medium">
              {tr('Max power')}
            </th>
            <th scope="col" className="pb-1.5 text-right font-medium">
              {tr('Max width')}
            </th>
          </tr>
        </thead>
        {rows.map(({ band, label, rules }) => (
          <tbody key={band} className="border-b last:border-b-0">
            {rules.length === 0 ? (
              <tr>
                <th scope="row" className="py-1.5 pr-3 text-left font-medium whitespace-nowrap">
                  {label}
                </th>
                <td colSpan={3} className="py-1.5 text-destructive">
                  {tr('Not allowed in this country')}
                </td>
              </tr>
            ) : (
              rules.map((r, i) => (
                <tr key={`${String(r.start)}-${String(r.end)}`} className="align-top">
                  {i === 0 && (
                    <th scope="rowgroup" rowSpan={rules.length} className="py-1.5 pr-3 text-left font-medium whitespace-nowrap">
                      {label}
                    </th>
                  )}
                  <td className="py-1.5 pr-3">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="whitespace-nowrap tabular">{channelRanges(band, r)}</span>
                      {r.indoor_only && (
                        <span className="text-xs whitespace-nowrap text-muted-foreground">{tr('indoors only')}</span>
                      )}
                      {r.dfs && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap text-warning">
                          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                          {tr('radar check')}
                        </span>
                      )}
                      {r.no_ir && (
                        <span className="text-xs whitespace-nowrap text-muted-foreground">
                          {tr('Access points are restricted')}
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="py-1.5 pr-3 whitespace-nowrap tabular">
                    {r.eirp} dBm {/* the milliwatts only where there's room: a phone keeps the dBm */}
                    <span className="hidden text-muted-foreground @md:inline">({Math.round(10 ** (r.eirp / 10))} mW)</span>
                  </td>
                  <td className="py-1.5 text-right whitespace-nowrap tabular">{r.max_bw} MHz</td>
                </tr>
              ))
            )}
          </tbody>
        ))}
      </table>
      <p className="text-xs text-muted-foreground">
        {trNodes(
          'Limits come from the router’s wireless-regdb database.{0}',
          reg.dfs_region in regionNames ? ' ' + tr('Radar detection follows {0}.', regionNames[reg.dfs_region] ?? '') : '',
        )}
      </p>
    </div>
  );
}

/** The country, for every band at once, and what its rules let Wi-Fi do: first on the page, condensed. */
export function CountryCard({
  countries,
  value,
  saved,
  mixed,
  radios,
  bandsHere,
  onChange,
}: {
  countries: readonly Country[];
  value: string;
  /** What's set on the router ('' for nothing, or radios with different ones). */
  saved: string;
  /** Each radio's own country when they differ. */
  mixed: readonly RadioCountry[];
  /** Every radio section: the country is set on each. */
  radios: readonly string[];
  bandsHere: readonly string[];
  onChange: (country: string) => void;
}): ReactElement {
  const regions = language === 'de' ? new Intl.DisplayNames('de', { type: 'region', fallback: 'none' }) : undefined;
  const options: SearchOption[] = countries.map((c) => ({
    value: c.code,
    label: `${(/^[A-Z]{2}$/.test(c.code) ? regions?.of(c.code) : undefined) ?? c.name} (${c.code})`,
    keywords: [c.name, aliases[c.code]].filter(Boolean).join(' '),
  }));
  // set before (LuCI, or an older version of this page) to a country with no rules
  const unregulated = value !== '' && !countries.some((c) => c.code === value);
  if (unregulated) options.unshift({ value, label: tr('{0} (no Wi-Fi rules)', value) });
  return (
    // condensed: the heading, the picker and its hint on the left, what the country allows on the right
    <Card aria-labelledby="wifi-country-title">
      <CardContent>
        <div className="grid items-start gap-x-8 gap-y-4 lg:grid-cols-[minmax(15rem,20rem)_minmax(0,1fr)]">
          <div className="flex flex-col gap-1">
            <CardTitle id="wifi-country-title">{tr('Country')}</CardTitle>
            <Field
              id="wifi-country"
              label={tr('Country of installation')}
              labelHidden
              className="pt-1 pb-0"
              {...explain(
                tr(
                  'Choose the country where the router is installed. It determines allowed channels, transmit power, indoor restrictions and radar checks. Check local requirements before using a network outdoors.',
                ),
                radios.map((r) => `wireless.${r}.country`),
              )}
            >
              <SearchSelect id="wifi-country" options={options} value={value} onChange={onChange} placeholder={tr('Not set')} />
            </Field>
            {unregulated && (
              <Note tone="warning" icon={<TriangleAlertIcon />}>
                {trNodes(
                  'This firmware has no regulatory data for {0}. The previous limits remain in effect. Select the country where the router is installed.',
                  value,
                )}
              </Note>
            )}
            {saved === '' && mixed.length > 0 && (
              <Note tone="warning" icon={<TriangleAlertIcon />}>
                {trNodes(
                  'The radios have different country settings ({0}). Saving a country here applies it to every radio.',
                  mixed.map((r) => `${bandLabel(r.band)}: ${r.code === '' ? tr('not set') : r.code}`).join(', '),
                )}
              </Note>
            )}
            {saved === '' && mixed.length === 0 && (
              <Note tone="warning" icon={<TriangleAlertIcon />}>
                {trNodes(
                  'Choose the country where the router is installed. Some bands may be unavailable until you save it.{0}',
                  value === '' ? '' : ' ' + tr('{0} will apply to all bands.', value),
                )}
              </Note>
            )}
          </div>
          <Rules country={value} bandsHere={bandsHere} />
        </div>
      </CardContent>
    </Card>
  );
}
