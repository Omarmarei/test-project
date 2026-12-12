/**
 * How the panel writes values on its pages (RELAY steps 94a4, 94b1). Pure, so the server pages and
 * the client components share it.
 */

/** A date as Omar reads it: the day and the minute, in UTC; a dash for none. */
export function when(date: Date | null): string {
  return date === null ? '—' : whenIso(date.toISOString());
}

/** An ISO date's text (a `DeskHit`'s `at`) the same way. */
export function whenIso(iso: string): string {
  return `${iso.slice(0, 16).replace('T', ' ')} UTC`;
}

/** A byte count in KB, with one decimal. */
export function kilobytes(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}
