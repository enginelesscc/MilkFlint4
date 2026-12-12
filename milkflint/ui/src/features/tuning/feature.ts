// Preserve old bookmarks without offering settings removed in 2.0.
import { feature as logs } from '../logs/feature';
import type { Feature } from '../types';

export const feature = {
  ...logs,
  id: 'tuning',
  inMenu: false,
} satisfies Feature;
