// Validate each address, network or domain as the user types. Warn if
// a blocklist entry covers a local network. The router updates both
// the saved files and the active sets when the user saves.
import { tr, trNodes } from '@/lib/i18n';
import {
  DownloadIcon,
  ListChecksIcon,
  LoaderCircleIcon,
  PlusIcon,
  ShieldCheckIcon,
  ShieldXIcon,
  TriangleAlertIcon,
  UploadIcon,
} from 'lucide-react';
import { type ChangeEvent, type ReactElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { FormSkeleton } from '@/components/page-states';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { ApplyState } from '@/hooks/use-apply';
import { formatNumber } from '@/lib/format';
import { cn, errorMessage } from '@/lib/utils';
import { type BanipConfig, getList, listEntry, type ListName, saveList, saveOptions } from './api';
import { ENTRY_PROBLEMS, formatEntry, insideConflicts, lineOwner, parseEntry, summarize } from './model';
import { effective, ITEMS, type Options, optionChanges } from './options';

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const TEXT: Record<ListName, { title: string; description: string; empty: string; icon: typeof ShieldCheckIcon }> = {
  allowlist: {
    get title(): string {
      return tr('Allowlist');
    },
    get description(): string {
      return tr('Allow these addresses, networks, devices and domains even if a block list includes them.');
    },
    get empty(): string {
      return tr('The allowlist is empty. Add an address here or choose Always allow in Lookup or Activity.');
    },
    icon: ShieldCheckIcon,
  },
  blocklist: {
    get title(): string {
      return tr('Blocklist');
    },
    get description(): string {
      return tr(
        'Block traffic in both directions. Blocking a device by MAC address stops its internet access. It can still reach the router settings.',
      );
    },
    get empty(): string {
      return tr('No addresses have been blocked manually. banIP can also add addresses after failed sign-in attempts.');
    },
    icon: ShieldXIcon,
  },
};

function ListEditor({ list, c, onSaved }: { list: ListName; c: BanipConfig; onSaved: () => void }): ReactElement {
  const t = TEXT[list];
  const [saved, setSaved] = useState<string>();
  const [text, setText] = useState('');
  const [tooBig, setTooBig] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [state, setState] = useState<ApplyState>({ phase: 'idle' });
  const [quick, setQuick] = useState('');
  const [importing, setImporting] = useState<string>();
  const gutter = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const request = useRef<symbol | undefined>(undefined);
  const load = useCallback(
    (submitted?: string): void => {
      const id = Symbol();
      request.current = id;
      getList(list).then(
        (r) => {
          if (request.current !== id) return;
          setLoadError(undefined);
          setSaved(r.text);
          setText((current) => (submitted === undefined || current === submitted ? r.text : current));
          setTooBig(r.tooBig);
        },
        (err: unknown) => {
          if (request.current === id) setLoadError(errorMessage(err));
        },
      );
    },
    [list],
  );
  useEffect(() => {
    load();
    return () => {
      request.current = undefined;
    };
  }, [load]);
  const lines = useMemo(() => text.replace(/\n$/, '').split('\n'), [text]);
  const entries = useMemo(() => lines.map(parseEntry), [lines]);
  const summary = summarize(entries);
  const problems = entries.map((e, i) => ({ e, line: i + 1 })).filter((x) => x.e.kind === 'invalid');
  const conflicts = list === 'blocklist' ? insideConflicts(entries, c.inside ?? []) : [];
  const dirty = saved !== undefined && text !== saved;
  const q = parseEntry(quick.trim());
  const quickOk = ['v4', 'v6', 'mac', 'domain'].includes(q.kind);
  const save = (): void => {
    setState({ phase: 'applying' });
    const body = lines
      .map((l) => l.trimEnd())
      .join('\n')
      .replace(/\n+$/, '');
    saveList(list, body === '' ? '' : `${body}\n`).then(
      (r) => {
        setState({
          phase: 'done',
          nothingChanged: false,
          note:
            r.pending === true
              ? tr(
                  'Saved. Large lists may take a few seconds to update ({0} additions, {1} removals).',
                  String(r.added ?? 0),
                  String(r.removed ?? 0),
                )
              : r.applied === true
                ? tr('Updated the active lists. Added {0} and removed {1}.', String(r.added ?? 0), String(r.removed ?? 0))
                : tr('Saved. banIP will use this list the next time it starts.'),
        });
        load(text);
        onSaved();
      },
      (err: unknown) => {
        setState({ phase: 'failed', message: errorMessage(err) });
      },
    );
  };
  if (loadError !== undefined) return <p className="text-sm text-destructive">{loadError}</p>;
  if (saved === undefined) return <FormSkeleton />;
  return (
    <Card>
      <CardHeading
        icon={t.icon}
        title={t.title}
        description={t.description}
        action={
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                download(`banip.${list}.txt`, text);
              }}
            >
              <DownloadIcon /> {tr('Export')}
            </Button>
            {!tooBig && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  file.current?.click();
                }}
              >
                <UploadIcon /> {tr('Import')}
              </Button>
            )}
            <input
              ref={file}
              type="file"
              accept=".txt,text/plain"
              className="hidden"
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                const f = e.target.files?.[0];
                if (f !== undefined)
                  void f.text().then((x) => {
                    setImporting(x);
                  });
                e.target.value = '';
              }}
            />
          </>
        }
      />
      <CardContent className="flex flex-col gap-3">
        <ApplyStatus state={state} />
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!quickOk) return;
            if (tooBig) {
              setState({ phase: 'applying' });
              listEntry(list, 'add', quick.trim()).then(
                () => {
                  setState({ phase: 'done', nothingChanged: false, note: tr('The new entry is active.') });
                  setQuick('');
                  load();
                },
                (err: unknown) => {
                  setState({ phase: 'failed', message: errorMessage(err) });
                },
              );
              return;
            }
            setText((x) => `${x.replace(/\n*$/, '')}${x.trim() === '' ? '' : '\n'}${formatEntry(quick.trim().toLowerCase())}\n`);
            setQuick('');
          }}
        >
          <Input
            aria-label={tr('Add to the {0}', list)}
            value={quick}
            placeholder={tr('Add an address, network, MAC address or domain name')}
            spellCheck={false}
            className="min-w-0 flex-1 font-mono placeholder:font-sans"
            aria-invalid={quick.trim() !== '' && !quickOk}
            onChange={(e) => {
              setQuick(e.target.value);
            }}
          />
          <Button type="submit" variant="outline" disabled={!quickOk}>
            <PlusIcon /> {tr('Add')}
          </Button>
        </form>
        {quick.trim() !== '' && !quickOk && (
          <p className="text-xs text-destructive">{ENTRY_PROBLEMS[q.reason ?? tr('unknown')] ?? ENTRY_PROBLEMS['unknown']}</p>
        )}
        {tooBig ? (
          <p className="text-sm text-muted-foreground">
            {trNodes(
              'This list is too large to edit here ({0} KB). Export it to review all entries. You can still add individual entries above.',
              formatNumber(Math.round(saved.length / 1024)),
            )}
          </p>
        ) : (
          <div className="flex h-80 overflow-hidden rounded-md border bg-card focus-within:ring-2 focus-within:ring-ring">
            <div
              ref={gutter}
              aria-hidden="true"
              className="w-12 shrink-0 overflow-hidden border-r bg-muted/40 py-2 text-right font-mono text-xs leading-5"
            >
              {entries.map((e, i) => {
                const owner = lineOwner(e.comment);
                const conflict = conflicts.some((x) => x.value === e.value);
                return (
                  <div
                    key={i}
                    className={cn(
                      'pr-2',
                      e.kind === 'invalid' || conflict
                        ? 'bg-destructive/15 text-destructive'
                        : owner !== 'you' && e.kind !== 'comment' && e.kind !== 'blank'
                          ? 'text-muted-foreground/60'
                          : 'text-muted-foreground',
                    )}
                  >
                    {i + 1}
                  </div>
                );
              })}
            </div>
            <textarea
              aria-label={tr('The {0}, one entry a line', list)}
              value={text}
              spellCheck={false}
              wrap="off"
              className="min-w-0 flex-1 resize-none bg-transparent px-3 py-2 font-mono text-xs leading-5 outline-none"
              placeholder={t.empty}
              onScroll={(e) => {
                if (gutter.current !== null) gutter.current.scrollTop = e.currentTarget.scrollTop;
              }}
              onChange={(e) => {
                setText(e.target.value);
              }}
            />
          </div>
        )}
        <p className="text-xs text-muted-foreground tabular">
          {[
            summary.addresses > 0 && tr('{0} addresses', formatNumber(summary.addresses)),
            summary.networks > 0 && tr('{0} networks', formatNumber(summary.networks)),
            summary.devices > 0 && tr('{0} devices', formatNumber(summary.devices)),
            summary.names > 0 && tr('{0} domain names', formatNumber(summary.names)),
          ]
            .filter((x) => x !== false)
            .join(', ')
            .replace(/^$/, tr('Empty'))}
          {summary.managed > 0 &&
            tr(
              '. MilkFlint and banIP manage {0} entries for local networks and the internet connection. Manual changes to those entries are temporary.',
              String(summary.managed),
            )}
          .
        </p>
        {problems.length > 0 && (
          <ul className="flex flex-col gap-1 text-xs text-destructive">
            {problems.slice(0, 5).map((p) => (
              <li key={p.line}>
                {trNodes('Line {0}: {1}', p.line, ENTRY_PROBLEMS[p.e.reason ?? tr('unknown')] ?? tr('Not an entry banIP takes.'))}
              </li>
            ))}
            {problems.length > 5 && <li>{trNodes('And {0} more.', problems.length - 5)}</li>}
          </ul>
        )}
        {conflicts.length > 0 && (
          <p className="flex items-start gap-2 text-xs text-destructive">
            <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
            {trNodes(
              '{0}: the router won’t save that.',
              conflicts
                .slice(0, 3)
                .map((x) => tr('{0} is on your own network ({1})', x.value, x.iface))
                .join('; '),
            )}
          </p>
        )}
        {dirty && (
          <div className="flex items-center justify-end gap-2 border-t pt-3">
            <p className="mr-auto text-xs text-muted-foreground">
              {problems.length > 0 || conflicts.length > 0 ? tr('Fix the marked lines to save.') : tr('Not saved yet.')}
            </p>
            <Button
              variant="ghost"
              size="sm"
              disabled={state.phase === 'applying'}
              onClick={() => {
                setText(saved);
                setState({ phase: 'idle' });
              }}
            >
              {tr('Discard')}
            </Button>
            <Button size="sm" disabled={state.phase === 'applying' || problems.length > 0 || conflicts.length > 0} onClick={save}>
              {state.phase === 'applying' && <LoaderCircleIcon className="animate-spin" />}
              {tr('Save & apply')}
            </Button>
          </div>
        )}
      </CardContent>
      <Dialog
        open={importing !== undefined}
        onOpenChange={(o) => {
          if (!o) setImporting(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{trNodes('Import into the {0}', list)}</DialogTitle>
            <DialogDescription>
              {trNodes(
                'Import {0} lines. Choose whether to append them or replace the current list. Changes take effect when you save.',
                formatNumber((importing ?? '').split('\n').filter((l) => l.trim() !== '').length),
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setText(importing ?? '');
                setImporting(undefined);
              }}
            >
              {tr('Replace')}
            </Button>
            <Button
              onClick={() => {
                setText(
                  (x) =>
                    `${x.replace(/\n*$/, '')}${x.trim() === '' ? '' : '\n'}${(importing ?? '').replace(/\r/g, '').replace(/\n*$/, '')}\n`,
                );
                setImporting(undefined);
              }}
            >
              {tr('Add them')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

const URL_RE = new RegExp(ITEMS.url);

function AllowOptions({ c, onSaved }: { c: BanipConfig; onSaved: () => void }): ReactElement {
  const saved: Options = {
    ban_autoallowlist: c.options?.['ban_autoallowlist'] ?? null,
    ban_autoallowuplink: c.options?.['ban_autoallowuplink'] ?? null,
    ban_allowurl: c.options?.['ban_allowurl'] ?? null,
    ban_allowlistonly: c.options?.['ban_allowlistonly'] ?? null,
    ban_monitorallowed: c.options?.['ban_monitorallowed'] ?? null,
  };
  const [o, setO] = useState<Options>(saved);
  const [url, setUrl] = useState('');
  const [state, setState] = useState<ApplyState>({ phase: 'idle' });
  const [confirmOnly, setConfirmOnly] = useState(false);
  const changes = optionChanges(saved, o);
  const urls = effective(o, 'ban_allowurl') as readonly string[];
  const only = effective(o, 'ban_allowlistonly') === '1';
  const save = (): void => {
    setState({ phase: 'applying' });
    saveOptions(changes).then(
      () => {
        setState({
          phase: 'done',
          nothingChanged: false,
          note: c.enabled === true ? tr('banIP is reloading the lists with your settings.') : undefined,
        });
        onSaved();
      },
      (err: unknown) => {
        setState({ phase: 'failed', message: errorMessage(err) });
      },
    );
  };
  return (
    <Card>
      <CardHeading icon={ListChecksIcon} title={tr('What the allowlist does')} />
      <CardContent className="flex flex-col gap-2">
        <ApplyStatus state={state} />
        <div className="divide-y">
          <Field
            id="banip-autoallow"
            label={tr('Keep it up to date')}
            hint={tr('At each update, banIP adds your WAN addresses and resolves the domain names in this list.')}
          >
            <Switch
              id="banip-autoallow"
              checked={effective(o, 'ban_autoallowlist') === '1'}
              onCheckedChange={(v) => {
                setO((current) => ({ ...current, ban_autoallowlist: v ? '1' : '0' }));
              }}
            />
          </Field>
          <Field
            id="banip-uplink"
            label={tr('Your internet connection')}
            hint={tr('By default, banIP allows your provider’s entire WAN subnet.')}
          >
            <Select
              value={effective(o, 'ban_autoallowuplink') as string}
              disabled={effective(o, 'ban_autoallowlist') !== '1'}
              onValueChange={(v) => {
                setO((current) => ({ ...current, ban_autoallowuplink: v }));
              }}
            >
              <SelectTrigger id="banip-uplink">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="subnet">{tr('Its whole subnet')}</SelectItem>
                <SelectItem value="ip">{tr('Its address only')}</SelectItem>
                <SelectItem value="disable">{tr('Not added')}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field
            id="banip-allowurl"
            label={tr('Allowlists from the internet')}
            hint={tr('Enter the URL of an allowlist you trust. banIP will also allow addresses from that list.')}
          >
            <div className="flex flex-col gap-2">
              {urls.map((u) => (
                <div key={u} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{u}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setO((current) => ({
                        ...current,
                        ban_allowurl: (effective(current, 'ban_allowurl') as readonly string[]).filter((x) => x !== u),
                      }));
                    }}
                  >
                    {tr('Remove')}
                  </Button>
                </div>
              ))}
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (URL_RE.test(url))
                    setO((current) => {
                      const entries = effective(current, 'ban_allowurl') as readonly string[];
                      return entries.includes(url) ? current : { ...current, ban_allowurl: [...entries, url] };
                    });
                  setUrl('');
                }}
              >
                <Input
                  id="banip-allowurl"
                  value={url}
                  placeholder="https://"
                  className="font-mono text-xs"
                  aria-invalid={url !== '' && !URL_RE.test(url)}
                  onChange={(e) => {
                    setUrl(e.target.value.trim());
                  }}
                />
                <Button type="submit" variant="outline" disabled={!URL_RE.test(url)}>
                  {tr('Add')}
                </Button>
              </form>
            </div>
          </Field>
          <Field
            id="banip-only"
            label={tr('Allowlist only')}
            hint={tr('Only allow connections to and from addresses on this list. All other internet traffic is blocked.')}
          >
            <Switch
              id="banip-only"
              checked={only}
              onCheckedChange={(v) => {
                if (v) setConfirmOnly(true);
                else setO((current) => ({ ...current, ban_allowlistonly: '0' }));
              }}
            />
          </Field>
          {only && (
            <Field
              id="banip-monitorallowed"
              label={tr('Watch allowed addresses too')}
              hint={tr(
                'The log monitor can block individual addresses within an allowed range. Entries you add to the allowlist remain exempt.',
              )}
            >
              <Switch
                id="banip-monitorallowed"
                checked={effective(o, 'ban_monitorallowed') === '1'}
                onCheckedChange={(v) => {
                  setO((current) => ({ ...current, ban_monitorallowed: v ? '1' : '0' }));
                }}
              />
            </Field>
          )}
        </div>
        {Object.keys(changes).length > 0 && (
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="ghost"
              onClick={() => {
                setO(saved);
              }}
            >
              {tr('Discard')}
            </Button>
            <Button disabled={state.phase === 'applying'} onClick={save}>
              {state.phase === 'applying' && <LoaderCircleIcon className="animate-spin" />}
              {tr('Save & apply')}
            </Button>
          </div>
        )}
      </CardContent>
      <Dialog open={confirmOnly} onOpenChange={setConfirmOnly}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr('Block everything but the allowlist?')}</DialogTitle>
            <DialogDescription>
              {tr(
                'banIP will block unlisted addresses and suspend the WireGuard exception. If you connect remotely, add your address to the allowlist first.',
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                setConfirmOnly(false);
              }}
            >
              {tr('Cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setO((current) => ({ ...current, ban_allowlistonly: '1' }));
                setConfirmOnly(false);
              }}
            >
              {tr('Allowlist only')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export function ListsTab({ c, onSaved }: { c: BanipConfig; onSaved: () => void }): ReactElement {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <ListEditor list="allowlist" c={c} onSaved={onSaved} />
      <ListEditor list="blocklist" c={c} onSaved={onSaved} />
      <div className="xl:col-span-2">
        <AllowOptions c={c} onSaved={onSaved} />
      </div>
    </div>
  );
}
