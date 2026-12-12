import { tr } from '@/lib/i18n';
import { PaletteIcon } from 'lucide-react';
import { lazyPage } from '../lazy-page';
import type { Feature } from '../types';

export const feature = {
  id: 'themes',
  get title(): string {
    return tr('Themes');
  },
  get description(): string {
    return tr('Choose a theme or save your own colour scheme.');
  },
  icon: PaletteIcon,
  group: 'system',
  order: 70,
  page: lazyPage(
    () => import('./page'),
    (m) => m.ThemesPage,
  ),
} satisfies Feature;
