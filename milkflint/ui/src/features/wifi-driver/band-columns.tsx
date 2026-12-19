// Show the bands side by side when there is room. Each column has a
// separate heading so labels still identify the right band when stacked.
import { tr, trNodes } from '@/lib/i18n';
import type { ReactElement, ReactNode } from 'react';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';
import { bandLabel, type RadioForm } from '../wifi/model';

export function BandColumns({
  topic,
  forms,
  children,
}: {
  /** For the headings' ids: unique on the page */
  topic: string;
  forms: readonly RadioForm[];
  children: (f: RadioForm) => ReactNode;
}): ReactElement {
  return (
    <div className="@container">
      <div
        className={cn(
          'grid gap-x-8 gap-y-4',
          forms.length > 1 && '@min-[44rem]:grid-cols-2',
          forms.length > 2 && '@min-[72rem]:grid-cols-3',
        )}
      >
        {forms.map((f) => (
          <section key={f.radio} aria-labelledby={`${f.radio}-${topic}-band`} className="flex min-w-0 flex-col">
            <h3 id={`${f.radio}-${topic}-band`} className="border-b pb-2 text-sm font-semibold">
              {bandLabel(f.band)}
            </h3>
            <div className="divide-y">{children(f)}</div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Where a band can't have the setting, and what to do about it. */
export function NotHere({ children }: { children: ReactNode }): ReactElement {
  return <p className="py-3.5 text-sm text-muted-foreground">{children}</p>;
}

/** The band's Wi-Fi mode is older than Wi-Fi 6, which the setting needs. */
export function NeedsWifi6(): ReactElement {
  return (
    <NotHere>
      {trNodes(
        'Needs Wi-Fi 6: this band runs an older Wi-Fi mode. {0}.',
        <a href={href('wifi')} className="font-medium link">
          {tr('Change it on Networks & radios')}
        </a>,
      )}
    </NotHere>
  );
}

/** The band has no access point of its own for a network setting to go on. */
export function NoNetwork(): ReactElement {
  return (
    <NotHere>
      {trNodes(
        'No separate network is configured on this band. {0}.',
        <a href={href('wifi')} className="font-medium link">
          {tr('Set it up in Networks & radios')}
        </a>,
      )}
    </NotHere>
  );
}

/** The part of a card that shows what's happening now, under its settings, after a hairline. */
export function NowSection({ id, title, children }: { id: string; title: string; children: ReactNode }): ReactElement {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 border-t pt-4">
      <h3 id={id} className="text-sm font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}
