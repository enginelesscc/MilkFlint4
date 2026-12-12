// All devices: every device the router knows of, opening on how many are
// online and how (Wi-Fi by band, or wired), then the list. A row opens the
// device's side sheet: rename it, reserve its address, and the way to block
// it or see its data usage. Polled every 5 s.
import { tr, trNodes } from '@/lib/i18n';
import { InfoIcon, SearchIcon, XIcon } from 'lucide-react';
import { type ReactElement, useCallback, useMemo, useState } from 'react';
import { ApplyStatus } from '@/components/apply-status';
import { PageHeader } from '@/components/layout/page-header';
import { Note } from '@/components/note';
import { FormSkeleton, LoadError } from '@/components/page-states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useApply } from '@/hooks/use-apply';
import { href } from '@/lib/router';
import { useRouterMode } from '@/lib/router-mode';
import { Answer, AnswerCell, Figure, GoLink } from '@/components/page-kit';
import { DeviceSheet } from './device-sheet';
import { DevicesList } from './devices-list';
import { type DeviceCounts, deviceCounts, matches } from './model';
import { useClients } from './use-clients';

const plural = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

function DevicesAnswer({ counts }: { counts: DeviceCounts }): ReactElement {
  const offline = counts.known - counts.online;
  return (
    <Answer columns={3}>
      <AnswerCell
        title={tr('Online now')}
        value={
          <>
            <Figure>{counts.online}</Figure>
            <span className="text-sm text-muted-foreground tabular">{trNodes('of {0} known', counts.known)}</span>
          </>
        }
      >
        {offline === 0
          ? counts.known === 0
            ? tr('No devices detected.')
            : tr('All known devices are online.')
          : `${plural(offline, tr('device is'), tr('devices are'))} offline.`}
      </AnswerCell>
      <AnswerCell
        title={tr('On Wi-Fi')}
        value={<Figure>{counts.wifi}</Figure>}
        action={<GoLink href={href('wifi')}>{tr('Wi-Fi networks')}</GoLink>}
      >
        {counts.bands.length === 0
          ? tr('No devices on Wi-Fi.')
          : counts.bands.map((b) => tr('{0} on {1}', String(b.count), b.band)).join(' · ')}
      </AnswerCell>
      <AnswerCell title={tr('Wired')} value={<Figure>{counts.wired}</Figure>}>
        {tr('Includes devices connected through a switch or a separate access point.')}
      </AnswerCell>
    </Answer>
  );
}

export function ClientsPage(): ReactElement {
  const { data, error, loading, refresh } = useClients();
  const { state, apply } = useApply(refresh);
  const mode = useRouterMode();
  const [editing, setEditing] = useState<string>();
  const [query, setQuery] = useState('');

  const shown = useMemo(() => (data?.devices ?? []).filter((d) => matches(d, query)), [data, query]);
  const counts = useMemo(() => (data === undefined ? undefined : deviceCounts(data.devices)), [data]);
  const editingDevice = data?.devices.find((d) => d.mac === editing);
  const close = useCallback(() => {
    setEditing(undefined);
  }, []);

  return (
    <>
      <PageHeader title={tr('All devices')} description={tr('Rename devices, reserve IP addresses and manage network access.')} />
      <div className="flex flex-col gap-4">
        <ApplyStatus state={state} />
        {error !== undefined && data === undefined ? (
          <LoadError error={error} retry={refresh} />
        ) : loading && data === undefined ? (
          <FormSkeleton />
        ) : (
          data !== undefined &&
          counts !== undefined && (
            <>
              <DevicesAnswer counts={counts} />
              <Note tone="info" icon={<InfoIcon />} title={tr('First seen and live speed')}>
                {tr(
                  'The router clears a device’s first-seen date after 30 days offline. Live speeds are calculated from Wi-Fi traffic counters and are unavailable for wired devices.',
                )}
              </Note>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                <h2 className="text-base font-semibold">
                  {tr('Devices')}{' '}
                  <span className="text-sm font-normal text-muted-foreground tabular">
                    {query.trim() === ''
                      ? `· ${String(data.devices.length)}`
                      : tr('· {0} of {1}', String(shown.length), String(data.devices.length))}
                  </span>
                </h2>
                <div className="relative w-full sm:w-72">
                  <SearchIcon
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    aria-label={tr('Search devices')}
                    placeholder={tr('Search name, IP or MAC')}
                    value={query}
                    className="pl-9"
                    onChange={(e) => {
                      setQuery(e.target.value);
                    }}
                  />
                </div>
              </div>
              {shown.length > 0 ? (
                <DevicesList devices={shown} busy={state.phase === 'applying'} onEdit={setEditing} />
              ) : (
                <Card className="items-start gap-3 px-5 py-6 text-sm">
                  {query.trim() === '' ? (
                    <>
                      <p className="text-muted-foreground">
                        {tr('Devices appear here when they connect over Wi-Fi or Ethernet.')}
                      </p>
                      <GoLink href={href('wifi')}>{tr('Wi-Fi networks')}</GoLink>
                    </>
                  ) : (
                    <>
                      <p className="text-muted-foreground">{trNodes('No device matches “{0}”.', query.trim())}</p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setQuery('');
                        }}
                      >
                        <XIcon /> {tr('Clear the search')}
                      </Button>
                    </>
                  )}
                </Card>
              )}
            </>
          )
        )}
      </div>
      {editingDevice !== undefined && data !== undefined && (
        <DeviceSheet
          device={editingDevice}
          data={data}
          links={mode !== 'ap'}
          onClose={close}
          onSave={(changes) => {
            close();
            void apply(changes);
          }}
        />
      )}
    </>
  );
}
