import type { AppI18n } from '../i18n';
import type { RamadanCountdown } from './ramadan';

/**
 * A Ramadan countdown's words (RELAY step 69f1), for the live header and the info bar. Main's,
 * while the countdown itself (`./ramadan.ts`) is prayer.js's (step 96a).
 */

const MINUTE = 60_000;

/** "Iftar in 2 h 14 min", "Suhoor ends in 45 min": the minutes left rounded up (the clock shows the minute begun). */
export function countdownText(i18n: AppI18n, countdown: RamadanCountdown, now: number): string {
  const left = Math.ceil((countdown.due - now) / MINUTE);
  const h = Math.floor(left / 60);
  const m = left % 60;
  const time = h > 0 ? i18n.t('movie.hours', { h: i18n.number(h), m: i18n.number(m) }) : i18n.t('movie.minutes', { m: i18n.number(m) });
  return i18n.t(countdown.kind === 'iftar' ? 'ramadan.iftar' : 'ramadan.suhoor', { time });
}
