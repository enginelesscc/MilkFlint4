// Shared Updates card for packages that ship inside MilkFlint4 firmware
// images (AdGuard Home, banIP) until this tree has its own apk feed. Shows
// the installed version from ubus and points at GitHub releases — never a
// Check/Install against a missing or foreign feed.
import { tr, trNodes } from '@/lib/i18n';
import { ArrowUpCircleIcon, ExternalLinkIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { CardHeading, InfoRow } from '@/components/card-heading';
import { explain } from '@/components/explain';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FIRMWARE_RELEASES, versionLabel } from '@/lib/apk-version';
import { href } from '@/lib/router';

const link = 'link font-medium underline-offset-4';

export function PackageUpdatesCard({
  title,
  packageLabel,
  apkName,
  version,
}: {
  /** Card title; default "Package updates" (banIP’s Protection tab already has list “Updates”). */
  title?: string;
  /** Human name in the tip copy, e.g. "AdGuard Home" or "banIP". */
  packageLabel: string;
  /** apk package name as in the database (adguardhome, banip). */
  apkName: string;
  /** Installed version from ubus status, when the package is present. */
  version: string | null | undefined;
}): ReactElement {
  const label = versionLabel(version);
  const known = version !== null && version !== undefined && version !== '';
  return (
    <Card>
      <CardHeading
        title={title ?? tr('Package updates')}
        description={tr('Update {0} by installing a MilkFlint4 firmware release that includes the newer package.', packageLabel)}
      />
      <CardContent className="flex flex-col gap-3">
        <Field
          id={`pkg-updates-${apkName}`}
          label={tr('Installed')}
          {...explain(
            tr('Installed version of {0} from the router’s package database.', apkName),
            [],
            <>
              <p>
                {trNodes(
                  'To update {0}, use a MilkFlint4 firmware image. Installing a generic package from OpenWrt may replace changes made for this router.',
                  packageLabel,
                )}
              </p>
            </>,
          )}
        >
          <p className="text-sm font-medium tabular">{known ? label : tr('unknown')}</p>
        </Field>
        <div className="divide-y border-t">
          <InfoRow label={tr('Package')}>
            <span className="font-mono text-xs">{apkName}</span>
          </InfoRow>
          <InfoRow label={tr('How to update')}>{tr('MilkFlint4 release image')}</InfoRow>
        </div>
        <p className="max-w-prose text-sm text-muted-foreground">
          {trNodes(
            'Before upgrading, back up your {0} settings. Open the {1} page to install the firmware image.',
            packageLabel,
            <a href={href('upgrade')} className={link}>
              {tr('Upgrade')}
            </a>,
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <a href={FIRMWARE_RELEASES} target="_blank" rel="noreferrer">
              {tr('GitHub releases')} <ExternalLinkIcon />
            </a>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <a href={href('upgrade')}>
              <ArrowUpCircleIcon /> {tr('Upgrade firmware')}
            </a>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
