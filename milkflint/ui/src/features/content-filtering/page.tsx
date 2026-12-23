import { tr, trNodes } from '@/lib/i18n';
import {
  ActivityIcon,
  GlobeLockIcon,
  InfoIcon,
  ListFilterIcon,
  RefreshCwIcon,
  SearchIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  UserCheckIcon,
  UsersIcon,
} from 'lucide-react';
import { type ReactElement, useCallback, useId, useMemo, useRef, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { PageHeader } from '@/components/layout/page-header';
import { Answer, AnswerCell, ChoiceCards, Figure, GoLink } from '@/components/page-kit';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { SaveBar } from '@/components/save-bar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { type TabItem, TabPanel, Tabs } from '@/components/ui/tabs';
import { useLoad } from '@/hooks/use-load';
import { href } from '@/lib/router';
import { errorMessage } from '@/lib/utils';
import type { Person } from '../device-control/model';
import { SwitchRow } from '../firewall/parts';
import {
  type BlockedLogItem,
  type ContentFilteringData,
  checkHost,
  type CheckHostResult,
  enableDnsIntercept,
  fetchBlockedLog,
  loadContentFiltering,
  quickAllow,
  refreshLists,
  saveChangesAndSync,
} from './api';
import {
  applyPresetToGlobal,
  CURATED_BLOCKLISTS,
  describeFilterReason,
  type EnforceScope,
  formatAllowSchedule,
  type GlobalFilterConfig,
  globalConfigChanges,
  normalizeDomain,
  PRESET_DESCRIPTIONS,
  type ProfileFilterConfig,
  profileChanges,
  type ProtectionPreset,
  setBlocklist,
  summarizeContentFilter,
  validateAllowSchedule,
  validateDomain,
} from './model';
import { AllowScheduleEditor, CategoryAppPicker, DomainListEditor, PresetPicker, SafeSearchEnginesPicker } from './parts';
import { ProfileSheet } from './profile-sheet';

function filteringStatus(ready: ContentFilteringData['ready']): string {
  if (ready.state === 'unavailable') return tr('AdGuard Home status is unavailable.');
  if (!ready.installed) return tr('AdGuard Home is not installed.');
  if (!ready.enabled) return tr('AdGuard Home is off.');
  switch (ready.state) {
    case 'active':
      if (ready.sync?.ok === false) return tr('AdGuard Home could not apply all the rules. The router will try again.');
      if ((ready.sync?.disabled_lists ?? 0) > 0)
        return tr('Some selected lists are disabled in AdGuard Home. Enable them there, then refresh the lists here.');
      return tr('AdGuard Home is running.');
    case 'starting':
      return tr('AdGuard Home is starting.');
    case 'fallback':
      return tr('The router is answering DNS requests without filtering.');
    case 'blocking':
      return tr('DNS requests are blocked until AdGuard Home responds.');
    case null:
    default:
      return tr('AdGuard Home status is unavailable.');
  }
}

type CfTab = 'network' | 'profiles' | 'activity' | 'enforcement';

const TABS: readonly TabItem<CfTab>[] = [
  {
    id: 'network',
    get label(): string {
      return tr('Network-wide');
    },
  },
  {
    id: 'profiles',
    get label(): string {
      return tr('Profiles');
    },
  },
  {
    id: 'activity',
    get label(): string {
      return tr('Blocked activity');
    },
  },
  {
    id: 'enforcement',
    get label(): string {
      return tr('Enforcement & lists');
    },
  },
];

function globalEqual(a: GlobalFilterConfig, b: GlobalFilterConfig): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function cloneGlobal(g: GlobalFilterConfig): GlobalFilterConfig {
  return {
    ...g,
    safeSearchEngines: [...g.safeSearchEngines],
    categories: [...g.categories],
    services: [...g.services],
    blockDomains: [...g.blockDomains],
    allowDomains: [...g.allowDomains],
    lists: [...g.lists],
    schedule: { ...g.schedule, days: [...g.schedule.days] },
  };
}

export function ContentFilteringPage(): ReactElement {
  const tabPrefix = useId();
  const id = useId();
  const { data, error, loading, reload } = useLoad(loadContentFiltering);
  const [tab, setTab] = useState<CfTab>('network');
  const [draft, setDraft] = useState<GlobalFilterConfig | undefined>(undefined);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ kind: 'ok' | 'err'; text: string } | undefined>(undefined);

  const [editingPerson, setEditingPerson] = useState<Person | undefined>(undefined);
  const [sheetBusy, setSheetBusy] = useState(false);

  // Live domain check state
  const [testDomain, setTestDomain] = useState('');
  const [testPerson, setTestPerson] = useState<string>('global');
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<CheckHostResult | undefined>(undefined);

  const logRequest = useRef(0);
  const [logFailed, setLogFailed] = useState(false);
  const [logItems, setLogItems] = useState<BlockedLogItem[]>([]);
  const [logLoading, setLogLoading] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [logPerson, setLogPerson] = useState<string>('all');
  const [listRefreshing, setListRefreshing] = useState(false);

  const form = draft ?? data?.global;

  const updateForm = (updater: (cur: GlobalFilterConfig) => GlobalFilterConfig): void => {
    setSaveMsg(undefined);
    setDraft((prev) => {
      const base = prev ?? (data !== undefined ? cloneGlobal(data.global) : undefined);
      return base === undefined ? undefined : updater(base);
    });
  };

  const loadLog = useCallback(async (search: string, personId: string): Promise<void> => {
    const request = ++logRequest.current;
    setLogLoading(true);
    try {
      const items = await fetchBlockedLog({
        search,
        ...(personId !== 'all' ? { personId } : {}),
        limit: 60,
      });
      if (request === logRequest.current) {
        setLogItems(items);
        setLogFailed(false);
      }
    } catch {
      if (request === logRequest.current) setLogFailed(true);
    } finally {
      if (request === logRequest.current) setLogLoading(false);
    }
  }, []);

  const handleTabChange = (nextTab: CfTab): void => {
    setSaveMsg(undefined);
    setTab(nextTab);
    if (nextTab === 'activity' && data?.ready.enabled === true) {
      void loadLog(logSearch, logPerson);
    }
  };

  const dirty = useMemo(() => (data !== undefined && form !== undefined ? !globalEqual(data.global, form) : false), [data, form]);
  const scheduleErr = form === undefined ? undefined : validateAllowSchedule(form.schedule);

  const summary = useMemo(() => (data === undefined ? undefined : summarizeContentFilter(data.global, data.profiles)), [data]);

  const handleSaveGlobal = async (): Promise<void> => {
    if (data === undefined || form === undefined || scheduleErr !== undefined) return;
    setSaveBusy(true);
    setSaveMsg(undefined);
    try {
      const changes = globalConfigChanges(form, data.milkflint);
      await saveChangesAndSync(changes);
      setDraft(undefined);
      setSaveMsg({ kind: 'ok', text: tr('Network filtering settings saved.') });
      reload();
    } catch (e) {
      setSaveMsg({ kind: 'err', text: errorMessage(e) });
    } finally {
      setSaveBusy(false);
    }
  };

  const handleSaveProfile = async (next: ProfileFilterConfig): Promise<void> => {
    if (data === undefined) return;
    setSheetBusy(true);
    setSaveMsg(undefined);
    try {
      const changes = profileChanges(next, data.milkflint);
      await saveChangesAndSync(changes);
      setEditingPerson(undefined);
      setSaveMsg({ kind: 'ok', text: tr('Profile settings saved.') });
      reload();
    } catch (e) {
      setSaveMsg({ kind: 'err', text: errorMessage(e) });
    } finally {
      setSheetBusy(false);
    }
  };

  const handleTestHost = async (): Promise<void> => {
    const clean = normalizeDomain(testDomain);
    const problem = validateDomain(clean);
    if (problem !== undefined) {
      setTestResult({ ok: false, error: problem });
      return;
    }
    setTestBusy(true);
    try {
      const res = await checkHost(clean, testPerson === 'global' ? undefined : testPerson);
      setTestResult(res);
    } catch (e) {
      setTestResult({ ok: false, error: errorMessage(e) });
    } finally {
      setTestBusy(false);
    }
  };

  const handleEnableIntercept = async (): Promise<void> => {
    if (data === undefined || data.interceptMissingZones.length === 0) return;
    setSaveBusy(true);
    setSaveMsg(undefined);
    try {
      await enableDnsIntercept(data.interceptMissingZones);
      setSaveMsg({ kind: 'ok', text: tr('The router now handles DNS requests on port 53 for the selected networks.') });
      reload();
    } catch (e) {
      setSaveMsg({ kind: 'err', text: errorMessage(e) });
    } finally {
      setSaveBusy(false);
    }
  };

  const handleQuickAllow = async (domain: string, personId?: string): Promise<void> => {
    setSaveBusy(true);
    setSaveMsg(undefined);
    try {
      await quickAllow(domain, personId);
      setSaveMsg({
        kind: 'ok',
        text: personId === undefined ? tr('Allowed {0} everywhere.', domain) : tr('Allowed {0} for that profile.', domain),
      });
      reload();
      await loadLog(logSearch, logPerson);
    } catch (e) {
      setSaveMsg({ kind: 'err', text: errorMessage(e) });
    } finally {
      setSaveBusy(false);
    }
  };

  const handleRefreshLists = async (): Promise<void> => {
    setListRefreshing(true);
    setSaveMsg(undefined);
    try {
      const { updated } = await refreshLists();
      setSaveMsg({ kind: 'ok', text: tr('Checked blocklists ({0} updated).', String(updated)) });
      reload();
    } catch (e) {
      setSaveMsg({ kind: 'err', text: errorMessage(e) });
    } finally {
      setListRefreshing(false);
    }
  };

  return (
    <>
      <PageHeader
        title={tr('Content filtering')}
        description={tr('Block sites and apps across the network or set separate rules for each person.')}
        actions={<GoLink href={href('device-control')}>{tr('Device control')}</GoLink>}
      />

      <div className="flex flex-col gap-4">
        {saveMsg !== undefined && (
          <ApplyStatus
            state={
              saveMsg.kind === 'ok'
                ? { phase: 'done', nothingChanged: false, note: saveMsg.text }
                : { phase: 'failed', message: saveMsg.text }
            }
          />
        )}

        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={reload} />
        ) : loading && data === undefined ? (
          <FormSkeleton />
        ) : (
          data !== undefined &&
          form !== undefined && (
            <>
              <Answer columns={4} label={tr('Content filtering summary')}>
                <AnswerCell
                  title={tr('Network-wide rules')}
                  value={
                    <div className="flex items-center gap-2">
                      <Figure>
                        {!data.global.enabled
                          ? tr('Off')
                          : data.ready.state === 'unavailable'
                            ? tr('Unknown')
                            : data.ready.enabled && data.ready.state === 'active'
                              ? tr('Enabled')
                              : tr('Paused')}
                      </Figure>
                      {data.global.enabled && (
                        <Badge variant="secondary">
                          {data.global.preset === 'custom' ? tr('Custom') : PRESET_DESCRIPTIONS[data.global.preset].label}
                        </Badge>
                      )}
                    </div>
                  }
                >
                  {filteringStatus(data.ready)}
                </AnswerCell>
                <AnswerCell title={tr('Per-person profiles')} value={<Figure>{String(summary?.activeProfiles ?? 0)}</Figure>}>
                  {tr(
                    data.people.length === 1 ? 'Out of {0} Device control group' : 'Out of {0} Device control groups',
                    String(data.people.length),
                  )}
                </AnswerCell>
                <AnswerCell title={tr('Blocked apps')} value={<Figure>{String(summary?.networkServicesCount ?? 0)}</Figure>}>
                  {data.global.lists.length > 0 && data.global.enabled
                    ? tr(
                        data.global.lists.length === 1 ? '{0} blocklist selected' : '{0} blocklists selected',
                        String(data.global.lists.length),
                      )
                    : tr('Apps blocked by name or category')}
                </AnswerCell>
                <AnswerCell
                  title={tr('Blocked today')}
                  value={<Figure>{data.statsToday === null ? '—' : String(data.statsToday.blocked)}</Figure>}
                >
                  {data.statsToday === null
                    ? tr('Waiting for AdGuard Home stats')
                    : tr('{0} DNS lookups checked', String(data.statsToday.queries))}
                </AnswerCell>
              </Answer>

              {data.ready.state !== 'unavailable' && (!data.ready.installed || !data.ready.enabled) && (
                <Alert variant="warning">
                  <ShieldAlertIcon />
                  <AlertTitle>{tr('AdGuard Home is required for DNS content filtering')}</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center gap-3">
                    <span>{tr('You can save rules now. Turn on AdGuard Home to apply them to DNS requests.')}</span>
                    <GoLink href={href('adguardhome')}>{tr('Open AdGuard Home')}</GoLink>
                  </AlertDescription>
                </Alert>
              )}

              {data.ready.enabled && data.interceptMissingZones.length > 0 && (
                <Alert variant="warning">
                  <InfoIcon />
                  <AlertTitle>{tr('Some networks allow devices to use other DNS servers')}</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center gap-3">
                    <span>
                      {tr(
                        'Redirect DNS requests on port 53 to the router to include devices that use a different DNS server. This does not redirect encrypted DNS.',
                      )}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleEnableIntercept()}
                      disabled={saveBusy}
                    >
                      {tr('Enable DNS redirection')}
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              <Tabs
                label={tr('Content filtering sections')}
                prefix={tabPrefix}
                items={TABS}
                value={tab}
                onChange={handleTabChange}
              />

              <TabPanel prefix={tabPrefix} id="network" value={tab} className="grid gap-4 pt-1">
                <Card>
                  <CardContent className="grid gap-5 pt-6">
                    <CardHeading
                      icon={ShieldCheckIcon}
                      title={tr('Network-wide policy')}
                      description={tr('These rules apply to home and guest devices unless a stricter personal profile applies.')}
                    />

                    <SwitchRow
                      id={`${id}-global-on`}
                      checked={form.enabled}
                      onChange={(enabled) => {
                        updateForm((f) => ({
                          ...f,
                          enabled,
                          preset: enabled ? (f.preset === 'off' ? 'safe' : f.preset) : 'off',
                        }));
                      }}
                      title={tr('Enable network-wide content filtering')}
                      {...explain(
                        tr(
                          'Apply these rules to all devices that use the router for DNS. Turning this off leaves individual profiles and your own AdGuard Home lists in place.',
                        ),
                        ['milkflint.contentfilter.enabled'],
                      )}
                    />

                    <div className="grid gap-2">
                      <p className="text-sm font-medium">{tr('Protection presets')}</p>
                      <PresetPicker
                        value={form.enabled ? form.preset : 'off'}
                        onSelect={(p: Exclude<ProtectionPreset, 'custom'>) => {
                          updateForm((f) => applyPresetToGlobal(f, p));
                        }}
                      />
                    </div>

                    <div className="grid gap-3 rounded-lg border p-4">
                      <SwitchRow
                        id={`${id}-adult`}
                        checked={form.adult}
                        onChange={(adult) => {
                          updateForm((f) => ({ ...f, enabled: true, preset: 'custom', adult }));
                        }}
                        title={tr('Block adult websites')}
                        hint={tr('Filters explicit adult content across browsers and apps.')}
                      />
                      <SwitchRow
                        id={`${id}-malware`}
                        checked={form.malware}
                        onChange={(malware) => {
                          updateForm((f) => ({ ...f, enabled: true, preset: 'custom', malware }));
                        }}
                        title={tr('Block malware & phishing')}
                        hint={tr('Blocks known malicious hosts, scam links and credential-theft domains.')}
                      />
                      <SwitchRow
                        id={`${id}-ads`}
                        checked={form.lists.includes('ads')}
                        onChange={(ads) => {
                          updateForm((f) => setBlocklist(f, 'ads', ads));
                        }}
                        title={tr('Block ads & trackers')}
                        hint={tr('Use the ads and trackers list under Enforcement & lists.')}
                      />
                      <div className="grid gap-2">
                        <SwitchRow
                          id={`${id}-safesearch`}
                          checked={form.safeSearch}
                          onChange={(safeSearch) => {
                            updateForm((f) => ({ ...f, enabled: true, preset: 'custom', safeSearch }));
                          }}
                          title={tr('SafeSearch & YouTube Restricted Mode')}
                          hint={tr('Use SafeSearch on the selected services and Restricted Mode on YouTube.')}
                        />
                        <SafeSearchEnginesPicker
                          enabled={form.safeSearch}
                          engines={form.safeSearchEngines}
                          onChange={(safeSearchEngines) => {
                            updateForm((f) => ({ ...f, enabled: true, preset: 'custom', safeSearchEngines }));
                          }}
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="grid gap-4 pt-6">
                    <CardHeading
                      icon={ListFilterIcon}
                      title={tr('Blocked categories & apps')}
                      description={tr('Block a category, such as games or social media, or search for individual apps.')}
                    />
                    <CategoryAppPicker
                      categories={form.categories}
                      services={form.services}
                      catalogGroups={data.groups}
                      catalogServices={data.services}
                      onChange={(categories, services) => {
                        updateForm((f) => ({ ...f, enabled: true, preset: 'custom', categories, services }));
                      }}
                    />
                    <AllowScheduleEditor
                      schedule={form.schedule}
                      onChange={(schedule) => {
                        updateForm((f) => ({ ...f, enabled: true, schedule }));
                      }}
                    />
                  </CardContent>
                </Card>

                <div className="grid gap-4 lg:grid-cols-2">
                  <Card>
                    <CardContent className="grid gap-4 pt-6">
                      <CardHeading
                        icon={GlobeLockIcon}
                        title={tr('Custom domains')}
                        description={tr(
                          'Allow or block specific domains for everyone. These rules take priority over category lists.',
                        )}
                      />
                      <DomainListEditor
                        label={tr('Always block')}
                        hint={tr('Matches the domain and every subdomain (e.g. reddit.com).')}
                        placeholder={tr('e.g. tiktok.com')}
                        domains={form.blockDomains}
                        onChange={(blockDomains) => {
                          updateForm((f) => ({ ...f, enabled: true, blockDomains }));
                        }}
                      />
                      <DomainListEditor
                        label={tr('Always allow')}
                        hint={tr('Allow these domains even if a rule or blocklist blocks them.')}
                        placeholder={tr('e.g. khanacademy.org')}
                        domains={form.allowDomains}
                        onChange={(allowDomains) => {
                          updateForm((f) => ({ ...f, enabled: true, allowDomains }));
                        }}
                      />
                    </CardContent>
                  </Card>

                  <Card>
                    <CardContent className="grid gap-4 pt-6">
                      <CardHeading
                        icon={SearchIcon}
                        title={tr('Test a domain')}
                        description={tr('Check whether the current rules allow a domain for everyone or for a specific person.')}
                      />
                      <div className="grid gap-3">
                        <Field label={tr('Domain name')} id={`${id}-test-domain`}>
                          <div className="flex gap-2">
                            <Input
                              id={`${id}-test-domain`}
                              value={testDomain}
                              placeholder={tr('e.g. tiktok.com')}
                              onChange={(e) => {
                                setTestDomain(e.target.value);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleTestHost();
                                }
                              }}
                            />
                            <Button type="button" onClick={() => void handleTestHost()} disabled={testBusy}>
                              {testBusy ? tr('Checking…') : tr('Test')}
                            </Button>
                          </div>
                        </Field>
                        {data.people.length > 0 && (
                          <Field label={tr('Check policy for')} id={`${id}-test-who`}>
                            <Select value={testPerson} onValueChange={setTestPerson}>
                              <SelectTrigger id={`${id}-test-who`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="global">{tr('Network-wide policy')}</SelectItem>
                                {data.people.map((p) => (
                                  <SelectItem key={p.id} value={p.id}>
                                    {p.name ?? p.devices[0] ?? p.id}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </Field>
                        )}

                        {testResult !== undefined && (
                          <div className="rounded-lg border p-3 text-sm">
                            {!testResult.ok ? (
                              <p className="text-destructive">{testResult.error}</p>
                            ) : (
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <div className="font-mono font-medium">{testResult.domain}</div>
                                  <p className="text-xs text-muted-foreground">
                                    {testResult.service_name !== null && testResult.service_name !== undefined
                                      ? `App: ${testResult.service_name}`
                                      : testResult.rule !== null && testResult.rule !== undefined
                                        ? tr('Rule: {0}', testResult.rule)
                                        : tr('Checked against active rules & lists')}
                                  </p>
                                </div>
                                {(() => {
                                  const d = describeFilterReason(testResult.reason ?? '');
                                  return <Badge variant={d.tone}>{d.label}</Badge>;
                                })()}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </TabPanel>

              <TabPanel prefix={tabPrefix} id="profiles" value={tab} className="grid gap-4 pt-1">
                <Card>
                  <CardContent className="grid gap-4 pt-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <CardHeading
                        icon={UsersIcon}
                        title={tr('Per-person profiles')}
                        description={tr('People and their devices come from Device control.')}
                      />
                      <GoLink href={href('device-control')}>{tr('Manage people & bedtimes')}</GoLink>
                    </div>

                    {data.people.length === 0 ? (
                      <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
                        <p className="text-sm text-muted-foreground">
                          {tr('Create a group in Device control to set rules for a person or a group of devices.')}
                        </p>
                        <GoLink href={href('device-control')}>{tr('Add a person in Device control')}</GoLink>
                      </div>
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2">
                        {data.people.map((person) => {
                          const prof = data.profiles.get(person.id);
                          const ips = data.personIps[person.id] ?? [];
                          const customActive = prof?.enabled === true;
                          return (
                            <div key={person.id} className="flex flex-col justify-between gap-3 rounded-xl border p-4">
                              <div className="grid gap-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <UserCheckIcon className="size-4 text-primary" />
                                    <span className="font-medium">{person.name ?? person.devices[0] ?? person.id}</span>
                                  </div>
                                  <Badge variant={customActive ? 'success' : person.safeSearch ? 'info' : 'secondary'}>
                                    {customActive
                                      ? prof.preset === 'custom'
                                        ? tr('Custom profile')
                                        : prof.preset.toUpperCase()
                                      : person.safeSearch
                                        ? tr('SafeSearch only')
                                        : tr('Inherits global')}
                                  </Badge>
                                </div>

                                <p className="text-xs text-muted-foreground">
                                  {trNodes(
                                    person.devices.length === 1 ? '{0} device{1}' : '{0} devices{1}',
                                    String(person.devices.length),
                                    ips.length > 0 ? ` · ${ips.join(', ')}` : ' ' + tr('· Waiting for LAN/DHCP IP'),
                                  )}
                                </p>

                                {customActive ? (
                                  <div className="flex flex-wrap gap-1.5 pt-1">
                                    {prof.adult && <Badge variant="warning">{tr('Adult block')}</Badge>}
                                    {prof.malware && <Badge variant="info">{tr('Malware block')}</Badge>}
                                    {prof.safeSearch && <Badge variant="info">SafeSearch</Badge>}
                                    {prof.categories.map((c) => (
                                      <Badge key={c} variant="outline">
                                        {c}
                                      </Badge>
                                    ))}
                                    {prof.services.length > 0 && (
                                      <Badge variant="outline">{trNodes('+{0} apps', String(prof.services.length))}</Badge>
                                    )}
                                    {(prof.blockDomains.length > 0 || prof.allowDomains.length > 0) && (
                                      <Badge variant="secondary">
                                        {trNodes('{0} domain rules', String(prof.blockDomains.length + prof.allowDomains.length))}
                                      </Badge>
                                    )}
                                  </div>
                                ) : null}

                                {customActive && (
                                  <p className="text-xs text-muted-foreground">{formatAllowSchedule(prof.schedule)}</p>
                                )}
                              </div>

                              <div className="flex justify-end">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setEditingPerson(person);
                                  }}
                                >
                                  {tr('Configure filter')}
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabPanel>

              <TabPanel prefix={tabPrefix} id="activity" value={tab} className="grid gap-4 pt-1">
                <Card>
                  <CardContent className="grid gap-4 pt-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <CardHeading
                        icon={ActivityIcon}
                        title={tr('Blocked activity')}
                        description={tr(
                          'Review recently blocked sites and apps. Add an exception if a rule blocked something you need.',
                        )}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void loadLog(logSearch, logPerson)}
                        disabled={logLoading || !data.ready.enabled}
                      >
                        <RefreshCwIcon className={logLoading ? 'animate-spin' : undefined} />
                        {tr('Refresh log')}
                      </Button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Input
                        value={logSearch}
                        onChange={(e) => {
                          const v = e.target.value;
                          setLogSearch(v);
                          if (data.ready.enabled) void loadLog(v, logPerson);
                        }}
                        placeholder={tr('Filter by domain, device or IP…')}
                        className="max-w-xs"
                      />
                      {data.people.length > 0 && (
                        <Select
                          value={logPerson}
                          onValueChange={(v) => {
                            setLogPerson(v);
                            if (data.ready.enabled) void loadLog(logSearch, v);
                          }}
                        >
                          <SelectTrigger className="w-52">
                            <SelectValue placeholder={tr('All devices')} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">{tr('All devices')}</SelectItem>
                            {data.people.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name ?? p.devices[0] ?? p.id}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>

                    {logFailed && (
                      <p role="alert" className="text-sm text-destructive">
                        {logItems.length > 0
                          ? tr('Could not refresh the log. The entries below are from the last successful request.')
                          : tr('Could not load the log. Check that AdGuard Home is running and try again.')}
                      </p>
                    )}
                    {logItems.length === 0 ? (
                      logFailed ? null : (
                        <p className="text-sm text-muted-foreground">
                          {logLoading
                            ? tr('Loading recent blocked lookups…')
                            : data.ready.enabled
                              ? tr('No blocked requests match that filter.')
                              : tr('Turn on AdGuard Home to see blocked DNS activity.')}
                        </p>
                      )
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{tr('Domain')}</TableHead>
                            <TableHead>{tr('Device / person')}</TableHead>
                            <TableHead>{tr('Reason')}</TableHead>
                            <TableHead className="text-right">{tr('Action')}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {logItems.map((item, idx) => {
                            const desc = describeFilterReason(item.reason);
                            return (
                              <TableRow key={`${item.time}-${item.domain}-${item.client_ip}-${String(idx)}`}>
                                <TableCell className="font-mono text-xs">{item.domain}</TableCell>
                                <TableCell className="text-xs">
                                  <div>{item.client_name}</div>
                                  <div className="text-muted-foreground">{item.client_ip}</div>
                                </TableCell>
                                <TableCell>
                                  <Badge variant={desc.tone}>{desc.label}</Badge>
                                </TableCell>
                                <TableCell className="text-right">
                                  <div className="flex justify-end gap-1.5">
                                    {item.person_id !== null && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={saveBusy}
                                        onClick={() => void handleQuickAllow(item.domain, item.person_id ?? undefined)}
                                      >
                                        {tr('Allow for person')}
                                      </Button>
                                    )}
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      disabled={saveBusy}
                                      onClick={() => void handleQuickAllow(item.domain)}
                                    >
                                      {tr('Allow everywhere')}
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>
              </TabPanel>

              <TabPanel prefix={tabPrefix} id="enforcement" value={tab} className="grid gap-4 pt-1">
                <Card>
                  <CardContent className="grid gap-4 pt-6">
                    <CardHeading
                      icon={ShieldCheckIcon}
                      title={tr('Encrypted DNS and Private Relay')}
                      description={tr(
                        'These settings limit how devices can bypass DNS filtering. Apps that require encrypted DNS may stop working.',
                      )}
                    />

                    <div className="grid gap-3 rounded-lg border p-4">
                      <SwitchRow
                        id={`${id}-block-dot`}
                        checked={form.blockDot}
                        onChange={(blockDot) => {
                          updateForm((f) => ({ ...f, enabled: true, preset: 'custom', blockDot }));
                        }}
                        title={tr('Block encrypted DNS on port 853')}
                        {...explain(
                          tr(
                            'Block TCP and UDP connections on port 853 for DNS over TLS and DNS over QUIC. Some devices switch to the router’s DNS server. Others may lose DNS access.',
                          ),
                          ['milkflint.contentfilter.block_dot'],
                        )}
                      />

                      <SwitchRow
                        id={`${id}-block-relay`}
                        checked={form.blockPrivateRelay}
                        onChange={(blockPrivateRelay) => {
                          updateForm((f) => ({ ...f, enabled: true, preset: 'custom', blockPrivateRelay }));
                        }}
                        title={tr('Limit automatic DNS over HTTPS in Firefox and iCloud Private Relay')}
                        {...explain(
                          tr(
                            'Block the domains Firefox and Apple use to check network policy. This applies to everyone using the router for DNS. It cannot stop a manually configured DNS server.',
                          ),
                          ['milkflint.contentfilter.block_private_relay'],
                        )}
                      />

                      <SwitchRow
                        id={`${id}-block-doh`}
                        checked={form.blockDoh}
                        onChange={(blockDoh) => {
                          updateForm((f) => ({ ...f, enabled: true, preset: 'custom', blockDoh }));
                        }}
                        title={tr('Block known DNS over HTTPS servers')}
                        {...explain(
                          tr(
                            'Block TCP and UDP traffic on port 443 to known DNS servers. Other services at the same addresses may also stop working.',
                          ),
                          ['milkflint.contentfilter.block_doh'],
                        )}
                      />
                    </div>

                    <ChoiceCards
                      label={tr('Which devices should the port rules cover?')}
                      value={form.enforceScope}
                      onChange={(enforceScope: EnforceScope) => {
                        updateForm((f) => ({ ...f, enforceScope }));
                      }}
                      columns={2}
                      options={[
                        {
                          value: 'all',
                          label: tr('Home and guest devices'),
                          hint: tr('Apply the port rules to all local networks.'),
                        },
                        {
                          value: 'profiles',
                          label: tr('Devices with a filtering profile'),
                          hint: tr('Apply the port rules only to devices in an active profile.'),
                        },
                      ]}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="grid gap-4 pt-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <CardHeading
                        icon={ListFilterIcon}
                        title={tr('Blocklists by category')}
                        description={tr('AdGuard Home uses these lists alongside the ones you added yourself.')}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleRefreshLists()}
                        disabled={listRefreshing || !data.ready.enabled}
                      >
                        <RefreshCwIcon className={listRefreshing ? 'animate-spin' : undefined} />
                        {tr('Refresh lists now')}
                      </Button>
                    </div>

                    <div className="grid gap-2">
                      {CURATED_BLOCKLISTS.map((spec) => {
                        const checked = form.lists.includes(spec.id);
                        return (
                          <div key={spec.id} className="rounded-lg border px-3 py-2">
                            <SwitchRow
                              id={`${id}-list-${spec.id}`}
                              checked={checked}
                              onChange={(on) => {
                                updateForm((f) => setBlocklist(f, spec.id, on));
                              }}
                              title={spec.label}
                              hint={spec.hint}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              </TabPanel>

              <SaveBar
                visible={dirty}
                busy={saveBusy}
                invalid={scheduleErr !== undefined}
                onSave={() => void handleSaveGlobal()}
                onRevert={() => {
                  setDraft(undefined);
                }}
              />

              {editingPerson !== undefined && (
                <ProfileSheet
                  person={editingPerson}
                  initial={data.profiles.get(editingPerson.id)}
                  catalogGroups={data.groups}
                  catalogServices={data.services}
                  busy={sheetBusy}
                  onSave={(next) => void handleSaveProfile(next)}
                  onClose={() => {
                    setEditingPerson(undefined);
                  }}
                />
              )}
            </>
          )
        )}
      </div>
    </>
  );
}
