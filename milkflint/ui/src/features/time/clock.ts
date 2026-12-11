/** Hold the displayed router time through a rounded poll that arrives behind it. */
export function monotonicTime(previous: number | undefined, candidate: number): number {
  return previous === undefined ? candidate : Math.max(previous, candidate);
}

/** Old configs may contain POSIX timezone strings, which Intl does not accept. */
export function supportedTimeZone(candidate: string | undefined): string {
  if (candidate === undefined || candidate === '') return 'UTC';
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}
