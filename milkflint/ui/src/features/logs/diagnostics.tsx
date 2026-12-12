import { tr } from '@/lib/i18n';
import type { ReactElement } from 'react';
import { CardHeading } from '@/components/card-heading';
import { Field } from '@/components/field';
import { Card, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import type { LogSettings } from './api';
import { explain } from '@/components/explain';

type Diagnostic = 'counters' | 'snapshot' | 'kfence';

const rows: { key: Diagnostic; option: string; label: string; text: string }[] = [
  {
    key: 'counters',
    option: 'debug_counters',
    get label(): string {
      return tr('Debug counters');
    },
    get text(): string {
      return tr(
        'Record CPU load, queue statistics and packet counts at the selected interval. The debug log also includes memory use and service restarts once a minute.',
      );
    },
  },
  {
    key: 'snapshot',
    option: 'debug_snapshot',
    get label(): string {
      return tr('Snapshot on connection loss');
    },
    get text(): string {
      return tr(
        'Capture queue statistics, CPU activity and recent kernel messages when the internet or DNS becomes unreachable, or when Wi-Fi stops transmitting to a device. Limited to one snapshot per minute.',
      );
    },
  },
  {
    key: 'kfence',
    option: 'kfence',
    get label(): string {
      return tr('Memory error checker (KFENCE)');
    },
    get text(): string {
      return tr(
        'Check a sample of kernel memory allocations for errors. Reports appear under Crashes. You can turn this off without restarting the router.',
      );
    },
  },
];

export function DiagnosticsCard({
  form,
  set,
  kfenceAvailable = false,
}: {
  form: LogSettings;
  kfenceAvailable?: boolean;
  set: (key: Diagnostic, value: boolean) => void;
}): ReactElement {
  const available = rows.filter((r) => r.key !== 'kfence' || kfenceAvailable);
  return (
    <Card id="diagnostics" className="scroll-mt-6">
      <CardHeading
        title={tr('Diagnostics')}
        description={tr(
          'Use these tools to investigate connection drops and crashes. Turn them off when you finish to reduce CPU and storage use.',
        )}
      />
      <CardContent className="grid divide-y lg:grid-cols-3 lg:gap-x-8 lg:divide-y-0">
        {available.map((r) => (
          <Field key={r.key} id={`diag-${r.key}`} label={r.label} {...explain(r.text, [`milkflint.logs.${r.option}`])}>
            <Switch
              id={`diag-${r.key}`}
              checked={form[r.key]}
              onCheckedChange={(v) => {
                set(r.key, v);
              }}
            />
          </Field>
        ))}
      </CardContent>
    </Card>
  );
}
