import { locale, tr, trNodes } from '@/lib/i18n';
import type { ReactElement, ReactNode } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { percentile } from './analysis';
import type { RunSettings } from './api';
import { LinkLine } from './member-card';
import { clockText } from './phases';
import { type RunData, reportRun } from './run-data';
import { memberTiming, phasesReached } from './timing';
import { agentText, parseAgent } from './ua';

const signedMs = (v: number | undefined): string =>
  v === undefined ? '—' : `${v >= 0 ? '+' : '−'}${formatNumber(Math.abs(v), Math.abs(v) < 10 ? 1 : 0)} ms`;

/** Each device: how it was connected, the phases it started, how close to time, and how far its clock could be off. A table on a wide screen, stacked on a narrower one. */
export function TimingTable({ data }: { data: RunData }): ReactElement {
  const reached = phasesReached(reportRun(data), data.meta.schedule.phases);
  const rows = data.meta.members.map((m) => {
    const recs = data.records.get(m.id) ?? [];
    const t = recs.length === 0 ? undefined : memberTiming(recs, reached);
    const notes = [
      t === undefined ? tr('sent nothing') : undefined,
      t?.hidden === true ? tr('page hidden') : undefined,
      t?.lost === true ? tr('lost the router') : undefined,
    ].filter((x) => x !== undefined);
    return {
      m,
      notes,
      phases: (
        <span className={cn(t !== undefined && t.marked < t.phases && 'text-warning')}>
          {t === undefined ? '—' : `${String(t.marked)} / ${String(t.phases)}`}
        </span>
      ),
      typical: signedMs(t?.skewMedian),
      worst: signedMs(t?.skewWorst),
      clock: t?.uncertainty === undefined ? '—' : `±${formatNumber(t.uncertainty, 1)} ms`,
    };
  });
  const who = (r: (typeof rows)[number]): ReactElement => (
    <>
      <div className="font-medium">{r.m.name}</div>
      <div className="text-xs text-muted-foreground">{agentText(parseAgent(r.m.ua))}</div>
      {r.notes.length > 0 && <div className="text-xs text-warning">{r.notes.join(' · ')}</div>}
    </>
  );
  return (
    <>
      <div className="hidden lg:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tr('Device')}</TableHead>
              <TableHead>{tr('Connected')}</TableHead>
              <TableHead className="text-right">{tr('Phases')}</TableHead>
              <TableHead className="text-right">{tr('Start, typical')}</TableHead>
              <TableHead className="text-right">{tr('Start, worst')}</TableHead>
              <TableHead className="text-right">{tr('Clock')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.m.id}>
                <TableCell className="whitespace-normal">{who(r)}</TableCell>
                <TableCell className="text-xs whitespace-normal">
                  <LinkLine link={r.m.link} />
                </TableCell>
                <TableCell className="text-right tabular">{r.phases}</TableCell>
                <TableCell className="text-right tabular">{r.typical}</TableCell>
                <TableCell className="text-right tabular">{r.worst}</TableCell>
                <TableCell className="text-right tabular">{r.clock}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="divide-y border-y lg:hidden">
        {rows.map((r) => (
          <li key={r.m.id} className="flex flex-col gap-2 px-3 py-3 text-sm">
            <div>{who(r)}</div>
            <div className="text-xs">
              <LinkLine link={r.m.link} />
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              <Item label={tr('Phases started')}>{r.phases}</Item>
              <Item label={tr('Clock')}>{r.clock}</Item>
              <Item label={tr('Start, typical')}>{r.typical}</Item>
              <Item label={tr('Start, worst')}>{r.worst}</Item>
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words tabular">{children}</dd>
    </div>
  );
}

const pct = (share: number): string => `${formatNumber(share * 100, share < 0.1 ? 1 : 0)}%`;
const onOff = (v: string | null | undefined): string => (v === '1' ? tr('on') : tr('off'));

function sqmText(s: RunSettings): string {
  const q = s.sqm.find((x) => x.enabled === '1');
  if (q === undefined) return tr('Off');
  const rate = (kbit: number | null | undefined): string =>
    kbit === null || kbit === undefined || kbit <= 0
      ? tr('not shaped')
      : `${formatNumber(kbit / 1000, kbit < 10000 ? 1 : 0)} Mbit/s`;
  const how = [q.qdisc, q.script, q.use_mq === '1' ? tr('one queue per CPU') : undefined]
    .filter((x) => x !== undefined && x !== null && x !== '')
    .join(', ');
  return tr('Download {0}, upload {1}{2}', rate(q.download), rate(q.upload), how === '' ? '' : ` (${how})`);
}

const bands: Record<string, string> = { '2g': '2.4 GHz', '5g': '5 GHz', '6g': '6 GHz', '60g': '60 GHz' };

function wifiText(s: RunSettings): string {
  if (s.wifi.length === 0) return tr('None');
  return s.wifi
    .map((r) => {
      const parts = [
        r.band === undefined || r.band === null ? r.radio : (bands[r.band] ?? r.band),
        r.channel === undefined || r.channel === null ? undefined : tr('channel {0}', String(r.channel)),
        r.htmode,
      ];
      return `${parts.filter((x) => x !== undefined && x !== null && x !== '').join(' ')}${r.disabled === '1' ? ' (off)' : ''}`;
    })
    .join(' · ');
}

/** What the run was: its plan, when and by whom, the devices, the router and its settings, and what the bench cost it. */
export function RunInfo({ data }: { data: RunData }): ReactElement {
  const m = data.meta;
  const s = m.settings;
  const self = data.router.flatMap((l) => (l.self === undefined ? [] : [l.self.reduce((a, b) => a + b, 0)]));
  const cost = data.router.flatMap((l) => (l.cost_ms === undefined ? [] : [l.cost_ms])).sort((a, b) => a - b);
  const scans = data.router.flatMap((l) => (l.ct_scan?.ms === undefined ? [] : [l.ct_scan.ms])).sort((a, b) => a - b);
  const started = new Date(m.created_wall * 1000);
  const ended = data.end;
  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-sm font-semibold">{tr('About the run')}</h3>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        <Item label="Plan">
          {trNodes(
            '{0} · {1} phases, {2}{3}',
            m.schedule.name ?? tr('Run'),
            String(m.schedule.phases.length),
            clockText(m.schedule.length),
            m.schedule.dry ? ' · rehearsal' : '',
          )}
        </Item>
        <Item label={tr('Started')}>
          {started.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
          {m.coordinator !== null && m.coordinator !== undefined && ' ' + tr('by {0}', m.coordinator)}
        </Item>
        <Item label={tr('Ended')}>
          {ended === null
            ? tr('Not recorded')
            : ended.reason === 'completed'
              ? tr('On schedule, after {0}', clockText(ended.at - m.t0))
              : tr('Early, after {0}: {1}', clockText(Math.max(0, ended.at - m.t0)), ended.reason)}
        </Item>
        <Item label="Router">
          {s.model === null && s.firmware === null
            ? '—'
            : [s.model, s.firmware].filter((x) => x !== undefined && x !== null).join(' · ')}
        </Item>
        <Item label="Smart Queue">{sqmText(s)}</Item>
        <Item label={tr('Flow offloading')}>
          {s.firewall.flow_offloading === '1'
            ? tr(
                'On{0}; for bridged traffic {1}',
                s.firewall.flow_offloading_hw === '1' ? tr(', in hardware too') : '',
                onOff(s.firewall.flow_offloading_bridge),
              )
            : tr('Off')}
        </Item>
        <Item label={tr('Wi-Fi')}>{wifiText(s)}</Item>
        <Item label="DNS">
          {data.dns.upstream === 'dnsproxy'
            ? tr('Encrypted: dnsmasq passes lookups to dnsproxy')
            : data.dns.upstream === 'server'
              ? tr('Plain: dnsmasq passes lookups to its server')
              : '—'}
          {s.dns !== undefined && s.dns !== null && (
            <span className="block text-xs text-muted-foreground">{trNodes('DNS page’s mode: {0}', s.dns)}</span>
          )}
        </Item>
        <Item label={tr('The bench’s own cost')}>
          {self.length === 0
            ? '—'
            : tr(
                '{0} of a core on average, {1} at most',
                pct(self.reduce((a, b) => a + b, 0) / self.length),
                pct(Math.max(...self)),
              )}
          {cost.length > 0 && (
            <span className="block text-xs text-muted-foreground">
              {trNodes(
                'a sample took {0} ms typically{1}',
                formatNumber(percentile(cost, 0.5) ?? 0, 1),
                scans.length > 0 && tr(', a connection scan {0} ms', formatNumber(percentile(scans, 0.5) ?? 0, 1)),
              )}
            </span>
          )}
        </Item>
      </dl>
      <TimingTable data={data} />
    </section>
  );
}
