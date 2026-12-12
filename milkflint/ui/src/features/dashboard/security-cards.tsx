// banIP and AdGuard Home on Home: what each is doing, and what it blocked.
// Each reads its own status, only while it's on Home, every 30 s (the same
// call as the notes above the grid).
import { tr } from '@/lib/i18n';
import type { ReactElement } from 'react';
import { Sparkline } from '@/components/charts/sparkline';
import { usePoll } from '@/hooks/use-poll';
import { formatNumber } from '@/lib/format';
import { href } from '@/lib/router';
import { getAdGuardStatusShared } from '../adguardhome/api';
import { blockedShare, describeState as adguardState } from '../adguardhome/model';
import { getStatusShared } from '../banip/api';
import { describeState as banipState } from '../banip/model';
import type { Tone } from './model';
import { OffNote, StateBadge, Widget, WidgetLink } from './widget';

const STATUS_MS = 30_000;

/** The features' quiet tone is a state that's off here. */
const tone = (t: Tone | 'muted'): Tone | 'off' => (t === 'muted' ? 'off' : t);

/** A big figure with its label above and a line below. */
function Headline({ label, value, note }: { label: string; value: string; note?: string | undefined }): ReactElement {
  return (
    <div className="flex flex-col px-5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-3xl font-semibold tracking-tight tabular">{value}</span>
      {note !== undefined && (
        // one narrow column: a size down, so it keeps to a line
        <span data-fit className="text-sm text-muted-foreground tabular narrow:text-xs">
          {note}
        </span>
      )}
    </div>
  );
}

export function BanipCard(): ReactElement {
  // a firmware without it answers "not found"
  const { data, error } = usePoll(getStatusShared, STATUS_MS);
  const link = <WidgetLink href={href('banip')}>banIP</WidgetLink>;
  if (data === undefined) {
    return (
      <Widget aside={error === undefined ? undefined : link}>
        <OffNote action={null}>{error === undefined ? tr('Reading banIP’s state…') : tr('banIP didn’t answer.')}</OffNote>
      </Widget>
    );
  }
  const words = banipState(data);
  if (!data.installed || data.enabled !== true || data.state === 'off' || data.state === 'ap') {
    return (
      <Widget aside={<StateBadge tone={tone(words.tone)}>{words.label}</StateBadge>}>
        <OffNote action={data.state === 'ap' ? null : <WidgetLink href={href('banip')}>{tr('Turn on banIP')}</WidgetLink>}>
          {data.state === 'ap'
            ? tr('In access point mode the main router faces the internet.')
            : tr('Blocks addresses on lists of known attackers, coming in and going out.')}
        </OffNote>
      </Widget>
    );
  }
  const drops = data.drops;
  const series = drops === undefined ? [] : drops.source === 'log' ? drops.logged : drops.counted;
  const end = drops?.end ?? undefined;
  return (
    <Widget
      aside={
        <>
          <StateBadge tone={tone(words.tone)}>{words.label}</StateBadge>
          {link}
        </>
      }
    >
      <Headline
        label={tr('Addresses on its lists')}
        value={data.elements === null || data.elements === undefined ? '—' : formatNumber(data.elements)}
        note={drops === undefined ? undefined : tr('{0} blocked in the last hour', formatNumber(drops.hour))}
      />
      {series.length > 1 && drops !== undefined && (
        // what it blocked, step by step: takes the rest of the widget's height
        <Sparkline
          values={series}
          max={Math.max(1, ...series) * 1.2}
          slots={series.length}
          color="var(--chart-1)"
          label={tr('Blocked')}
          format={(n) => tr('{0} blocked', formatNumber(Math.round(n)))}
          timeOf={end === undefined ? undefined : (slot) => end - (series.length - 1 - slot) * drops.step}
          className="-mb-5 h-auto min-h-10 flex-1 [&>svg]:absolute [&>svg]:inset-0 [&>svg]:rounded-b-[calc(var(--mf-radius-xl)-1px)]"
        />
      )}
    </Widget>
  );
}

export function AdGuardCard(): ReactElement {
  const { data, error } = usePoll(getAdGuardStatusShared, STATUS_MS);
  const link = <WidgetLink href={href('adguardhome')}>AdGuard Home</WidgetLink>;
  if (data === undefined) {
    return (
      <Widget aside={error === undefined ? undefined : link}>
        <OffNote action={null}>
          {error === undefined ? tr('Reading AdGuard Home’s state…') : tr('AdGuard Home didn’t answer.')}
        </OffNote>
      </Widget>
    );
  }
  const words = adguardState(data);
  if (!data.installed || data.enabled !== true || data.mode === 'ap') {
    return (
      <Widget aside={<StateBadge tone={tone(words.tone)}>{words.label}</StateBadge>}>
        <OffNote
          action={data.mode === 'ap' ? null : <WidgetLink href={href('adguardhome')}>{tr('Turn on AdGuard Home')}</WidgetLink>}
        >
          {data.mode === 'ap'
            ? tr('In access point mode the main router answers your devices’ lookups.')
            : tr('Blocks ads and trackers for every device, by their lookups.')}
        </OffNote>
      </Widget>
    );
  }
  const stats = data.stats;
  const share = blockedShare(stats);
  return (
    <Widget
      aside={
        <>
          <StateBadge tone={tone(words.tone)}>{words.label}</StateBadge>
          {link}
        </>
      }
    >
      <Headline
        label={tr('Lookups blocked')}
        value={share ?? '—'}
        note={
          stats === null || stats === undefined
            ? tr('No lookups counted yet')
            : tr('{0} of {1} in {2} h', formatNumber(stats.blocked), formatNumber(stats.queries), String(stats.hours))
        }
      />
      {stats?.avg_ms !== null && stats?.avg_ms !== undefined && (
        <p data-fit className="mt-auto px-5 text-sm text-muted-foreground tabular">
          {/* one line in one column */}
          {tr('Average answer {0} ms', formatNumber(stats.avg_ms, stats.avg_ms < 10 ? 1 : 0))}
        </p>
      )}
    </Widget>
  );
}
