import { locale } from '@/lib/i18n';

/** The router reports whole seconds. Ignore rounding, but follow a clock correction. */
export function displayTime(previous: number | undefined, candidate: number): number {
  if (previous === undefined || previous - candidate > 1000) return candidate;
  return Math.max(previous, candidate);
}

/** Old configs may contain POSIX timezone strings, which Intl does not accept. */
export function supportedTimeZone(candidate: string | undefined): string {
  if (candidate === undefined || candidate === '') return 'UTC';
  try {
    new Intl.DateTimeFormat(locale, { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}
