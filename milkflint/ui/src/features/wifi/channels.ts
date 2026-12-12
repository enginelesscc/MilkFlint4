// The 20 MHz channels a Wi-Fi channel covers at a given width, as OpenWrt
// sets it up (wifi-scripts' hostapd.uc): at 40 MHz, 2.4 GHz channels 1–6
// pair with the channel 4 above and 7–13 with the one 4 below. 5 and 6 GHz
// channels bond in fixed blocks of 2, 4, 8 or 16, counted from the first
// channel of each run (80 MHz: 36–48, 52–64, …, 149–161), so every channel
// in a block gives the same block: only the primary channel differs.

import { tr } from '@/lib/i18n';
const runs: Record<string, number[]> = { '5g': [36, 100, 149], '6g': [1] };

/** The 20 MHz channels `channel` covers at `width` MHz. */
export function blockOf(band: string, channel: number, width: number): number[] {
  if (width <= 20) return [channel];
  if (band === '2g') return channel < 7 ? [channel, channel + 4] : [channel - 4, channel];
  const n = width / 20;
  const start = runs[band]?.filter((s) => s <= channel).at(-1) ?? channel;
  const first = start + Math.floor((channel - start) / (4 * n)) * 4 * n;
  return Array.from({ length: n }, (_, i) => first + 4 * i);
}

/** The block around a centre channel, as the radio reports it while it runs (center_chan1). */
export function blockAround(center: number, width: number): number[] {
  const n = Math.max(1, width / 20);
  return Array.from({ length: n }, (_, i) => center - 2 * (n - 1) + 4 * i);
}

function channelMhz(band: string, channel: number): number {
  if (band === '2g') return channel === 14 ? 2484 : 2407 + 5 * channel;
  if (band === '6g') return 5950 + 5 * channel;
  return 5000 + 5 * channel;
}

/** "149–161 (5735–5815 MHz)", or "153 (5755–5775 MHz)" for one channel. */
export function describeBlock(band: string, block: readonly number[]): string {
  const first = block[0];
  const last = block.at(-1);
  if (first === undefined || last === undefined) return '';
  const channels = first === last ? String(first) : `${String(first)}–${String(last)}`;
  return `${channels} (${String(channelMhz(band, first) - 10)}–${String(channelMhz(band, last) + 10)} MHz)`;
}

/** 80 from "HE80"; 20 for legacy (NOHT) and anything without a width. */
export function widthOf(htmode: string | undefined): number {
  const m = /(\d+)$/.exec(htmode ?? '');
  return m === null ? 20 : Number(m[1]);
}

/** 6 GHz Preferred Scanning Channel: 5, 21, 37, 53, … (every 16 / 80 MHz). */
export function isPsc6g(channel: number): boolean {
  return channel >= 5 && (channel - 5) % 16 === 0;
}

/** Channel numbers as runs: "channel 44", "channels 36–64", "channels 52–64 and 100–112". */
export function describeChannels(list: readonly number[]): string {
  const sorted = [...new Set(list)].sort((a, b) => a - b);
  const runs: number[][] = [];
  for (const c of sorted) {
    const run = runs.at(-1);
    if (run !== undefined && c - (run.at(-1) ?? c) === 4) run.push(c);
    else runs.push([c]);
  }
  const text = runs.map((r) => (r.length === 1 ? String(r[0]) : `${String(r[0])}–${String(r.at(-1))}`));
  const joined = text.length > 1 ? tr('{0} and {1}', text.slice(0, -1).join(', '), String(text.at(-1))) : (text[0] ?? '');
  return `${sorted.length === 1 ? tr('channel') : tr('channels')} ${joined}`;
}

export const bands: Record<string, { label: string; from: number; to: number; channels: [number, number][] }> = {
  '2g': {
    get label(): string {
      return tr('2.4 GHz');
    },
    from: 2400,
    to: 2500,
    channels: [...Array.from({ length: 13 }, (_, i): [number, number] => [i + 1, 2412 + 5 * i]), [14, 2484]],
  },
  '5g': {
    label: '5 GHz',
    from: 5150,
    to: 5925,
    // 20 MHz channels: 36–64, 100–144, 149–177 (centre = 5000 + 5 × channel)
    channels: [
      ...Array.from({ length: 8 }, (_, i) => 36 + 4 * i),
      ...Array.from({ length: 12 }, (_, i) => 100 + 4 * i),
      ...Array.from({ length: 8 }, (_, i) => 149 + 4 * i),
    ].map((ch): [number, number] => [ch, 5000 + 5 * ch]),
  },
  '6g': {
    label: '6 GHz',
    from: 5925,
    to: 7125,
    channels: Array.from({ length: 59 }, (_, i): [number, number] => [1 + 4 * i, 5955 + 20 * i]),
  },
};
