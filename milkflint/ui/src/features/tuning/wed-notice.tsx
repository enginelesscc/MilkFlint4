// A saved WED preference can still stop SQM from starting a queue.
import { tr } from '@/lib/i18n';
import { ZapIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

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
      <AlertTitle>{turningOff ? tr('Saving clears the old WED setting') : title}</AlertTitle>
      <AlertDescription>
        <span>
          {children} {turningOff && tr('Any queues paused by that setting will resume.')}
        </span>
      </AlertDescription>
    </Alert>
  );
}
