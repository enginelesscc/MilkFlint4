import { tr, trNodes } from '@/lib/i18n';
import { ChevronDownIcon, ChevronRightIcon, PlusIcon, SearchIcon, XIcon } from 'lucide-react';
import { type ReactElement, useId, useMemo, useState } from 'react';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { DAYS } from '../device-control/model';
import { SwitchRow } from '../firewall/parts';
import type { CatalogGroup, CatalogService } from './api';
import {
  type AllowSchedule,
  FILTER_CATEGORIES,
  formatAllowSchedule,
  normalizeDomain,
  PRESET_DESCRIPTIONS,
  type ProtectionPreset,
  SAFESEARCH_ENGINES,
  validateAllowSchedule,
  validateDomain,
} from './model';

const PRESETS: readonly Exclude<ProtectionPreset, 'custom'>[] = ['off', 'safe', 'family', 'strict'];

export function PresetPicker({
  value,
  onSelect,
}: {
  value: ProtectionPreset;
  onSelect: (preset: Exclude<ProtectionPreset, 'custom'>) => void;
}): ReactElement {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {PRESETS.map((id) => {
        const meta = PRESET_DESCRIPTIONS[id];
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => {
              onSelect(id);
            }}
            aria-pressed={active}
            className={cn(
              'flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors',
              active
                ? 'border-primary bg-primary-subtle/50 text-foreground'
                : 'border-border bg-card text-foreground hover:bg-muted/50',
            )}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="text-sm font-medium">{meta.label}</span>
              {active && <Badge variant="default">{tr('Active')}</Badge>}
            </div>
            <p className="text-xs text-muted-foreground">{meta.hint}</p>
          </button>
        );
      })}
    </div>
  );
}

export function DomainListEditor({
  label,
  hint,
  placeholder,
  domains,
  onChange,
}: {
  label: string;
  hint: string;
  placeholder: string;
  domains: readonly string[];
  onChange: (next: string[]) => void;
}): ReactElement {
  const id = useId();
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState<string | undefined>(undefined);

  const add = (): void => {
    const clean = normalizeDomain(draft);
    const problem = validateDomain(clean);
    if (problem !== undefined) {
      setErr(problem);
      return;
    }
    setErr(undefined);
    if (!domains.includes(clean)) onChange([...domains, clean]);
    setDraft('');
  };

  return (
    <div className="grid gap-2">
      <div>
        <Label htmlFor={id} className="text-sm font-medium">
          {label}
        </Label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="flex gap-2">
        <Input
          id={id}
          value={draft}
          placeholder={placeholder}
          onChange={(e) => {
            setDraft(e.target.value);
            if (err !== undefined) setErr(undefined);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button type="button" variant="outline" size="sm" className="h-9 shrink-0" onClick={add}>
          <PlusIcon /> {tr('Add')}
        </Button>
      </div>
      {err !== undefined && <p className="text-xs text-destructive">{err}</p>}
      {domains.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {domains.map((d) => (
            <span
              key={d}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs"
            >
              <span className="font-mono">{d}</span>
              <button
                type="button"
                aria-label={tr('Remove {0}', d)}
                className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                onClick={() => {
                  onChange(domains.filter((x) => x !== d));
                }}
              >
                <XIcon className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function SafeSearchEnginesPicker({
  enabled,
  engines,
  onChange,
}: {
  enabled: boolean;
  engines: readonly string[];
  onChange: (next: string[]) => void;
}): ReactElement {
  if (!enabled) return <></>;
  return (
    <div className="flex flex-wrap items-center gap-1.5 pl-1">
      <span className="mr-1 text-xs text-muted-foreground">{tr('Engines:')}</span>
      {SAFESEARCH_ENGINES.map((e) => {
        const selected = engines.length === 0 || engines.includes(e.id);
        return (
          <button
            key={e.id}
            type="button"
            aria-pressed={selected}
            onClick={() => {
              const current = engines.length === 0 ? SAFESEARCH_ENGINES.map((x) => x.id) : [...engines];
              const next = current.includes(e.id) ? current.filter((x) => x !== e.id) : [...current, e.id];
              onChange(next.length === SAFESEARCH_ENGINES.length || next.length === 0 ? [] : next);
            }}
            className={cn(
              'rounded-full border px-2.5 py-0.5 text-xs transition-colors',
              selected
                ? 'border-primary bg-primary-subtle text-foreground'
                : 'border-border text-muted-foreground hover:bg-muted',
            )}
          >
            {e.label}
          </button>
        );
      })}
    </div>
  );
}

export function CategoryAppPicker({
  categories,
  services,
  catalogGroups,
  catalogServices,
  onChange,
}: {
  categories: readonly string[];
  services: readonly string[];
  catalogGroups: readonly CatalogGroup[];
  catalogServices: readonly CatalogService[];
  onChange: (categories: string[], services: string[]) => void;
}): ReactElement {
  const [showApps, setShowApps] = useState(services.length > 0);
  const [search, setSearch] = useState('');

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalogServices.filter(
      (s) =>
        q === '' || s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q) || s.group_id.toLowerCase().includes(q),
    );
  }, [catalogServices, search]);

  const groupLabel = (gid: string): string => catalogGroups.find((g) => g.id === gid)?.name ?? gid;

  return (
    <div className="grid gap-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {FILTER_CATEGORIES.map((cat) => {
          const checked = categories.includes(cat.id);
          return (
            <button
              key={cat.id}
              type="button"
              aria-pressed={checked}
              onClick={() => {
                const next = checked ? categories.filter((c) => c !== cat.id) : [...categories, cat.id];
                onChange(next, [...services]);
              }}
              className={cn(
                'flex items-start justify-between gap-2 rounded-lg border p-2.5 text-left transition-colors',
                checked ? 'border-primary bg-primary-subtle/40' : 'border-border hover:bg-muted/40',
              )}
            >
              <div className="min-w-0">
                <div className="text-sm font-medium">{cat.label}</div>
                <p className="text-xs text-muted-foreground">{cat.hint}</p>
              </div>
              <Badge variant={checked ? 'warning' : 'outline'}>{checked ? tr('Blocked') : tr('Off')}</Badge>
            </button>
          );
        })}
      </div>

      <div className="rounded-lg border border-border">
        <button
          type="button"
          onClick={() => {
            setShowApps((v) => !v);
          }}
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium hover:bg-muted/40"
        >
          <span className="flex items-center gap-1.5">
            {showApps ? <ChevronDownIcon className="size-4" /> : <ChevronRightIcon className="size-4" />}
            {tr('Individual apps (')}
            {catalogServices.length} {tr('available)')}
          </span>
          {services.length > 0 && <Badge variant="info">{trNodes('{0} selected', services.length)}</Badge>}
        </button>
        {showApps && (
          <div className="grid gap-2.5 border-t px-3 py-3">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                }}
                placeholder={tr('Search apps (TikTok, Roblox, YouTube, Discord…)')}
                className="pl-8"
              />
            </div>
            <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto pr-1">
              {filteredServices.length === 0 ? (
                <p className="text-xs text-muted-foreground">{tr('No matching apps found.')}</p>
              ) : (
                filteredServices.map((svc) => {
                  const selected = services.includes(svc.id);
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      aria-pressed={selected}
                      title={groupLabel(svc.group_id)}
                      onClick={() => {
                        const next = selected ? services.filter((s) => s !== svc.id) : [...services, svc.id];
                        onChange([...categories], next);
                      }}
                      className={cn(
                        'rounded-full border px-2.5 py-0.5 text-xs transition-colors',
                        selected
                          ? 'border-primary bg-primary-subtle font-medium text-foreground'
                          : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
                      )}
                    >
                      {svc.name}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function AllowScheduleEditor({
  schedule,
  onChange,
}: {
  schedule: AllowSchedule;
  onChange: (next: AllowSchedule) => void;
}): ReactElement {
  const id = useId();
  const error = validateAllowSchedule(schedule);

  return (
    <div className="grid gap-3 rounded-lg border p-3">
      <SwitchRow
        id={`${id}-sched`}
        checked={schedule.enabled}
        onChange={(enabled) => {
          onChange({ ...schedule, enabled });
        }}
        title={tr('Timed app break (allow window)')}
        {...explain(
          tr(
            '{0}. Turn this on to allow blocked categories and apps during a chosen daily window, while keeping them blocked at all other times.',
            formatAllowSchedule(schedule),
          ),
          ['milkflint.contentfilter.schedule_enabled'],
        )}
      />
      {schedule.enabled && (
        <div className="grid gap-3 border-t pt-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={tr('Allow starts')} id={`${id}-start`}>
              <Input
                id={`${id}-start`}
                value={schedule.start}
                placeholder="16:00"
                onChange={(e) => {
                  onChange({ ...schedule, start: e.target.value });
                }}
              />
            </Field>
            <Field label={tr('Allow ends')} id={`${id}-stop`}>
              <Input
                id={`${id}-stop`}
                value={schedule.stop}
                placeholder="19:00"
                onChange={(e) => {
                  onChange({ ...schedule, stop: e.target.value });
                }}
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr('Allowed days')}>
            {DAYS.map((day) => {
              const active = schedule.days.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    const next = active
                      ? schedule.days.filter((d) => d !== day)
                      : DAYS.filter((d) => schedule.days.includes(d) || d === day);
                    onChange({ ...schedule, days: next });
                  }}
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-xs transition-colors',
                    active
                      ? 'border-primary bg-primary-subtle font-medium text-foreground'
                      : 'border-border text-muted-foreground hover:bg-muted',
                  )}
                >
                  {day}
                </button>
              );
            })}
          </div>
          {error !== undefined && <p className="text-xs text-destructive">{error}</p>}
        </div>
      )}
    </div>
  );
}
