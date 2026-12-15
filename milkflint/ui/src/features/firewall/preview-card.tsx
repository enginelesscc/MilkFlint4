import { tr } from '@/lib/i18n';
import { ShieldAlertIcon, ShieldCheckIcon, ShieldIcon, TriangleAlertIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import type { ForwardChangePreviewData, RuleChangePreviewData } from './preview';

function exposureBadge(exposure: 'none' | 'scoped' | 'high', label: string): ReactElement {
  const variant = exposure === 'high' ? 'destructive' : exposure === 'scoped' ? 'warning' : 'success';
  return (
    <Badge variant={variant} role="status" aria-label={label}>
      {label}
    </Badge>
  );
}

export function RuleChangePreview({ preview }: { preview: RuleChangePreviewData }): ReactElement {
  const Icon = preview.exposure === 'high' ? ShieldAlertIcon : preview.actionTone === 'block' ? ShieldCheckIcon : ShieldIcon;

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-4" role="region" aria-label={tr('Change preview')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 text-primary" />
          <span>{tr('Change preview')}</span>
        </div>
        {exposureBadge(preview.exposure, preview.exposureLabel)}
      </div>

      <p className="text-sm text-foreground">{preview.sentence}</p>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-3 text-xs sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">{tr('Source')}</dt>
          <dd className="mt-0.5 font-medium text-foreground">{preview.sourceLabel}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{tr('Destination')}</dt>
          <dd className="mt-0.5 font-medium text-foreground">{preview.destinationLabel}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{tr('Protocols')}</dt>
          <dd className="mt-0.5 font-mono text-foreground">{preview.protocolLabel}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{tr('Affected ports')}</dt>
          <dd className="mt-0.5 font-mono break-all text-foreground">{preview.portsLabel}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{tr('Source filter')}</dt>
          <dd className="mt-0.5 font-mono break-all text-foreground">{preview.sourceFilterLabel}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{tr('IP family')}</dt>
          <dd className="mt-0.5 text-foreground">{preview.familyLabel}</dd>
        </div>
      </dl>

      {preview.changes.length > 0 && (
        <div className="border-t pt-2.5">
          <p className="text-xs font-medium text-muted-foreground">{tr('Before saving')}</p>
          <ul className="mt-1 flex flex-col gap-0.5 font-mono text-xs text-foreground">
            {preview.changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}

      {preview.warnings.map((w) => (
        <Alert key={w.title} variant={w.severity === 'destructive' ? 'destructive' : 'warning'}>
          <TriangleAlertIcon />
          <AlertTitle>{w.title}</AlertTitle>
          <AlertDescription>{w.detail}</AlertDescription>
        </Alert>
      ))}
    </div>
  );
}

export function ForwardChangePreview({ preview }: { preview: ForwardChangePreviewData }): ReactElement {
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-4" role="region" aria-label={tr('Change preview')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          {preview.exposure === 'high' ? (
            <ShieldAlertIcon className="size-4 text-destructive" />
          ) : (
            <ShieldIcon className="size-4 text-primary" />
          )}
          <span>{preview.headline}</span>
        </div>
        {exposureBadge(preview.exposure, preview.exposureLabel)}
      </div>
      <p className="text-sm text-foreground">{preview.sentence}</p>
      {preview.warnings.map((w) => (
        <Alert key={w.title} variant={w.severity === 'destructive' ? 'destructive' : 'warning'}>
          <TriangleAlertIcon />
          <AlertTitle>{w.title}</AlertTitle>
          <AlertDescription>{w.detail}</AlertDescription>
        </Alert>
      ))}
    </div>
  );
}
