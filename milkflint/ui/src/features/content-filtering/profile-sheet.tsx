import { tr } from '@/lib/i18n';
import { type ReactElement, useId, useState } from 'react';
import { explain } from '@/components/explain';
import { EditorSheet } from '@/components/editor-sheet';
import { Button } from '@/components/ui/button';
import type { Person } from '../device-control/model';
import { SwitchRow } from '../firewall/parts';
import type { CatalogGroup, CatalogService } from './api';
import {
  applyPresetToProfile,
  defaultProfileConfig,
  type ProfileFilterConfig,
  type ProtectionPreset,
  validateAllowSchedule,
} from './model';
import { AllowScheduleEditor, CategoryAppPicker, DomainListEditor, PresetPicker, SafeSearchEnginesPicker } from './parts';

export function ProfileSheet({
  person,
  initial,
  catalogGroups,
  catalogServices,
  busy,
  onSave,
  onClose,
}: {
  person: Person;
  initial: ProfileFilterConfig | undefined;
  catalogGroups: readonly CatalogGroup[];
  catalogServices: readonly CatalogService[];
  busy: boolean;
  onSave: (next: ProfileFilterConfig) => void;
  onClose: () => void;
}): ReactElement {
  const id = useId();
  const [form, setForm] = useState<ProfileFilterConfig>(() =>
    initial !== undefined
      ? {
          ...initial,
          categories: [...initial.categories],
          services: [...initial.services],
          blockDomains: [...initial.blockDomains],
          allowDomains: [...initial.allowDomains],
          safeSearchEngines: [...initial.safeSearchEngines],
          schedule: { ...initial.schedule, days: [...initial.schedule.days] },
        }
      : defaultProfileConfig(person.id),
  );

  const scheduleProblem = validateAllowSchedule(form.schedule);
  const displayName = person.name ?? person.devices[0] ?? person.id;

  return (
    <EditorSheet
      title={tr('{0} — Content filtering', displayName)}
      description={tr(
        person.devices.length === 1
          ? 'Applied to {0} device linked in Device control.'
          : 'Applied to {0} devices linked in Device control.',
        String(person.devices.length),
      )}
      status={scheduleProblem !== undefined ? <span className="text-xs text-destructive">{scheduleProblem}</span> : undefined}
      onClose={onClose}
      actions={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {tr('Cancel')}
          </Button>
          <Button
            type="button"
            disabled={busy || scheduleProblem !== undefined}
            onClick={() => {
              onSave(form);
            }}
          >
            {tr('Save profile')}
          </Button>
        </>
      }
    >
      <div className="grid gap-5 px-6 py-5">
        <SwitchRow
          id={`${id}-enabled`}
          checked={form.enabled}
          onChange={(enabled) => {
            setForm((f) => ({ ...f, enabled, preset: enabled ? (f.preset === 'off' ? 'custom' : f.preset) : 'off' }));
          }}
          title={tr('Custom filtering for this person')}
          {...explain(
            tr(
              'Overrides global category, SafeSearch and app settings specifically for their devices. When off, their devices follow the network-wide policy (or Device control SafeSearch only).',
            ),
            [`milkflint.cf_${person.id}.enabled`],
          )}
        />

        <div className="grid gap-2">
          <p className="text-sm font-medium">{tr('Protection preset')}</p>
          <PresetPicker
            value={form.enabled ? form.preset : 'off'}
            onSelect={(p: Exclude<ProtectionPreset, 'custom'>) => {
              setForm((f) => applyPresetToProfile(f, p));
            }}
          />
        </div>

        <div className="grid gap-3 rounded-lg border p-3">
          <SwitchRow
            id={`${id}-adult`}
            checked={form.adult}
            onChange={(adult) => {
              setForm((f) => ({ ...f, enabled: true, preset: 'custom', adult }));
            }}
            title={tr('Block adult content')}
            hint={tr('Uses AdGuard Home parental filtering for adult sites.')}
          />
          <SwitchRow
            id={`${id}-malware`}
            checked={form.malware}
            onChange={(malware) => {
              setForm((f) => ({ ...f, enabled: true, preset: 'custom', malware }));
            }}
            title={tr('Block malware & phishing')}
            hint={tr('Protects their devices against malicious domains and scams.')}
          />
          <SwitchRow
            id={`${id}-ads`}
            checked={form.ads}
            onChange={(ads) => {
              setForm((f) => ({ ...f, enabled: true, preset: 'custom', ads }));
            }}
            title={tr('Block ads & trackers')}
            hint={tr('Enables configured network blocklists for this person.')}
          />
          <div className="grid gap-2">
            <SwitchRow
              id={`${id}-ss`}
              checked={form.safeSearch}
              onChange={(safeSearch) => {
                setForm((f) => ({ ...f, enabled: true, preset: 'custom', safeSearch }));
              }}
              title={tr('SafeSearch & YouTube Restricted Mode')}
              hint={tr('Enforces safe results on search engines and YouTube.')}
            />
            <SafeSearchEnginesPicker
              enabled={form.safeSearch}
              engines={form.safeSearchEngines}
              onChange={(safeSearchEngines) => {
                setForm((f) => ({ ...f, enabled: true, preset: 'custom', safeSearchEngines }));
              }}
            />
          </div>
        </div>

        <div className="grid gap-2">
          <p className="text-sm font-medium">{tr('Categories & apps to block')}</p>
          <CategoryAppPicker
            categories={form.categories}
            services={form.services}
            catalogGroups={catalogGroups}
            catalogServices={catalogServices}
            onChange={(categories, services) => {
              setForm((f) => ({ ...f, enabled: true, preset: 'custom', categories, services }));
            }}
          />
        </div>

        <AllowScheduleEditor
          schedule={form.schedule}
          onChange={(schedule) => {
            setForm((f) => ({ ...f, enabled: true, schedule }));
          }}
        />

        <div className="grid gap-4 rounded-lg border p-3">
          <DomainListEditor
            label={tr('Always block for this person')}
            hint={tr('Blocks these domains and their subdomains only for their devices.')}
            placeholder={tr('e.g. discord.com')}
            domains={form.blockDomains}
            onChange={(blockDomains) => {
              setForm((f) => ({ ...f, enabled: true, blockDomains }));
            }}
          />
          <DomainListEditor
            label={tr('Always allow for this person')}
            hint={tr('Allows these domains even if matched by a category or blocklist.')}
            placeholder={tr('e.g. scratch.mit.edu')}
            domains={form.allowDomains}
            onChange={(allowDomains) => {
              setForm((f) => ({ ...f, enabled: true, allowDomains }));
            }}
          />
        </div>
      </div>
    </EditorSheet>
  );
}
