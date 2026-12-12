import { ArchiveRestoreIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'backup-reset',
  title: 'Backup & reset',
  description: 'Back up your settings, restart the router or restore factory defaults.',
  icon: ArchiveRestoreIcon,
  group: 'system',
  order: 30,
  page: lazyPage(
    () => import('./page'),
    (m) => m.BackupResetPage,
  ),
} satisfies Feature;
