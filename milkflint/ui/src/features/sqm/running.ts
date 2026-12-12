// Whether CAKE runs as the Smart Queue page saved it: tc's qdiscs
// (milkflint.sqm_status) against the internet's queue. sqm-scripts reports a
// start as done even when tc refused a CAKE (downloads then pass unshaped),
// and a save it didn't pick up leaves the old CAKE running, so the page
// compares, per direction: a CAKE where there should be one and none where
// there shouldn't, its kind (one CAKE or multi-queue) and its speed.
import { tr } from '@/lib/i18n';
import type { CakeQdisc } from '@/lib/api/stats';
import { bool, type Section, str } from '@/lib/api/uci';
import { formatBitrate } from '@/lib/format';
import { words } from './gso';

/** sqm-scripts' name for a device's download ifb */
export function ifbOf(device: string): string {
  return `ifb4${device}`.slice(0, 15);
}

/** A device's CAKE: a plain one at its root, or multi-queue CAKE's root. */
function rootCake(qdiscs: readonly CakeQdisc[], device: string): CakeQdisc | undefined {
  return qdiscs.find((q) => q.dev === device && (q.kind === 'cake_mq' || q.parent === undefined));
}

const kindName = (kind: CakeQdisc['kind']): string => (kind === 'cake_mq' ? tr('multi-queue CAKE') : tr('one CAKE'));

/**
 * What's not as saved, as sentences; none when it all is. A queue without
 * an interface isn't started by sqm, so nothing is expected of it.
 */
export function shapingProblems(queue: Section | undefined, qdiscs: readonly CakeQdisc[]): string[] {
  const device = str(queue, 'interface');
  if (queue === undefined || device === undefined) return [];
  const on = bool(queue, 'enabled');
  const useMq = bool(queue, 'use_mq');
  const egress = str(queue, 'use_mq_egress');
  const directions = [
    {
      name: 'Downloads',
      dev: ifbOf(device),
      kbit: Number(str(queue, 'download') ?? '0'),
      // sqm makes the ifb with a queue per CPU for multi-queue
      kind: useMq ? 'cake_mq' : 'cake',
      // autorate-ingress: CAKE sets its own speed
      autorate: words(str(queue, 'iqdisc_opts')).includes('autorate-ingress'),
    },
    {
      name: 'Uploads',
      dev: device,
      kbit: Number(str(queue, 'upload') ?? '0'),
      // multi-queue only where the device sends on several queues (pppoe-wan has one): either then
      kind: (egress === undefined ? useMq : egress === '1') ? undefined : 'cake',
      autorate: false,
    },
  ] as const;

  const problems: string[] = [];
  for (const d of directions) {
    // sqm shapes a direction whose speed isn't 0
    const want = on && Number.isFinite(d.kbit) && d.kbit > 0;
    const cake = rootCake(qdiscs, d.dev);
    if (want && cake === undefined) {
      problems.push(tr('{0} aren’t shaped: there’s no CAKE on {1}.', d.name, d.dev));
    } else if (!want && cake !== undefined) {
      problems.push(
        tr(
          'CAKE still shapes {0} on {1}, though {2}.',
          d.name.toLowerCase(),
          d.dev,
          on ? tr('their speed is 0') : tr('Smart Queue is off'),
        ),
      );
    } else if (cake !== undefined) {
      if (d.kind !== undefined && cake.kind !== d.kind)
        problems.push(tr('{0} run {1}, not {2} as saved.', d.name, kindName(cake.kind), kindName(d.kind)));
      const bandwidth = cake.options?.bandwidth;
      const bits = typeof bandwidth === 'number' ? bandwidth * 8 : 0;
      if (!d.autorate && Math.round(bits / 1000) !== d.kbit) {
        problems.push(
          tr(
            '{0} are shaped at {1}, not the {2} saved.',
            d.name,
            bits === 0 ? tr('no limit') : formatBitrate(bits),
            formatBitrate(d.kbit * 1000),
          ),
        );
      }
    }
  }
  return problems;
}
