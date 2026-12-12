import { CalendarClockIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'schedules',
  title: 'Scheduled tasks',
  description: 'Schedule restarts, Wi-Fi changes, display settings or custom commands.',
  icon: CalendarClockIcon,
  group: 'system',
  order: 50,
  page: lazyPage(
    () => import('./page'),
    (m) => m.SchedulesPage,
  ),
} satisfies Feature;
