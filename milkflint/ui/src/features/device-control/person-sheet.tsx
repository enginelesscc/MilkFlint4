// Adding or editing a group of devices or a single device on the Device
// control page (and the Firewall page's Block a device): a group's name, the
// devices, when their internet is off (at set times, always, or only when
// paused), Guest Wi-Fi at their times, and SafeSearch. Saving writes their
// milkflint section and their firewall rules in one apply; the Firewall
// page shows the same rules. A device only an older rule covers is taken
// over here: its rule goes, and its times become Device control's.
import { locale, tr, trNodes } from '@/lib/i18n';
import { InfoIcon, PlusIcon, SearchIcon, ShieldBanIcon, Trash2Icon, TriangleAlertIcon, XIcon } from 'lucide-react';
import { type ReactElement, useId, useMemo, useState } from 'react';
import { EditorSheet } from '@/components/editor-sheet';
import { Note } from '@/components/note';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Segmented } from '@/components/ui/segmented';
import type { Change, Section } from '@/lib/api/uci';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';
import type { FirewallConfig } from '../firewall/model';
import { DialogField, ScheduleFields, SwitchRow } from '../firewall/parts';
import { isMac } from '../firewall/model';
import {
  DAYS,
  type DeviceRule,
  deviceRuleText,
  newPersonId,
  oldMeaningDiffers,
  type Person,
  personChanges,
  type PersonForm,
  PRESETS,
  scheduleSummary,
  type Window,
  windowError,
  windowOfRule,
  windowText,
} from './model';
import { WeekTimeline } from './timeline';
import { type Entry, formSpans } from './view';

/** A device the picker lists. */
export interface PickDevice {
  mac: string;
  name: string | undefined;
  ip: string | undefined;
  online?: boolean;
  /** seconds since it last answered */
  seen?: number | undefined;
  privateMac: boolean;
  guest: boolean;
}

export interface SheetData {
  cfg: FirewallConfig;
  firewall: readonly Section[];
  milkflint: readonly Section[];
  people: readonly Person[];
  devices: readonly PickDevice[];
  guestZones: readonly string[];
  /** AdGuard Home: answering, installed but not answering, not in this firmware */
  adguard: 'on' | 'off' | 'none';
  /** DNS intercept on the home network */
  intercept: boolean;
}

type When = 'times' | 'always' | 'never';

interface Form {
  name: string;
  devices: string[];
  when: When;
  windows: Window[];
  safeSearch: boolean;
  guest: boolean;
  /** older rules taken over: deleted on save */
  takeOver: string[];
  manual: string;
}

function initialForm(entry: Entry | undefined, kind: 'person' | 'device', blocking: boolean): Form {
  if (entry?.person !== undefined) {
    const p = entry.person;
    const own = entry.own;
    return {
      name: p.name ?? '',
      devices: [...p.devices],
      when: own?.always === true ? 'always' : (own?.windows.length ?? 0) > 0 || kind === 'person' ? 'times' : 'never',
      windows: own?.windows.map((w) => ({ ...w, days: [...w.days] })) ?? [],
      safeSearch: p.safeSearch,
      guest: p.guest,
      takeOver: [],
      manual: '',
    };
  }
  if (entry !== undefined) {
    // a device only an older rule covers: its times, as Device control writes them
    const windows = entry.older.flatMap((r) => {
      const w = windowOfRule(r);
      return w === undefined ? [] : [w];
    });
    const always = entry.older.some((r) => r.start === undefined && r.stop === undefined && r.days === undefined);
    return {
      name: entry.macs.length > 1 ? (entry.older[0]?.name ?? '') : '',
      devices: [...entry.macs],
      when: always ? 'always' : 'times',
      windows,
      safeSearch: false,
      guest: false,
      takeOver: entry.older.map((r) => r.section),
      manual: '',
    };
  }
  return {
    name: '',
    devices: [],
    // blocking (the Firewall page's Block a device) starts on always; anything else on set times, as a group does
    when: kind === 'device' && blocking ? 'always' : 'times',
    windows: [],
    safeSearch: false,
    guest: false,
    takeOver: [],
    manual: '',
  };
}

function ago(s: number | undefined): string | undefined {
  if (s === undefined) return undefined;
  if (s < 90) return tr('seen just now');
  if (s < 3600) return tr('seen {0} min ago', String(Math.round(s / 60)));
  if (s < 2 * 86400) return tr('seen {0} h ago', String(Math.round(s / 3600)));
  return tr('seen {0} days ago', String(Math.round(s / 86400)));
}

/** The devices as a checklist (one choice for a device on its own), with a search box once there are many. */
function DeviceChecklist({
  id,
  devices,
  chosen,
  single,
  takenBy,
  me,
  onChange,
}: {
  id: string;
  devices: readonly PickDevice[];
  chosen: readonly string[];
  single: boolean;
  /** MAC → who else has it */
  takenBy: ReadonlyMap<string, string>;
  me: string | undefined;
  onChange: (macs: string[]) => void;
}): ReactElement {
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const sorted = [...devices].sort((a, b) => {
    const ca = chosen.includes(a.mac) ? 0 : 1;
    const cb = chosen.includes(b.mac) ? 0 : 1;
    if (ca !== cb) return ca - cb;
    if ((a.online ?? false) !== (b.online ?? false)) return a.online === true ? -1 : 1;
    return (a.name ?? a.ip ?? a.mac).localeCompare(b.name ?? b.ip ?? b.mac);
  });
  const shown =
    query === '' ? sorted : sorted.filter((d) => `${d.name ?? ''} ${d.ip ?? ''} ${d.mac}`.toLowerCase().includes(query));
  return (
    <div className="grid gap-2">
      {devices.length > 8 && (
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label={tr('Find a device')}
            placeholder={tr('Find a device')}
            className="pl-9"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
            }}
          />
        </div>
      )}
      <ul id={id} className="grid max-h-80 gap-px overflow-y-auto rounded-lg border bg-border" aria-label={tr('Devices')}>
        {shown.length === 0 && (
          <li className="bg-card px-3 py-3 text-sm text-muted-foreground">{tr('No device by that name.')}</li>
        )}
        {shown.map((d) => {
          const on = chosen.includes(d.mac);
          const other = takenBy.get(d.mac);
          const details = [
            d.online === true ? 'online' : ago(d.seen),
            d.ip,
            d.guest ? tr('on Guest Wi-Fi') : undefined,
            d.privateMac ? tr('private address') : undefined,
            d.mac === me ? tr('this device') : undefined,
            other === undefined ? undefined : `in ${other}`,
          ].filter((x) => x !== undefined);
          return (
            <li key={d.mac} className="bg-card">
              {/* the box and the dot beside both lines: its name, then online or last seen, address and notes */}
              <label
                className={cn(
                  'grid min-h-12 cursor-pointer grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-3 px-3 py-2',
                  other !== undefined && 'cursor-not-allowed opacity-70',
                  on && 'bg-primary-subtle',
                )}
              >
                <input
                  type={single ? 'radio' : 'checkbox'}
                  name={single ? `${id}-device` : undefined}
                  className="row-span-2 size-4 shrink-0 accent-primary"
                  checked={on}
                  disabled={other !== undefined}
                  onChange={(e) => {
                    if (single) onChange([d.mac]);
                    else onChange(e.target.checked ? [...chosen, d.mac] : chosen.filter((m) => m !== d.mac));
                  }}
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    'row-span-2 size-2 shrink-0 rounded-full',
                    d.online === true ? 'bg-success' : 'border border-muted-foreground',
                  )}
                />
                <span className="truncate text-sm font-medium">{d.name ?? d.ip ?? d.mac}</span>
                <span className="col-start-3 truncate text-xs text-muted-foreground">{details.join(' · ')}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function PersonSheet({
  data,
  entry,
  kind,
  me,
  deviceName,
  initialDevices,
  blocking = false,
  onClose,
  onSave,
  onDelete,
}: {
  data: SheetData;
  /** a new one's devices to start with (#/device-control/<mac>) */
  initialDevices?: readonly string[] | undefined;
  /** undefined: someone new */
  entry: Entry | undefined;
  /** a group of devices (with a name) or a single device */
  kind: 'person' | 'device';
  /** opened to block a device (the Firewall page's Block a device): says Block, and starts on always */
  blocking?: boolean;
  /** this device's MAC */
  me: string | undefined;
  deviceName: (mac: string) => string | undefined;
  onClose: () => void;
  onSave: (changes: Change[]) => void;
  onDelete?: (() => void) | undefined;
}): ReactElement {
  const id = useId();
  // a device on its own: one device, named by it
  const single =
    entry === undefined
      ? kind === 'device'
      : entry.person !== undefined
        ? entry.person.name === undefined
        : entry.macs.length === 1;
  const [f, setF] = useState<Form>(() => {
    const start = initialForm(entry, single ? 'device' : 'person', blocking);
    return entry === undefined && initialDevices !== undefined ? { ...start, devices: [...initialDevices] } : start;
  });
  const isNew = entry === undefined;
  const taking = entry !== undefined && entry.person === undefined;

  const takenBy = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of data.people) {
      if (p.id === entry?.person?.id) continue;
      for (const d of p.devices) m.set(d, p.name ?? deviceName(d) ?? d);
    }
    return m;
  }, [data.people, entry, deviceName]);

  // devices typed in by MAC (not on the network now) are listed too
  const known = new Set(data.devices.map((d) => d.mac));
  const listed: PickDevice[] = [
    ...data.devices,
    ...f.devices
      .filter((m) => !known.has(m))
      .map((mac) => ({
        mac,
        name: deviceName(mac),
        ip: undefined,
        privateMac: (parseInt(mac.slice(0, 2), 16) & 2) !== 0,
        guest: false,
      })),
  ];

  const manual = f.manual.trim().toLowerCase();
  const manualError =
    manual === ''
      ? undefined
      : !isMac(manual)
        ? tr('A MAC address like a4:83:e7:12:34:56.')
        : takenBy.has(manual)
          ? tr('It’s in {0} already.', takenBy.get(manual) ?? '')
          : undefined;

  const windowErrors = f.when === 'times' ? f.windows.map(windowError) : [];
  const nameError =
    !single && f.name.trim() === ''
      ? tr('A name for the group, like Sam or Games consoles.')
      : f.name.length > 32
        ? tr('At most 32 characters.')
        : undefined;
  const devicesError = f.devices.length === 0 ? tr('Pick at least one device.') : undefined;
  const timesError =
    f.when === 'times' && f.windows.length === 0 ? tr('Add a time, or choose Always or Only when paused.') : undefined;
  const blocked = nameError ?? devicesError ?? timesError ?? windowErrors.find((e) => e !== undefined);

  const personForm: PersonForm = {
    name: single ? undefined : f.name.trim(),
    devices: f.devices,
    windows: f.when === 'times' ? f.windows : [],
    always: f.when === 'always',
    safeSearch: f.safeSearch,
    guest: f.guest && f.when === 'times',
  };
  const preview = formSpans(personForm.windows, personForm.always);

  const save = (): void => {
    const taken = new Set([...data.firewall, ...data.milkflint].map((s) => s['.name']));
    const pid = entry?.person?.id ?? newPersonId(taken);
    const ctx = { cfg: data.cfg, firewall: data.firewall, milkflint: data.milkflint, deviceName };
    const changes: Change[] = [
      // older rules taken over go first, so the new rules never sit beside them
      ...f.takeOver.map((section): Change => ({ op: 'delete', config: 'firewall', section })),
      ...personChanges(pid, personForm, ctx),
    ];
    onSave(changes);
  };

  const olderOfPerson: DeviceRule[] = entry?.person === undefined ? [] : entry.older;
  const privateOnes = f.devices.filter((m) => listed.find((d) => d.mac === m)?.privateMac === true);
  const changedMeaning = taking ? entry.older.filter(oldMeaningDiffers) : [];
  const title = isNew
    ? single
      ? blocking
        ? tr('Block a device')
        : tr('Add a single device')
      : tr('Add a group of devices')
    : tr('Edit {0}', entry.title);

  return (
    <EditorSheet
      title={title}
      description={
        single
          ? tr('When this device may use the internet. It stays on your network either way.')
          : tr(
              'Devices that share one set of times, such as one person’s or the games consoles. They stay on your network either way.',
            )
      }
      onClose={onClose}
      status={
        onDelete !== undefined ? (
          <Button variant="ghost" className="text-destructive" onClick={onDelete}>
            <Trash2Icon /> {tr('Delete')}
          </Button>
        ) : blocked !== undefined && blocked !== devicesError && blocked !== nameError ? (
          <span className="text-xs text-muted-foreground">{blocked}</span>
        ) : undefined
      }
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr('Cancel')}
          </Button>
          <Button disabled={blocked !== undefined} onClick={save}>
            {isNew && single && blocking ? <ShieldBanIcon /> : null}
            {isNew ? (single && blocking ? tr('Block') : tr('Add')) : tr('Save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6 px-6 py-5">
        {taking && (
          <Note tone="info" icon={<InfoIcon />} title={tr('Made on the Firewall page')}>
            {trNodes(
              'Saving moves it here: its rule is replaced by Device control’s, with the times below.{0}',
              changedMeaning.length > 0 &&
                ' ' +
                  tr(
                    'Over midnight the days now mean the nights you picked ({0} before).',
                    changedMeaning.map(deviceRuleText).join('; '),
                  ),
            )}
          </Note>
        )}

        {!single && (
          <DialogField id={`${id}-name`} label={tr('Group name')} error={f.name === '' ? undefined : nameError}>
            <Input
              id={`${id}-name`}
              value={f.name}
              maxLength={32}
              autoComplete="off"
              placeholder={tr('Sam, or Games consoles')}
              onChange={(e) => {
                setF((x) => ({ ...x, name: e.target.value }));
              }}
            />
          </DialogField>
        )}

        <div className="grid gap-2">
          <Label htmlFor={`${id}-devices`}>{single ? tr('Device') : tr('Devices')}</Label>
          <DeviceChecklist
            id={`${id}-devices`}
            devices={listed}
            chosen={f.devices}
            single={single}
            takenBy={takenBy}
            me={me}
            onChange={(devices) => {
              setF((x) => ({ ...x, devices }));
            }}
          />
          <div className="flex flex-wrap items-start gap-2">
            <Input
              aria-label={tr('A device’s MAC address')}
              className="w-56 font-mono"
              placeholder={tr('Or type a MAC address')}
              value={f.manual}
              aria-invalid={manualError !== undefined}
              onChange={(e) => {
                setF((x) => ({ ...x, manual: e.target.value }));
              }}
            />
            <Button
              variant="outline"
              disabled={manual === '' || manualError !== undefined}
              onClick={() => {
                setF((x) => ({ ...x, devices: single ? [manual] : [...new Set([...x.devices, manual])], manual: '' }));
              }}
            >
              <PlusIcon /> {tr('Add')}
            </Button>
          </div>
          {manualError !== undefined && <p className="text-xs font-medium text-destructive">{manualError}</p>}
          {privateOnes.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {trNodes(
                '{0} {1}: kept on your network, but new on Guest Wi-Fi, or every so often if set to rotate. In its Wi-Fi settings, set it to Fixed (iPhone, iPad) or to use the device’s MAC (Android).',
                new Intl.ListFormat(locale).format(privateOnes.map((m) => deviceName(m) ?? m)),
                privateOnes.length === 1 ? tr('uses a private Wi-Fi address') : tr('use private Wi-Fi addresses'),
              )}
            </p>
          )}
          {me !== undefined && f.devices.includes(me) && (
            <Note tone="warning" icon={<TriangleAlertIcon />}>
              {tr('This is the device you’re using: its times would cut this page off too.')}
            </Note>
          )}
        </div>

        <div className="grid gap-3">
          <span className="text-sm font-medium" id={`${id}-when`}>
            {tr('Internet off')}
          </span>
          <Segmented<When>
            label={tr('Internet off')}
            value={f.when}
            onChange={(when) => {
              setF((x) => ({ ...x, when }));
            }}
            options={[
              { value: 'times', label: tr('At set times') },
              { value: 'always', label: tr('Always') },
              { value: 'never', label: tr('Only when paused') },
            ]}
          />
          {f.when === 'times' && (
            <>
              <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Add a time')}>
                {PRESETS.map((p) => (
                  <Button
                    key={p.id}
                    variant="outline"
                    size="sm"
                    title={p.hint}
                    className="h-9"
                    onClick={() => {
                      setF((x) => ({ ...x, windows: [...x.windows, { ...p.window, days: [...p.window.days] }] }));
                    }}
                  >
                    <PlusIcon /> {p.window.label}
                  </Button>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9"
                  onClick={() => {
                    setF((x) => ({
                      ...x,
                      windows: [...x.windows, { start: '18:00', stop: '19:00', days: [...DAYS], label: tr('Internet off') }],
                    }));
                  }}
                >
                  <PlusIcon /> {tr('Other time')}
                </Button>
              </div>
              {f.windows.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  {trNodes(
                    'Start from Bedtime ({0}), School nights, School hours or Weekends, then change the times.',
                    PRESETS[0]?.hint,
                  )}
                </p>
              )}
              <ol className="grid gap-3">
                {f.windows.map((w, i) => (
                  <li key={i} className="grid gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm">
                        <span className="font-medium">{w.label}</span>
                        <span className="text-muted-foreground"> · {windowError(w) === undefined ? windowText(w) : '…'}</span>
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={tr('Remove {0}', w.label)}
                        onClick={() => {
                          setF((x) => ({ ...x, windows: x.windows.filter((_, j) => j !== i) }));
                        }}
                      >
                        <XIcon />
                      </Button>
                    </div>
                    <ScheduleFields
                      id={`${id}-w${String(i)}`}
                      nights
                      value={w}
                      error={windowError(w)}
                      onChange={(s) => {
                        setF((x) => ({
                          ...x,
                          windows: x.windows.map((y, j) =>
                            j === i ? { ...y, start: s.start, stop: s.stop, days: s.days as Window['days'] } : y,
                          ),
                        }));
                      }}
                    />
                  </li>
                ))}
              </ol>
            </>
          )}
          {f.when === 'never' && (
            <p className="text-sm text-muted-foreground">{tr('No set times: their internet goes off only when you pause it.')}</p>
          )}
          <div className="grid gap-2 rounded-lg bg-muted/50 p-3">
            <p className="text-sm font-medium">{scheduleSummary(personForm.windows, personForm.always)}</p>
            <WeekTimeline spans={preview} label={tr('The week with these times: time off is filled in')} />
          </div>
          {olderOfPerson.length > 0 && (
            <div className="grid gap-2">
              {olderOfPerson.map((r) => {
                const w = windowOfRule(r);
                const taken = f.takeOver.includes(r.section);
                return (
                  <Note
                    key={r.section}
                    tone="info"
                    icon={<InfoIcon />}
                    title={tr('An older rule also covers one of their devices')}
                  >
                    <span>
                      {r.name ?? r.section}: {deviceRuleText(r)}. {taken ? tr('It goes when you save.') : ''}
                    </span>
                    {!taken && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-1 w-fit"
                        onClick={() => {
                          setF((x) => ({
                            ...x,
                            takeOver: [...x.takeOver, r.section],
                            ...(w === undefined ? { when: 'always' } : { when: 'times', windows: [...x.windows, w] }),
                          }));
                        }}
                      >
                        {tr('Take it over')}
                      </Button>
                    )}
                  </Note>
                );
              })}
            </div>
          )}
        </div>

        {data.guestZones.length > 0 && f.when === 'times' && (
          <SwitchRow
            id={`${id}-guest`}
            checked={f.guest}
            onChange={(guest) => {
              setF((x) => ({ ...x, guest }));
            }}
            title={tr('Also stop Guest Wi-Fi at these times')}
            hint={tr(
              'A phone that joins Guest Wi-Fi gets a new private address and slips past these times. This turns Guest Wi-Fi’s internet off for everyone on it while they’re on.',
            )}
          />
        )}

        <div className="grid gap-2">
          <SwitchRow
            id={`${id}-safe`}
            checked={f.safeSearch}
            onChange={(safeSearch) => {
              setF((x) => ({ ...x, safeSearch }));
            }}
            title={tr('SafeSearch and YouTube’s Restricted Mode')}
            hint={
              data.adguard === 'on'
                ? tr(
                    'AdGuard Home enforces SafeSearch for {0} on Google, Bing, DuckDuckGo and YouTube. Apps that use encrypted DNS or a VPN can bypass it.',
                    single ? tr('this device') : tr('these devices'),
                  )
                : tr(
                    'Just for {0}, it needs AdGuard Home on. It’s kept for when it is.',
                    single ? tr('this device') : tr('these devices'),
                  )
            }
          />
          {f.safeSearch && data.adguard !== 'on' && (
            <p className="text-xs text-muted-foreground">
              {trNodes(
                'Without AdGuard Home, a family DNS server does it for every device instead: {0}{1}.',
                <a href={href('dns')} className="link underline-offset-4">
                  DNS
                </a>,
                data.adguard === 'off' && (
                  <>
                    {trNodes(
                      'or {0}',
                      <a href={href('adguardhome')} className="link underline-offset-4">
                        {tr('turn on AdGuard Home')}
                      </a>,
                    )}
                  </>
                ),
              )}
            </p>
          )}
          {f.safeSearch && !data.intercept && (
            <p className="text-xs text-muted-foreground">
              {trNodes(
                'Devices that use a different DNS server can bypass SafeSearch. You can redirect DNS requests on the {0}.',
                <a href={href('dns')} className="link underline-offset-4">
                  {tr('DNS page')}
                </a>,
              )}
            </p>
          )}
        </div>
      </div>
    </EditorSheet>
  );
}
