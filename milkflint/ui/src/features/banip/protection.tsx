// The protection tab estimates peak memory while banIP loads the
// selected lists. Save only the options the user changed.
import { tr, trNodes } from '@/lib/i18n';
import {
  BuildingIcon,
  CalendarClockIcon,
  CheckIcon,
  ChevronDownIcon,
  GaugeIcon,
  GlobeIcon,
  InfoIcon,
  ListIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  TriangleAlertIcon,
  XIcon,
} from 'lucide-react';
import { type ReactElement, useEffect, useId, useMemo, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { Note } from '@/components/note';
import { SaveBar } from '@/components/save-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { ApplyState } from '@/hooks/use-apply';
import { formatBytes, formatNumber } from '@/lib/format';
import { cn, errorMessage } from '@/lib/utils';
import { type BanipConfig, type BanipStatus, enableBanip, type Feed, saveOptions } from './api';
import { CATEGORIES, type Category, infoOf, PRESETS, type PresetId, type Risk } from './feeds';
import { FeedSheet } from './feed-sheet';
import {
  countryWarnings,
  type Direction,
  estimate,
  feedDirection,
  limitText,
  memoryCheck,
  needsKey,
  portLimit,
  presetOf,
  REGIONS,
  RESULTS,
  selectionOf,
  withDirection,
  withPreset,
} from './model';
import { checkValue, effective, type OptionName, type Options, optionChanges } from './options';
import { Segmented } from '@/components/ui/segmented';

const KEYS: readonly OptionName[] = [
  'ban_feed',
  'ban_feedin',
  'ban_feedout',
  'ban_feedinout',
  'ban_feedreset',
  'ban_country',
  'ban_region',
  'ban_countrysplit',
  'ban_asn',
  'ban_asnsplit',
  // set in a list's row (urlhaus): the lists that need one
  'ban_authkey',
];

const DIRECTIONS: readonly { value: Direction; label: string; title: string }[] = [
  {
    value: 'in',
    get label(): string {
      return tr('In');
    },
    get title(): string {
      return tr('Blocks connections coming in from these addresses');
    },
  },
  {
    value: 'out',
    get label(): string {
      return tr('Out');
    },
    get title(): string {
      return tr('Blocks your devices reaching these addresses');
    },
  },
  {
    value: 'inout',
    get label(): string {
      return tr('Both');
    },
    get title(): string {
      return tr('Both ways');
    },
  },
];

const RISK: Record<Risk, { label: string; variant: 'secondary' | 'warning' | 'destructive' } | null> = {
  low: null,
  some: {
    get label(): string {
      return tr('Some false positives');
    },
    variant: 'warning',
  },
  high: {
    get label(): string {
      return tr('Many false positives');
    },
    variant: 'destructive',
  },
};

const RISK_ORDER: Record<Risk, number> = { low: 0, some: 1, high: 2 };

const list = (o: Options, k: OptionName): readonly string[] => {
  const v = effective(o, k);
  return typeof v === 'string' ? [] : v;
};

const mb = (kb: number): string => formatBytes(Math.max(0, kb) * 1024);

export interface Draft {
  options: Options;
  milkflint: Record<string, string>;
}

function initialDraft(c: BanipConfig): Draft {
  const options: Options = {};
  for (const k of KEYS) options[k] = c.options?.[k] ?? null;
  return { options, milkflint: { ...(c.milkflint ?? {}) } };
}

function MemoryMeter({ c, opts }: { c: BanipConfig; opts: Options }): ReactElement | null {
  const regions = useMemo(() => new Map((c.countries ?? []).map((x) => [x.code, x.region])), [c.countries]);
  if (c.meta === undefined || c.memory === undefined) return null;
  const all: Options = { ...(c.options ?? {}), ...opts };
  const est = estimate(selectionOf(all, regions), c.meta, c.known ?? {}, c.cpus ?? 1);
  const now = estimate(selectionOf(c.options ?? {}, regions), c.meta, c.known ?? {}, c.cpus ?? 1);
  const check = memoryCheck(est, c.memory, c.runtime?.counts?.elements ?? 0, now.perEntry);
  const total = Math.max(1, check.totalKb);
  const w = (kb: number): string => `${String(Math.max(0, Math.min(100, (kb / total) * 100)))}%`;
  const used = total - check.availableKb - check.freedKb;
  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={tr(
          'Memory: {0} kept for the lists, {1} more while loading, {2} left of {3}',
          mb(est.keptKb),
          mb(est.loadKb),
          mb(check.leftKb),
          mb(total),
        )}
      >
        <div className="h-full bg-muted-foreground/35" style={{ width: w(used) }} />
        <div className={cn('h-full', check.ok ? 'bg-primary' : 'bg-destructive')} style={{ width: w(est.keptKb) }} />
        <div className={cn('h-full', check.ok ? 'bg-primary/40' : 'bg-destructive/50')} style={{ width: w(est.loadKb) }} />
      </div>
      <p className={cn('text-xs', check.ok ? 'text-muted-foreground' : 'text-destructive')}>
        {est.entries === 0
          ? tr('No lists chosen.')
          : tr(
              'About {0} addresses. The lists use {1} of memory and need an extra {2} while loading.',
              formatNumber(Math.round(est.entries / 100) * 100),
              mb(est.keptKb),
              mb(est.loadKb),
            ) + ' '}
        {check.ok
          ? tr(
              'An estimated {0} of {1} of memory will remain free while the lists load. Each update downloads about {2}.',
              mb(check.leftKb),
              mb(total),
              mb(est.downloadKb),
            )
          : tr(
              'That would leave the router short: only {0} free while loading, under the {1} it keeps for everything else. Choose fewer lists, or a split size (Advanced, Firewall).',
              mb(check.leftKb),
              mb(check.reserveKb),
            )}
      </p>
    </div>
  );
}

function PresetPicker({
  value,
  onChange,
  c,
}: {
  value: PresetId;
  onChange: (p: PresetId) => void;
  c: BanipConfig;
}): ReactElement {
  const regions = useMemo(() => new Map((c.countries ?? []).map((x) => [x.code, x.region])), [c.countries]);
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={`${id}-label`} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <span id={`${id}-label`} className="sr-only">
        {tr('How much to block')}
      </span>
      {PRESETS.map((p) => {
        const on = p.id === value;
        const cost =
          c.meta === undefined || p.id === 'off' || p.id === 'custom'
            ? null
            : estimate(
                selectionOf({ ...(c.options ?? {}), ban_feed: p.feeds, ban_country: [], ban_asn: [] }, regions),
                c.meta,
                c.known ?? {},
                c.cpus ?? 1,
              );
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => {
              onChange(p.id);
            }}
            className={cn(
              'flex flex-col items-start gap-1.5 rounded-lg border px-4 py-3 text-left transition-colors',
              on ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'bg-card hover:bg-accent/50',
            )}
          >
            <span className="flex w-full items-center gap-2">
              <span
                className={cn(
                  'flex size-4 items-center justify-center rounded-full border',
                  on ? 'border-primary' : 'border-input',
                )}
                aria-hidden="true"
              >
                {on && <span className="size-2 rounded-full bg-primary" />}
              </span>
              <span className="text-sm font-semibold">{p.title}</span>
            </span>
            <span className="text-xs text-muted-foreground">{p.text}</span>
            {cost !== null && (
              <span className="mt-auto pt-1 text-xs tabular">
                {trNodes(
                  '{0} lists, about {1} thousand addresses: {2} of memory, {3} to download at each update',
                  p.feeds.length,
                  formatNumber(Math.round(cost.entries / 1000)),
                  mb(cost.keptKb),
                  mb(cost.downloadKb),
                )}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function FeedRow({
  f,
  on,
  dir,
  reset,
  entries,
  known,
  result,
  loaded,
  onToggle,
  onDirection,
  onReset,
  onEdit,
  authKey,
}: {
  f: Feed;
  on: boolean;
  dir: Direction;
  reset: boolean;
  entries: number | undefined;
  known: boolean;
  result: string | undefined;
  loaded: boolean;
  onToggle: (v: boolean) => void;
  onDirection: (d: Direction) => void;
  onReset: (v: boolean) => void;
  onEdit: (() => void) | undefined;
  /** the Auth-Key, for a list that needs one (banIP has one for all of them) */
  authKey: { value: string; onChange: (v: string) => void } | undefined;
}): ReactElement {
  const info = infoOf(f.name);
  const risk = RISK[info?.risk ?? 'low'];
  const limit = portLimit(f.flag);
  const id = `banip-feed-${f.name}`;
  return (
    // the switch beside the name at every width; the direction under the text on a phone, at the right from sm
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4">
      <Switch id={id} className="mt-0.5 shrink-0" checked={on} onCheckedChange={onToggle} aria-describedby={`${id}-text`} />
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <label htmlFor={id} className="text-sm font-medium">
            {f.name}
          </label>
          {risk !== null && <Badge variant={risk.variant}>{risk.label}</Badge>}
          {f.own && <Badge variant="secondary">{tr('Custom')}</Badge>}
          {f.changed && !f.own && <Badge variant="outline">{tr('changed')}</Badge>}
        </div>
        <p id={`${id}-text`} className="text-sm text-muted-foreground">
          {info?.text ?? f.descr ?? ''}
          {info?.riskText !== undefined && <span className="text-xs"> {info.riskText}</span>}
          {authKey !== undefined && (
            <span className="text-xs">
              {trNodes(
                'This list requires an Auth-Key{0}. banIP skips the download until you enter the key.',
                info?.keyFrom === undefined ? (
                  ' ' + tr('from the list’s provider')
                ) : (
                  <>
                    {trNodes(
                      ', free from {0}',
                      <a href={info.keyFrom.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                        {info.keyFrom.name}
                      </a>,
                    )}
                  </>
                ),
              )}
            </span>
          )}
        </p>
        <p className="text-xs text-muted-foreground tabular">
          {entries !== undefined && entries > 0
            ? tr('{0}{1} addresses', known ? '' : 'about ', formatNumber(entries))
            : tr('size unknown until it’s loaded')}
          {limit !== null && !reset ? tr(', on {0} only', limitText(limit)) : ''}
          {on && loaded && result === undefined ? ', loaded' : ''}
          {result !== undefined && (
            <span className="text-warning">{trNodes(', last update: {0}', RESULTS[result] ?? result)}</span>
          )}
        </p>
        {authKey !== undefined && on && <AuthKeyField name={f.name} {...authKey} />}
        {limit !== null && on && (
          <label className="flex w-fit items-center gap-2 text-xs text-muted-foreground">
            <Switch checked={reset} onCheckedChange={onReset} className="scale-90" aria-label={tr('{0}: every port', f.name)} />
            {trNodes('Every port, not only {0}', limit.ports.join(', '))}
          </label>
        )}
      </div>
      <div className="col-start-2 flex items-center gap-2 sm:col-start-3 sm:row-start-1">
        <Segmented label={tr('{0}: direction', f.name)} value={dir} options={DIRECTIONS} onChange={onDirection} disabled={!on} />
        {onEdit !== undefined && (
          <Button variant="ghost" size="icon" className="size-8" aria-label={tr('Edit {0}', f.name)} onClick={onEdit}>
            <PencilIcon />
          </Button>
        )}
      </div>
    </li>
  );
}

// The key a list with "{authkey}" in its address needs: banIP has one for
// all of them (ban_authkey), as luci-app-banip's Feed Auth-Key. Hidden as
// it's typed, like a password: it's a personal account's.
function AuthKeyField({ name, value, onChange }: { name: string; value: string; onChange: (v: string) => void }): ReactElement {
  const id = useId();
  const bad = value !== '' && checkValue('ban_authkey', value) !== null;
  return (
    <div className="flex max-w-sm flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        Auth-Key {value === '' && <span className="text-warning">{trNodes('(not set: {0} is skipped)', name)}</span>}
      </label>
      <Input
        id={id}
        type="password"
        autoComplete="off"
        spellCheck={false}
        className="h-8"
        value={value}
        aria-invalid={bad}
        onChange={(e) => {
          onChange(e.target.value.trim());
        }}
      />
      {bad && <p className="text-xs text-destructive">{tr('Letters, digits, - and _ only.')}</p>}
    </div>
  );
}

function Catalogue({
  c,
  s,
  opts,
  setOpts,
  onFeedSaved,
}: {
  c: BanipConfig;
  s: BanipStatus | undefined;
  opts: Options;
  setOpts: (o: Options) => void;
  onFeedSaved: () => void;
}): ReactElement {
  const [q, setQ] = useState('');
  const [onlyOn, setOnlyOn] = useState(false);
  const [editing, setEditing] = useState<Feed | 'new'>();
  const regions = useMemo(() => new Map((c.countries ?? []).map((x) => [x.code, x.region])), [c.countries]);
  const all: Options = { ...(c.options ?? {}), ...opts };
  const est =
    c.meta === undefined
      ? undefined
      : estimate(
          selectionOf({ ...all, ban_feed: (c.catalogue ?? []).map((f) => f.name) }, regions),
          c.meta,
          c.known ?? {},
          c.cpus ?? 1,
        );
  const feeds = list(opts, 'ban_feed');
  const reset = list(opts, 'ban_feedreset');
  const results = s?.last?.results ?? {};
  const loadedSets = new Set(s?.feeds ?? []);
  const known = c.known ?? {};
  const query = q.trim().toLowerCase();
  const shown = (c.catalogue ?? []).filter((f) => f.name !== 'country' && f.name !== 'asn');
  const match = (f: Feed): boolean =>
    (!onlyOn || feeds.includes(f.name)) &&
    (query === '' || `${f.name} ${f.descr ?? ''} ${infoOf(f.name)?.text ?? ''}`.toLowerCase().includes(query));
  const category = (f: Feed): Category => (f.own && !f.builtin ? 'own' : (infoOf(f.name)?.category ?? 'attackers'));
  const toggle = (name: string, v: boolean): void => {
    setOpts({ ...opts, ban_feed: v ? [...feeds.filter((x) => x !== name), name] : feeds.filter((x) => x !== name) });
  };
  return (
    <Card>
      <CardHeading
        icon={ListIcon}
        title={tr('Lists')}
        description={tr(
          'banIP updates these lists automatically. Inbound rules block connections from listed addresses. Outbound rules block connections to them.',
        )}
        action={
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setEditing('new');
            }}
          >
            <PlusIcon /> {tr('Add a list')}
          </Button>
        }
      />
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <SearchIcon className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input
              aria-label={tr('Find a list')}
              placeholder={tr('Find a list')}
              className="pl-8"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
              }}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Switch checked={onlyOn} onCheckedChange={setOnlyOn} aria-label={tr('Show enabled lists only')} />
            {trNodes('Enabled lists only ({0})', feeds.filter((f) => f !== 'country' && f !== 'asn').length)}
          </label>
        </div>
        {CATEGORIES.map((cat) => {
          const rows = shown
            .filter((f) => category(f) === cat.id && match(f))
            .sort(
              (a, z) =>
                (RISK_ORDER[infoOf(a.name)?.risk ?? 'low'] - RISK_ORDER[infoOf(z.name)?.risk ?? 'low']) * 100 +
                a.name.localeCompare(z.name),
            );
          if (rows.length === 0) return null;
          const chosen = rows.filter((f) => feeds.includes(f.name)).length;
          return (
            // collapsed unless one of its lists is on (or a search is showing them)
            <details key={cat.id} className="group flex flex-col" open={query !== '' || onlyOn || chosen > 0}>
              <summary className="flex cursor-pointer list-none items-start gap-3 border-b pb-2">
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold">
                    {cat.title}
                    <span className="ml-2 text-xs font-normal text-muted-foreground tabular">
                      {chosen > 0
                        ? tr('{0} of {1} on', String(chosen), String(rows.length))
                        : tr('{0} lists', String(rows.length))}
                    </span>
                  </h3>
                  <p className="text-xs text-muted-foreground">{cat.text}</p>
                </div>
                <ChevronDownIcon
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <ul className="divide-y">
                {rows.map((f) => {
                  const k4 = known[`${f.name}.v4`];
                  const k6 = known[`${f.name}.v6`];
                  const isKnown = k4 !== undefined || k6 !== undefined;
                  const entries = isKnown ? (k4 ?? 0) + (k6 ?? 0) : est?.sizes[f.name];
                  const res = results[`${f.name}.v4`] ?? results[`${f.name}.v6`] ?? results[f.name];
                  return (
                    <FeedRow
                      key={f.name}
                      f={f}
                      on={feeds.includes(f.name)}
                      dir={feedDirection(f.name, f, opts)}
                      reset={reset.includes(f.name)}
                      entries={entries}
                      known={isKnown}
                      result={res}
                      loaded={loadedSets.has(f.name)}
                      onToggle={(v) => {
                        toggle(f.name, v);
                      }}
                      onDirection={(d) => {
                        setOpts(withDirection(opts, f.name, d, f));
                      }}
                      onReset={(v) => {
                        setOpts({
                          ...opts,
                          ban_feedreset: v ? [...reset.filter((x) => x !== f.name), f.name] : reset.filter((x) => x !== f.name),
                        });
                      }}
                      onEdit={
                        f.own
                          ? () => {
                              setEditing(f);
                            }
                          : undefined
                      }
                      authKey={
                        needsKey(f)
                          ? {
                              value: typeof opts.ban_authkey === 'string' ? opts.ban_authkey : '',
                              onChange: (v) => {
                                setOpts({ ...opts, ban_authkey: v === '' ? null : v });
                              },
                            }
                          : undefined
                      }
                    />
                  );
                })}
              </ul>
            </details>
          );
        })}
        {shown.filter(match).length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">{trNodes('No list matches “{0}”.', q)}</p>
        )}
        {c.custom?.state === 'edited' && (
          <p className="flex items-start gap-2 text-sm text-warning">
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />{' '}
            {tr(
              'The custom list file was edited outside MilkFlint. Under Advanced → Downloads, import the changes or restore the default catalogue before adding lists.',
            )}
          </p>
        )}
      </CardContent>
      {editing !== undefined && (
        <FeedSheet
          feed={editing === 'new' ? undefined : editing}
          names={(c.catalogue ?? []).map((f) => f.name)}
          onClose={() => {
            setEditing(undefined);
          }}
          onSaved={() => {
            setEditing(undefined);
            onFeedSaved();
          }}
        />
      )}
    </Card>
  );
}

function Countries({ c, opts, setOpts }: { c: BanipConfig; opts: Options; setOpts: (o: Options) => void }): ReactElement {
  const [q, setQ] = useState('');
  const chosen = list(opts, 'ban_country');
  const regions = list(opts, 'ban_region');
  const feeds = list(opts, 'ban_feed');
  const countryFeed = (c.catalogue ?? []).find((f) => f.name === 'country');
  const query = q.trim().toLowerCase();
  const byCode = new Map((c.countries ?? []).map((x) => [x.code, x]));
  const blocked = new Set([...chosen, ...(c.countries ?? []).filter((x) => regions.includes(x.region)).map((x) => x.code)]);
  const warn = countryWarnings([...blocked], c.wifi_country);
  const set = (codes: readonly string[], regs: readonly string[]): void => {
    const any = codes.length > 0 || regs.length > 0;
    setOpts({
      ...opts,
      ban_country: [...codes],
      ban_region: [...regs],
      ban_feed: any ? [...feeds.filter((f) => f !== 'country'), 'country'] : feeds.filter((f) => f !== 'country'),
    });
  };
  return (
    <Card>
      <CardHeading
        icon={GlobeIcon}
        title={tr('Countries')}
        description={tr(
          'IPdeny groups addresses by their country of registration. Inbound rules cover the router and forwarded ports. Outbound rules apply to connections from your devices.',
        )}
        action={
          countryFeed !== undefined && (
            <Segmented
              label={tr('Countries: direction')}
              value={feedDirection('country', countryFeed, opts)}
              options={DIRECTIONS}
              disabled={blocked.size === 0}
              onChange={(d) => {
                setOpts(withDirection(opts, 'country', d, countryFeed));
              }}
            />
          )
        }
      />
      <CardContent className="flex flex-col gap-4">
        {blocked.size > 0 && (
          <Note tone="info" icon={<InfoIcon />} title={tr('How banIP identifies a VPN location')}>
            {tr(
              'A VPN server’s IP address may be registered in a different country from the location you selected. Use Lookup to check whether banIP blocks that address, including connections to forwarded ports.',
            )}
          </Note>
        )}
        {blocked.size > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {[...regions].map((r) => (
              <Badge key={r} variant="secondary" className="gap-1 pr-1">
                {REGIONS.find((x) => x.id === r)?.title ?? r}
                <button
                  type="button"
                  aria-label={tr('Stop blocking {0}', r)}
                  className="-mr-0.5 flex size-6 items-center justify-center rounded-full hover:bg-foreground/10"
                  onClick={() => {
                    set(
                      chosen,
                      regions.filter((x) => x !== r),
                    );
                  }}
                >
                  <XIcon className="size-3" />
                </button>
              </Badge>
            ))}
            {chosen.map((code) => (
              <Badge key={code} variant="secondary" className="gap-1 pr-1">
                {byCode.get(code)?.name ?? code}
                <button
                  type="button"
                  aria-label={tr('Stop blocking {0}', byCode.get(code)?.name ?? code)}
                  className="-mr-0.5 flex size-6 items-center justify-center rounded-full hover:bg-foreground/10"
                  onClick={() => {
                    set(
                      chosen.filter((x) => x !== code),
                      regions,
                    );
                  }}
                >
                  <XIcon className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
        {warn.length > 0 && (
          <p className="flex items-start gap-2 text-sm text-warning">
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
            {trNodes(
              'Your Wi-Fi country is {0}. Blocking this country can also block local connections. Outbound rules may prevent access to local websites.',
              byCode.get(warn[0] ?? '')?.name ?? warn[0],
            )}
          </p>
        )}
        <Input
          aria-label={tr('Find a country')}
          placeholder={tr('Find a country')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
          }}
          className="sm:max-w-xs"
        />
        <ul className="flex flex-col divide-y border-y">
          {REGIONS.map((r) => {
            const members = (c.countries ?? []).filter(
              (x) => x.region === r.id && (query === '' || x.name.toLowerCase().includes(query) || x.code === query),
            );
            if (members.length === 0) return null;
            const whole = regions.includes(r.id);
            return (
              <li key={r.id}>
                <details className="group" open={query !== ''}>
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-sm [&::-webkit-details-marker]:hidden">
                    <ChevronDownIcon
                      className="size-4 shrink-0 text-muted-foreground transition-transform duration-fast group-open:rotate-180"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 font-medium">{r.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular">
                      {whole
                        ? tr('all blocked')
                        : tr('{0} of {1}', String(members.filter((x) => blocked.has(x.code)).length), String(members.length))}
                    </span>
                  </summary>
                  <div className="flex flex-col gap-3 pb-3 pl-6">
                    <label className="flex w-fit items-center gap-2 text-sm text-muted-foreground">
                      <Switch
                        checked={whole}
                        aria-label={tr('The whole region: {0}', r.title)}
                        onCheckedChange={(v) => {
                          set(chosen, v ? [...regions, r.id] : regions.filter((x) => x !== r.id));
                        }}
                      />
                      {trNodes('The whole region ({0})', r.id)}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {members.map((x) => {
                        const on = blocked.has(x.code);
                        return (
                          <button
                            key={x.code}
                            type="button"
                            aria-pressed={on}
                            disabled={whole}
                            onClick={() => {
                              set(on ? chosen.filter((y) => y !== x.code) : [...chosen, x.code], regions);
                            }}
                            className={cn(
                              'inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs transition-colors disabled:opacity-60',
                              on
                                ? 'border-primary bg-primary/5 font-medium text-foreground ring-1 ring-primary'
                                : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                            )}
                          >
                            {on && <CheckIcon className="size-3" aria-hidden="true" />}
                            {x.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
        <div className="flex w-fit items-center gap-2 text-sm text-muted-foreground">
          <Switch
            checked={effective(opts, 'ban_countrysplit') === '1'}
            aria-label={tr('A set per country')}
            onCheckedChange={(v) => {
              setOpts({ ...opts, ban_countrysplit: v ? '1' : '0' });
            }}
          />
          {tr('Show separate counts for each country under Activity')}
        </div>
      </CardContent>
    </Card>
  );
}

function Asns({ c, opts, setOpts }: { c: BanipConfig; opts: Options; setOpts: (o: Options) => void }): ReactElement {
  const [v, setV] = useState('');
  const asns = list(opts, 'ban_asn');
  const feeds = list(opts, 'ban_feed');
  const asnFeed = (c.catalogue ?? []).find((f) => f.name === 'asn');
  const n = v.trim().replace(/^as/i, '');
  const bad = n !== '' && (!/^[1-9]\d{0,9}$/.test(n) || Number(n) > 4294967295);
  const set = (l: readonly string[]): void => {
    setOpts({
      ...opts,
      ban_asn: [...l],
      ban_feed: l.length > 0 ? [...feeds.filter((f) => f !== 'asn'), 'asn'] : feeds.filter((f) => f !== 'asn'),
    });
  };
  return (
    <Card>
      <CardHeading
        icon={BuildingIcon}
        title={tr('Networks by number (ASN)')}
        description={tr(
          'Block an entire provider or organisation by its autonomous system number (ASN). The address lists come from ipinfo.app.',
        )}
        action={
          asnFeed !== undefined && (
            <Segmented
              label={tr('Networks: direction')}
              value={feedDirection('asn', asnFeed, opts)}
              options={DIRECTIONS}
              disabled={asns.length === 0}
              onChange={(d) => {
                setOpts(withDirection(opts, 'asn', d, asnFeed));
              }}
            />
          )
        }
      />
      <CardContent className="flex flex-col gap-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (n !== '' && !bad && !asns.includes(n)) set([...asns, n]);
            setV('');
          }}
        >
          <Input
            aria-label={tr('An AS number')}
            placeholder={tr('AS number, e.g. 64496')}
            className="tabular sm:max-w-xs"
            value={v}
            aria-invalid={bad}
            onChange={(e) => {
              setV(e.target.value);
            }}
          />
          <Button type="submit" variant="outline" disabled={n === '' || bad}>
            <PlusIcon /> {tr('Add')}
          </Button>
        </form>
        {bad && <p className="text-xs text-destructive">{tr('A number from 1 to 4294967295.')}</p>}
        {asns.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {asns.map((a) => (
              <Badge key={a} variant="secondary" className="gap-1 pr-1 tabular">
                AS{a}
                <button
                  type="button"
                  aria-label={tr('Remove AS{0}', a)}
                  className="-mr-0.5 flex size-6 items-center justify-center rounded-full hover:bg-foreground/10"
                  onClick={() => {
                    set(asns.filter((x) => x !== a));
                  }}
                >
                  <XIcon className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
        <div className="flex w-fit items-center gap-2 text-sm text-muted-foreground">
          <Switch
            checked={effective(opts, 'ban_asnsplit') === '1'}
            aria-label={tr('A set per network')}
            onCheckedChange={(x) => {
              setOpts({ ...opts, ban_asnsplit: x ? '1' : '0' });
            }}
          />
          {tr('A set per network (each counted on its own)')}
        </div>
      </CardContent>
    </Card>
  );
}

const SCHEDULES = [
  {
    value: 'daily',
    get label(): string {
      return tr('Every day');
    },
  },
  {
    value: '12h',
    get label(): string {
      return tr('Twice a day');
    },
  },
  {
    value: '6h',
    get label(): string {
      return tr('Every 6 hours');
    },
  },
  {
    value: 'weekly',
    get label(): string {
      return tr('Once a week');
    },
  },
  {
    value: 'off',
    get label(): string {
      return tr('Only when I ask');
    },
  },
];
const getDays = () => [tr('Sunday'), tr('Monday'), tr('Tuesday'), tr('Wednesday'), tr('Thursday'), tr('Friday'), tr('Saturday')];

function Updates({ m, setM }: { m: Record<string, string>; setM: (m: Record<string, string>) => void }): ReactElement {
  const schedule = m['schedule'] ?? 'daily';
  const time = m['time'] ?? '04:00';
  const timeOk = /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  return (
    <Card>
      <CardHeading
        icon={CalendarClockIcon}
        title="Updates"
        description={tr(
          'Choose how often banIP downloads new lists. If an update fails, banIP keeps the last successful download.',
        )}
      />
      <CardContent className="divide-y">
        <Field id="banip-schedule" label={tr('Update the lists')}>
          <Select
            value={schedule}
            onValueChange={(v) => {
              setM({ ...m, schedule: v });
            }}
          >
            <SelectTrigger id="banip-schedule">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SCHEDULES.map((x) => (
                <SelectItem key={x.value} value={x.value}>
                  {x.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {schedule !== 'off' && (
          <Field
            id="banip-time"
            label={schedule === '6h' || schedule === '12h' ? tr('Starting at') : tr('At')}
            hint={tr('Uses the router’s local time. Choose a time when the network is quiet.')}
            error={timeOk ? undefined : tr('Enter a time such as 04:30.')}
          >
            <Input
              id="banip-time"
              type="time"
              value={time}
              className="w-32"
              onChange={(e) => {
                setM({ ...m, time: e.target.value });
              }}
            />
          </Field>
        )}
        {schedule === 'weekly' && (
          <Field id="banip-day" label={tr('On')}>
            <Select
              value={m['day'] ?? '0'}
              onValueChange={(v) => {
                setM({ ...m, day: v });
              }}
            >
              <SelectTrigger id="banip-day">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {getDays().map((d, i) => (
                  <SelectItem key={d} value={String(i)}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
      </CardContent>
    </Card>
  );
}

export function ProtectionTab({
  c,
  s,
  onSaved,
  onPick,
}: {
  c: BanipConfig;
  s: BanipStatus | undefined;
  onSaved: () => void;
  /** The preset card chosen here and not saved yet, so the page's switch can start it. */
  onPick?: (p: PresetId | undefined) => void;
}): ReactElement {
  const [draft, setDraft] = useState<Draft>(() => initialDraft(c));
  // a preset card chosen here: the one way this tab turns banIP on or off
  const [picked, setPicked] = useState<PresetId>();
  useEffect(() => {
    onPick?.(picked);
    return () => onPick?.(undefined);
  }, [picked, onPick]);
  const [state, setState] = useState<ApplyState>({ phase: 'idle' });
  const saved = initialDraft(c);
  const enabled = c.enabled === true;
  const ap = c.mode === 'ap';
  const regions = useMemo(() => new Map((c.countries ?? []).map((x) => [x.code, x.region])), [c.countries]);
  const all: Options = { ...(c.options ?? {}), ...draft.options };
  const allowOnly = effective(all, 'ban_allowlistonly') === '1';
  const preset: PresetId = picked ?? (enabled ? presetOf(all, true) : 'off');
  const turnOn = picked !== undefined && picked !== 'off' && !enabled;
  const turnOff = picked === 'off' && enabled;
  const changes = optionChanges(saved.options, draft.options);
  const milkflint: Record<string, string> = {
    ...draft.milkflint,
    ...(enabled || turnOn ? { preset: preset === 'off' ? 'custom' : preset } : {}),
  };
  if (turnOff) milkflint['preset'] = 'off';
  const mchanges: Record<string, string> = {};
  for (const [k, v] of Object.entries(milkflint)) if (saved.milkflint[k] !== v) mchanges[k] = v;
  const dirty = Object.keys(changes).length > 0 || Object.keys(mchanges).length > 0 || turnOn || turnOff;
  const est = c.meta === undefined ? undefined : estimate(selectionOf(all, regions), c.meta, c.known ?? {}, c.cpus ?? 1);
  const now =
    c.meta === undefined ? undefined : estimate(selectionOf(c.options ?? {}, regions), c.meta, c.known ?? {}, c.cpus ?? 1);
  const short =
    est !== undefined &&
    now !== undefined &&
    c.memory !== undefined &&
    !memoryCheck(est, c.memory, c.runtime?.counts?.elements ?? 0, now.perEntry).ok;
  const timeBad = !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.milkflint['time'] ?? '04:00');
  const keyBad = checkValue('ban_authkey', draft.options.ban_authkey ?? null) !== null;
  const setOpts = (o: Options): void => {
    setDraft((d) => ({ ...d, options: o }));
    // a list changed by hand: no preset card stands for it any more
    if (picked !== undefined && picked !== 'off') setPicked(presetOf({ ...(c.options ?? {}), ...o }, true));
  };
  const choosePreset = (p: PresetId): void => {
    setPicked(p);
    if (p !== 'off' && p !== 'custom') setDraft((d) => ({ ...d, options: withPreset(d.options, p) }));
  };
  const save = (): void => {
    setState({ phase: 'applying' });
    (async () => {
      if (Object.keys(changes).length > 0 || Object.keys(mchanges).length > 0) await saveOptions(changes, mchanges);
      if (turnOn) await enableBanip(true);
      if (turnOff) await enableBanip(false);
    })().then(
      () => {
        setState({
          phase: 'done',
          nothingChanged: false,
          note: turnOn
            ? tr('banIP is on and is downloading the selected lists.')
            : turnOff
              ? tr('banIP is off.')
              : enabled && Object.keys(changes).length > 0
                ? tr('banIP is updating the rules and downloading any new lists.')
                : !enabled && Object.keys(changes).length > 0
                  ? tr('Settings saved. Turn on banIP to start blocking traffic.')
                  : undefined,
        });
        setPicked(undefined);
        onSaved();
      },
      (err: unknown) => {
        setState({ phase: 'failed', message: errorMessage(err) });
      },
    );
  };
  return (
    <div className="flex flex-col gap-4">
      <ApplyStatus state={state} />
      <Card>
        <CardHeading
          icon={GaugeIcon}
          title={tr('How much to block')}
          description={tr('Choose a preset, then adjust the lists below.')}
        />
        <CardContent className="flex flex-col gap-4">
          <PresetPicker value={ap ? 'off' : preset} onChange={choosePreset} c={c} />
          {!ap && (
            <Field
              id="banip-wireguard"
              label={tr('Allow WireGuard from blocked addresses')}
              hint={
                allowOnly
                  ? tr('This exception is inactive while banIP only allows listed addresses.')
                  : tr(
                      'Allow incoming UDP traffic to the router’s WireGuard ports even from addresses on a blocklist. Leave this off to apply country blocks to remote access.',
                    )
              }
              status={
                c.managed !== undefined && c.managed.wireguard.length > 0
                  ? tr('WireGuard UDP ports: {0}', c.managed.wireguard.join(', '))
                  : tr('No WireGuard listen ports are configured.')
              }
            >
              <Switch
                id="banip-wireguard"
                checked={draft.milkflint['wg_through'] === '1'}
                disabled={allowOnly}
                onCheckedChange={(on) => {
                  setDraft((d) => ({ ...d, milkflint: { ...d.milkflint, wg_through: on ? '1' : '0' } }));
                }}
              />
            </Field>
          )}
          {!ap && preset !== 'off' && <MemoryMeter c={c} opts={draft.options} />}
          {ap && (
            <p className="text-sm text-muted-foreground">
              {tr('banIP is off in access point mode. Configure protection on your main router.')}
            </p>
          )}
        </CardContent>
      </Card>
      <Catalogue
        c={c}
        s={s}
        opts={draft.options}
        setOpts={setOpts}
        onFeedSaved={() => {
          onSaved();
        }}
      />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Countries c={c} opts={draft.options} setOpts={setOpts} />
        <div className="flex flex-col gap-4">
          <Asns c={c} opts={draft.options} setOpts={setOpts} />
          <Updates
            m={draft.milkflint}
            setM={(m) => {
              setDraft((d) => ({ ...d, milkflint: m }));
            }}
          />
        </div>
      </div>
      <SaveBar
        visible={dirty}
        busy={state.phase === 'applying'}
        invalid={short || timeBad || keyBad}
        onSave={save}
        onRevert={() => {
          setDraft(initialDraft(c));
          setPicked(undefined);
          setState({ phase: 'idle' });
        }}
      />
    </div>
  );
}
