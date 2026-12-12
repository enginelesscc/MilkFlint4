import { tr, trNodes } from '@/lib/i18n';
import { LoaderCircleIcon, ShieldAlertIcon, WrenchIcon } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { usePoll } from '@/hooks/use-poll';
import { errorMessage } from '@/lib/utils';
import { getAdGuardStatusShared, repairAdGuard } from './api';
import { needsAttention } from './model';

/**
 * The Dashboard's warning while AdGuard Home is on but lookups go round it
 * (it isn't answering: devices get unfiltered DNS) or fail until it's back,
 * or while a setting
 * changed in its own web interface breaks the DNS chain, with "Put back".
 * Nothing otherwise, nor where there's no AdGuard Home.
 */
export function AdGuardHomeNote(): ReactElement | null {
  // a firmware without it answers "not found": then nothing, quietly
  const { data, refresh } = usePoll(() => getAdGuardStatusShared().catch(() => undefined), 15000);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const { fallback, blocking, broken } = needsAttention(data);
  if (!fallback && !blocking && broken.length === 0) return null;
  const down = data?.reason === 'stopped' ? tr('has stopped') : tr('isn’t answering');
  return (
    <Alert variant="warning">
      <ShieldAlertIcon />
      <AlertTitle>
        {blocking
          ? tr('AdGuard Home is down: lookups fail')
          : fallback
            ? tr('AdGuard Home isn’t filtering')
            : tr('AdGuard Home’s settings break the DNS chain')}
      </AlertTitle>
      <AlertDescription>
        {blocking
          ? tr('It {0}: your devices’ lookups fail until it’s back, so nothing gets through unfiltered.', down)
          : fallback
            ? tr('It {0}: your devices get answers from the router itself, unfiltered, until it does again.', down)
            : broken.map((b) => b.what).join(' ')}
        {failed !== undefined && <span className="text-destructive">{failed}</span>}
        <div className="mt-2 flex flex-wrap gap-2">
          {broken.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                setFailed(undefined);
                repairAdGuard().then(
                  () => {
                    setBusy(false);
                    refresh();
                  },
                  (err: unknown) => {
                    setBusy(false);
                    setFailed(errorMessage(err));
                  },
                );
              }}
            >
              {trNodes('{0} Put back', busy ? <LoaderCircleIcon className="animate-spin" /> : <WrenchIcon />)}
            </Button>
          )}
          <Button size="sm" variant="outline" asChild>
            <a href="#/adguardhome">{tr('AdGuard Home page')}</a>
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
