import {
  ActivityIcon,
  CheckCircle2Icon,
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
import { type ReactElement, useCallback, useId, useMemo, useState } from 'react';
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
  type ProfileFilterConfig,
  profileChanges,
  type ProtectionPreset,
  summarizeContentFilter,
  validateAllowSchedule,
  validateDomain,
} from './model';
import { AllowScheduleEditor, CategoryAppPicker, DomainListEditor, PresetPicker, SafeSearchEnginesPicker } from './parts';
import { ProfileSheet } from './profile-sheet';

type CfTab = 'network' | 'profiles' | 'activity' | 'enforcement';

const TABS: readonly TabItem<CfTab>[] = [
  { id: 'network', label: 'Network-wide' },
  { id: 'profiles', label: 'Profiles' },
  { id: 'activity', label: 'Blocked activity' },
  { id: 'enforcement', label: 'Enforcement & lists' },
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

  // Blocked activity log state
  const [logItems, setLogItems] = useState<BlockedLogItem[]>([]);
  const [logLoading, setLogLoading] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [logPerson, setLogPerson] = useState<string>('all');
  const [listRefreshing, setListRefreshing] = useState(false);

  const form = draft ?? data?.global;

  const updateForm = (updater: (cur: GlobalFilterConfig) => GlobalFilterConfig): void => {
    setDraft((prev) => {
      const base = prev ?? (data !== undefined ? cloneGlobal(data.global) : undefined);
      return base === undefined ? undefined : updater(base);
    });
  };

  const loadLog = useCallback(async (search: string, personId: string): Promise<void> => {
    setLogLoading(true);
    try {
      const items = await fetchBlockedLog({
        search,
        ...(personId !== 'all' ? { personId } : {}),
        limit: 60,
      });
      setLogItems(items);
    } finally {
      setLogLoading(false);
    }
  }, []);

  const handleTabChange = (nextTab: CfTab): void => {
    setTab(nextTab);
    if (nextTab === 'activity' && data?.ready.enabled === true) {
      void loadLog(logSearch, logPerson);
    }
  };

  const dirty = useMemo(() => (data !== undefined && form !== undefined ? !globalEqual(data.global, form) : false), [data, form]);
  const scheduleErr = form === undefined ? undefined : validateAllowSchedule(form.schedule);

  const summary = useMemo(
    () => (data === undefined ? undefined : summarizeContentFilter(form ?? data.global, data.profiles)),
    [data, form],
  );

  const handleSaveGlobal = async (): Promise<void> => {
    if (data === undefined || form === undefined || scheduleErr !== undefined) return;
    setSaveBusy(true);
    setSaveMsg(undefined);
    try {
      const changes = globalConfigChanges(form, data.milkflint);
      await saveChangesAndSync(changes);
      setDraft(undefined);
      setSaveMsg({ kind: 'ok', text: 'Content filtering policy applied.' });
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
      setSaveMsg({ kind: 'ok', text: 'Profile content filtering updated.' });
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
    try {
      await enableDnsIntercept(data.interceptMissingZones);
      setSaveMsg({ kind: 'ok', text: 'Transparent DNS intercept enabled on LAN and guest networks.' });
      reload();
    } catch (e) {
      setSaveMsg({ kind: 'err', text: errorMessage(e) });
    } finally {
      setSaveBusy(false);
    }
  };

  const handleQuickAllow = async (domain: string, personId?: string): Promise<void> => {
    setSaveBusy(true);
    try {
      await quickAllow(domain, personId);
      setSaveMsg({
        kind: 'ok',
        text: personId === undefined ? `Allowed ${domain} everywhere.` : `Allowed ${domain} for that profile.`,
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
      setSaveMsg({ kind: 'ok', text: `Checked blocklists (${String(updated)} updated).` });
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
        title="Content filtering"
        description="Block adult sites, malware, gambling, apps and custom domains across your network or per person—while keeping 10G and Wi-Fi hardware acceleration active."
        actions={<GoLink href={href('device-control')}>Device control</GoLink>}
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
              <Answer columns={4} label="Content filtering summary">
                <AnswerCell
                  title="Filtering"
                  value={
                    <div className="flex items-center gap-2">
                      <Figure>{form.enabled ? 'Active' : 'Off'}</Figure>
                      <Badge variant={form.enabled ? 'success' : 'secondary'}>
                        {form.enabled ? (form.preset === 'custom' ? 'Custom' : form.preset.toUpperCase()) : 'Off'}
                      </Badge>
                    </div>
                  }
                >
                  {data.ready.enabled ? 'Hardware flow & WED offload stay on' : 'Needs AdGuard Home enabled'}
                </AnswerCell>
                <AnswerCell title="Per-person profiles" value={<Figure>{String(summary?.activeProfiles ?? 0)}</Figure>}>
                  {`Out of ${String(data.people.length)} Device control group${data.people.length === 1 ? '' : 's'}`}
                </AnswerCell>
                <AnswerCell title="Network app blocks" value={<Figure>{String(summary?.networkServicesCount ?? 0)}</Figure>}>
                  {form.lists.length > 0 && form.enabled
                    ? `${String(form.lists.length)} curated blocklist${form.lists.length === 1 ? '' : 's'} active`
                    : 'Category & per-app DNS blocks'}
                </AnswerCell>
                <AnswerCell
                  title="Blocked today"
                  value={<Figure>{data.statsToday === null ? '—' : String(data.statsToday.blocked)}</Figure>}
                >
                  {data.statsToday === null
                    ? 'Waiting for AdGuard Home stats'
                    : `${String(data.statsToday.queries)} DNS lookups checked`}
                </AnswerCell>
              </Answer>

              {(!data.ready.installed || !data.ready.enabled) && (
                <Alert variant="warning">
                  <ShieldAlertIcon />
                  <AlertTitle>AdGuard Home is required for DNS content filtering</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center gap-3">
                    <span>
                      MilkFlint filters adult sites, SafeSearch, categories, apps and domain rules through the built-in AdGuard
                      Home engine while keeping hardware acceleration active.
                    </span>
                    <GoLink href={href('adguardhome')}>Open AdGuard Home</GoLink>
                  </AlertDescription>
                </Alert>
              )}

              {data.ready.enabled && data.interceptMissingZones.length > 0 && (
                <Alert variant="warning">
                  <InfoIcon />
                  <AlertTitle>Transparent DNS intercept is off on some zones</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center gap-3">
                    <span>
                      Devices configured with their own manual DNS server can skip filtering unless port 53 traffic is redirected
                      through the router.
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleEnableIntercept()}
                      disabled={saveBusy}
                    >
                      Turn on DNS intercept
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              <Tabs label="Content filtering sections" prefix={tabPrefix} items={TABS} value={tab} onChange={handleTabChange} />

              <TabPanel prefix={tabPrefix} id="network" value={tab} className="grid gap-4 pt-1">
                <Card>
                  <CardContent className="grid gap-5 pt-6">
                    <CardHeading
                      icon={ShieldCheckIcon}
                      title="Network-wide policy"
                      description="Protects every home and guest device that does not have a stricter per-person profile."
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
                      title="Enable network-wide content filtering"
                      {...explain(
                        'Applies your chosen preset, category blocks, curated lists and custom domain rules across the network. Unlike Netify DPI on stock firmware, MilkFlint’s DNS and firewall approach keeps MT7988A and WED 10G hardware offload running at full wire speed.',
                        ['milkflint.contentfilter.enabled'],
                      )}
                    />

                    <div className="grid gap-2">
                      <p className="text-sm font-medium">Protection presets</p>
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
                        title="Block adult websites"
                        hint="Filters explicit adult content across browsers and apps."
                      />
                      <SwitchRow
                        id={`${id}-malware`}
                        checked={form.malware}
                        onChange={(malware) => {
                          updateForm((f) => ({ ...f, enabled: true, preset: 'custom', malware }));
                        }}
                        title="Block malware & phishing"
                        hint="Blocks known malicious hosts, scam links and credential-theft domains."
                      />
                      <SwitchRow
                        id={`${id}-ads`}
                        checked={form.ads}
                        onChange={(ads) => {
                          updateForm((f) => ({ ...f, enabled: true, preset: 'custom', ads }));
                        }}
                        title="Block ads & trackers"
                        hint="Applies enabled blocklists across the network."
                      />
                      <div className="grid gap-2">
                        <SwitchRow
                          id={`${id}-safesearch`}
                          checked={form.safeSearch}
                          onChange={(safeSearch) => {
                            updateForm((f) => ({ ...f, enabled: true, preset: 'custom', safeSearch }));
                          }}
                          title="SafeSearch & YouTube Restricted Mode"
                          hint="Forces strict search filtering on Google, YouTube, Bing, DuckDuckGo, Pixabay and Yandex."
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
                      title="Blocked categories & apps"
                      description="Toggle broad categories like Social media or Games, or open the searchable list to block individual apps."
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
                        title="Custom domains"
                        description="Always block or allow specific domains network-wide (always overrides category lists)."
                      />
                      <DomainListEditor
                        label="Always block"
                        hint="Matches the domain and every subdomain (e.g. reddit.com)."
                        placeholder="e.g. tiktok.com"
                        domains={form.blockDomains}
                        onChange={(blockDomains) => {
                          updateForm((f) => ({ ...f, enabled: true, blockDomains }));
                        }}
                      />
                      <DomainListEditor
                        label="Always allow"
                        hint="Unblocks domains matched by a category, app or curated blocklist."
                        placeholder="e.g. khanacademy.org"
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
                        title="Test a domain"
                        description="Check right now whether a domain is allowed or blocked for the network or a person."
                      />
                      <div className="grid gap-3">
                        <Field label="Domain name" id={`${id}-test-domain`}>
                          <div className="flex gap-2">
                            <Input
                              id={`${id}-test-domain`}
                              value={testDomain}
                              placeholder="e.g. tiktok.com"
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
                              {testBusy ? 'Checking…' : 'Test'}
                            </Button>
                          </div>
                        </Field>
                        {data.people.length > 0 && (
                          <Field label="Check policy for" id={`${id}-test-who`}>
                            <Select value={testPerson} onValueChange={setTestPerson}>
                              <SelectTrigger id={`${id}-test-who`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="global">Network-wide policy</SelectItem>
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
                                        ? `Rule: ${testResult.rule}`
                                        : 'Checked against active rules & lists'}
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
                        title="Per-person profiles"
                        description="Uses the same people and devices configured in Device control so you never maintain two device lists."
                      />
                      <GoLink href={href('device-control')}>Manage people &amp; bedtimes</GoLink>
                    </div>

                    {data.people.length === 0 ? (
                      <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
                        <p className="text-sm text-muted-foreground">
                          No people or device groups exist yet. Create a group (for example “Kids iPads” or “Sam”) in Device
                          control to assign custom categories, SafeSearch, or app schedules here.
                        </p>
                        <GoLink href={href('device-control')}>Add a person in Device control</GoLink>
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
                                        ? 'Custom profile'
                                        : prof.preset.toUpperCase()
                                      : person.safeSearch
                                        ? 'SafeSearch only'
                                        : 'Inherits global'}
                                  </Badge>
                                </div>

                                <p className="text-xs text-muted-foreground">
                                  {String(person.devices.length)} device{person.devices.length === 1 ? '' : 's'}
                                  {ips.length > 0 ? ` · ${ips.join(', ')}` : ' · Waiting for LAN/DHCP IP'}
                                </p>

                                {customActive ? (
                                  <div className="flex flex-wrap gap-1.5 pt-1">
                                    {prof.adult && <Badge variant="warning">Adult block</Badge>}
                                    {prof.malware && <Badge variant="info">Malware block</Badge>}
                                    {prof.safeSearch && <Badge variant="info">SafeSearch</Badge>}
                                    {prof.categories.map((c) => (
                                      <Badge key={c} variant="outline">
                                        {c}
                                      </Badge>
                                    ))}
                                    {prof.services.length > 0 && (
                                      <Badge variant="outline">+{String(prof.services.length)} apps</Badge>
                                    )}
                                    {(prof.blockDomains.length > 0 || prof.allowDomains.length > 0) && (
                                      <Badge variant="secondary">
                                        {String(prof.blockDomains.length + prof.allowDomains.length)} domain rules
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
                                  Configure filter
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
                        title="Blocked activity"
                        description="Recent blocked sites and apps, with one-click overrides when something safe needs access."
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void loadLog(logSearch, logPerson)}
                        disabled={logLoading || !data.ready.enabled}
                      >
                        <RefreshCwIcon className={logLoading ? 'animate-spin' : undefined} />
                        Refresh log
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
                        placeholder="Filter by domain, device or IP…"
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
                            <SelectValue placeholder="All devices" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All devices</SelectItem>
                            {data.people.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name ?? p.devices[0] ?? p.id}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>

                    {logItems.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        {logLoading
                          ? 'Loading recent blocked lookups…'
                          : data.ready.enabled
                            ? 'No blocked requests match that filter.'
                            : 'Turn on AdGuard Home to see blocked DNS activity.'}
                      </p>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Domain</TableHead>
                            <TableHead>Device / person</TableHead>
                            <TableHead>Reason</TableHead>
                            <TableHead className="text-right">Action</TableHead>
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
                                        Allow for person
                                      </Button>
                                    )}
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      disabled={saveBusy}
                                      onClick={() => void handleQuickAllow(item.domain)}
                                    >
                                      Allow everywhere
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
                      title="Anti-bypass enforcement"
                      description="Stops apps, browsers and phones from bypassing MilkFlint filtering using encrypted DNS or Private Relay—without disabling 10G or Wi-Fi hardware acceleration."
                    />

                    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs">
                      <CheckCircle2Icon className="size-4 text-primary" />
                      <span>
                        <strong>Hardware acceleration stays on:</strong> port-853 and known DoH IP blocks run ahead of flow
                        offload cleanly, leaving normal traffic offloaded.
                      </span>
                    </div>

                    <div className="grid gap-3 rounded-lg border p-4">
                      <SwitchRow
                        id={`${id}-block-dot`}
                        checked={form.blockDot}
                        onChange={(blockDot) => {
                          updateForm((f) => ({ ...f, enabled: true, preset: 'custom', blockDot }));
                        }}
                        title="Block encrypted DNS bypass (DoT / DoQ on port 853)"
                        {...explain(
                          'Rejects direct DNS-over-TLS and DNS-over-QUIC lookups so Android Private DNS and apps fall back to the router. Many phones and smart TVs connect directly on TCP/UDP port 853 to bypass local filtering.',
                          ['milkflint.contentfilter.block_dot'],
                        )}
                      />

                      <SwitchRow
                        id={`${id}-block-relay`}
                        checked={form.blockPrivateRelay}
                        onChange={(blockPrivateRelay) => {
                          updateForm((f) => ({ ...f, enabled: true, preset: 'custom', blockPrivateRelay }));
                        }}
                        title="Disable browser auto-DoH & Apple Private Relay"
                        hint="Signals Firefox and iCloud Private Relay to use normal router DNS filtering."
                      />

                      <SwitchRow
                        id={`${id}-block-doh`}
                        checked={form.blockDoh}
                        onChange={(blockDoh) => {
                          updateForm((f) => ({ ...f, enabled: true, preset: 'custom', blockDoh }));
                        }}
                        title="Block major public DoH servers (port 443)"
                        {...explain(
                          'Rejects direct HTTPS traffic to well-known public DNS resolvers (Cloudflare, Google, Quad9, AdGuard, NextDNS, Mullvad). Useful for kids’ profiles or strict networks because apps pinning 1.1.1.1 or 8.8.8.8 fall back to router DNS.',
                          ['milkflint.contentfilter.block_doh'],
                        )}
                      />
                    </div>

                    <ChoiceCards
                      label="Anti-bypass firewall scope"
                      value={form.enforceScope}
                      onChange={(enforceScope: EnforceScope) => {
                        updateForm((f) => ({ ...f, enforceScope }));
                      }}
                      columns={2}
                      options={[
                        {
                          value: 'all',
                          label: 'All home & guest devices',
                          hint: 'Applies DoT/DoQ and DoH blocks across every inside network.',
                        },
                        {
                          value: 'profiles',
                          label: 'Only filtered person profiles',
                          hint: 'Restricts port-853 and DoH IP blocks to devices inside an enabled Content filtering profile.',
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
                        title="Curated category blocklists"
                        description="Lightweight open-source AdGuard-compatible lists managed directly by MilkFlint alongside your custom AdGuard Home lists."
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleRefreshLists()}
                        disabled={listRefreshing || !data.ready.enabled}
                      >
                        <RefreshCwIcon className={listRefreshing ? 'animate-spin' : undefined} />
                        Refresh lists now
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
                                updateForm((f) => {
                                  const lists = on ? [...new Set([...f.lists, spec.id])] : f.lists.filter((x) => x !== spec.id);
                                  return { ...f, enabled: true, preset: 'custom', lists };
                                });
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
