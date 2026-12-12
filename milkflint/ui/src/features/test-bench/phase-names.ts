// Each kind of phase's name, for text (phases.ts adds its look).
import { tr } from '@/lib/i18n';
import type { Phase, PhaseKind } from './api';

export const phaseNames: Record<PhaseKind, string> = {
  get idle(): string {
    return tr('Idle');
  },
  wan_down: 'Download',
  wan_up: 'Upload',
  get wan_both(): string {
    return tr('Both ways');
  },
  get connect(): string {
    return tr('Connect');
  },
  get d2d(): string {
    return tr('Device to device');
  },
  get dns(): string {
    return tr('DNS and pages');
  },
  get household(): string {
    return tr('Busy household');
  },
  get cooldown(): string {
    return tr('Settle');
  },
};

export const phaseName = (p: Pick<Phase, 'kind' | 'label'>): string => p.label ?? phaseNames[p.kind];
