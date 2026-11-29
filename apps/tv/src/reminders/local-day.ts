const DAY_MS = 86_400_000;

/**
 * `ms`'s local calendar day, as a day number (local midnights as UTC dates: whole days, whatever
 * daylight saving does). Settings › "My teams" (step 68d1) groups its matches by it, and Home's
 * "Coming up for you" (step 68e2) says "Today" with it. In main.js: settings.js imports it free.
 */
export function localDay(ms: number): number {
  const d = new Date(ms);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}
