// Preserve old bookmarks without offering settings removed in 2.0.
import { feature as logs } from '../logs/feature';
import type { Feature } from '../types';

export const feature = {
  ...logs,
  get title(): string {
    return logs.title;
  },
  get description(): string {
    return logs.description;
  },
  id: 'tuning',
  inMenu: false,
} satisfies Feature;
