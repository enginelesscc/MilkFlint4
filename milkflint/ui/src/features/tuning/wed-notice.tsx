// What the pages whose settings hardware offloading with Wireless Ethernet
// Dispatch (./wed.ts) turns off or passes by show while it's on (./use-wed.ts
// tells them, and gives them what turns it off again with their own save).
import { tr } from '@/lib/i18n';
import { ZapIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

/**
 * The notice a page shows while WED is on: what it did to this page's
 * settings, with the way back. turningOff: the page's unsaved changes turn
 * WED off when they're saved.
 */
export function WedNotice({
  title,
  children,
  turningOff = false,
}: {
  title: string;
  children: ReactNode;
  turningOff?: boolean;
}): ReactElement {
  return (
    <Alert variant={turningOff ? 'warning' : 'info'}>
      <ZapIcon />
      <AlertTitle>{turningOff ? tr('Saving turns hardware offloading (WED) off') : title}</AlertTitle>
      <AlertDescription>
        <span>
          {children} {turningOff && tr('The previous settings will be restored. Restart the router to finish disabling WED.')}
        </span>
      </AlertDescription>
    </Alert>
  );
}
