import { tr, trNodes } from '@/lib/i18n';
import { RadioTowerIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type { Feature } from '@/features/types';
import { href } from '@/lib/router';

/** In place of a page only the main router needs, in access point mode (an old link or bookmark). */
export function RouterOnly({ feature }: { feature: Feature }): ReactElement {
  return (
    <>
      <PageHeader title={feature.title} description={feature.description} />
      <Alert variant="info">
        <RadioTowerIcon />
        <AlertTitle>{tr('Unavailable in access point mode')}</AlertTitle>
        <AlertDescription>
          <span>
            {trNodes(
              'Your main router controls this setting. To manage it here, switch MilkFlint to router mode on the {0} page.',
              <a href={href('mode')} className="font-medium text-foreground underline underline-offset-2">
                {tr('Operating Mode')}
              </a>,
            )}
          </span>
        </AlertDescription>
      </Alert>
    </>
  );
}
