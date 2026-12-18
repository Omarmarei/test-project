import type { ReadonlySignal } from '@preact/signals';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { AlertHandle, AlertSpec, AlertWords } from '../alerts/alert-host';
import { ALERT_PRIORITY } from '../alerts/alert-host';
import type { AppI18n } from '../i18n';
import { licenceDaysLeft } from './licence-chip';
import type { LicenceView } from './licence-schedule';

/**
 * The warning before the free trial ends (RELAY step 96h2, docs/design/ux-pass.md T2): a card on
 * main's alert host at 7, 3 and 1 day(s) left, once each, so the lock is never a surprise. The
 * header's chip (T1) counts every day; this card asks once a bucket.
 *
 * - **When:** at the start's first licence view (it comes after the live screen's first paint,
 *   never `lockState()`), and each time the app shows again (TVs resume more than they start).
 * - **Never over the player:** while it is open the look waits, and runs when it closes; a card
 *   queued when it opens (behind another alert) is closed and asked again after.
 * - **Once a bucket:** the profile's `trialWarned` (`{ ends, bucket }`, @lablo/data's
 *   trial-warned.ts) is written when the viewer answers. A TV first opened at 2 days left gets one
 *   card (bucket 3), not three; a backup restored on another TV (another `ends`) warns there.
 * - **Not for a kids viewer:** main starts none then (nor writes a mark: the next adult start warns).
 * - Buy opens licence.js's Buy screen (`LicenceFileHost.buy`); Later does nothing.
 * - **A notice** (legal Task 13: a licence from a stopped code, terms 9.3) opens the Licence page
 *   instead, once a day until its date, under the same rules: its words are licence.js's.
 *
 * Main-bundle code.
 */

/** The buckets, smallest first: a warning at this many days left or fewer. */
export const TRIAL_WARN_BUCKETS: readonly number[] = [1, 3, 7];
/** The card's id on the alert host. */
export const TRIAL_WARN_ID = 'trial-ends';
/** Its buttons: Buy is focused, BACK answers Later. */
export const TRIAL_WARN_ACTIONS: readonly string[] = ['buy', 'later'];

/** The warning shown last (the profile's `trialWarned`). */
export interface TrialWarned {
  readonly ends: number;
  readonly bucket: number;
}

/** A warning due: the days left and its bucket; `page`: a notice's, which opens the Licence page. */
export interface TrialWarning {
  readonly days: number;
  readonly bucket: number;
  readonly page?: true;
}

/**
 * The warning due for `view` at `clock` (the TV's), or null: a trial with `days` left of
 * `TRIAL_WARN_BUCKETS`' biggest or fewer, in the smallest bucket that holds them, unless `warned`
 * holds the same end with that bucket or a smaller one. Licensed, locked and exempt TVs: null.
 * **A notice** (`view.notice`, legal Task 13: a licence from a stopped code, terms 9.3) comes
 * first, once a day until its date: its bucket is its days left, so each day's is a new one.
 */
export function trialWarning(view: LicenceView | null, clock: number, warned: TrialWarned | null): TrialWarning | null {
  if (view === null) return null;
  const notice = view.notice;
  const ends = notice !== undefined ? notice.until : view.state === 'trial' ? view.ends : null;
  if (ends === null) return null;
  const days = licenceDaysLeft({ ...view, ends }, clock);
  if (days === 0) return null;
  let bucket = notice !== undefined ? days : 0;
  for (const each of TRIAL_WARN_BUCKETS) {
    if (bucket === 0 && days <= each) bucket = each;
  }
  if (bucket === 0) return null;
  if (warned !== null && warned.ends === ends && warned.bucket <= bucket) return null;
  return notice !== undefined ? { days, bucket, page: true } : { days, bucket };
}

/** The card's words for `days` left. */
export function trialWarnWords(i18n: AppI18n, days: number): AlertWords {
  const { t } = i18n;
  return { title: t('trialWarn.title', { n: days }), message: t('trialWarn.body'), labels: [t('trialWarn.buy'), t('trialWarn.later')] };
}

export interface TrialWarnOptions {
  /** Main's licence view (`null` until the start's first answer). */
  readonly view: ReadonlySignal<LicenceView | null>;
  /** The player is open: no card meanwhile. */
  readonly playing: ReadonlySignal<boolean>;
  readonly lifecycle: (listener: (event: LifecycleEvent) => void) => () => void;
  readonly alerts: { show(spec: AlertSpec): AlertHandle };
  /** The warning shown last, from the profile (null: none, or the read failed). */
  readonly warned: () => Promise<TrialWarned | null>;
  /** Writes the warning shown into the profile. */
  readonly mark: (warned: TrialWarned) => void;
  /** Buy: licence.js's Buy screen. */
  readonly buy: () => void;
  /** A notice's day (`TrialWarning.page`, legal Task 13): opens the Licence page, which says it. */
  readonly notice?: () => void;
  /** Its card takes the start's one tip (step 96i1, tips/tip-budget.ts `claim`): called as each card is asked for. */
  readonly claim?: () => void;
  /**
   * The start's first look ended (step 96i5): no warning due, the profile's read failed, or a card
   * asked for (after `claim`). Called once; "What's new" waits for it, so the trial's card wins the start.
   */
  readonly settled?: () => void;
  /** The TV's clock (ms). Default `Date.now`. */
  readonly clock?: () => number;
}

/** Starts the warnings (see the module's comment). Returns a stop. */
export function startTrialWarn(options: TrialWarnOptions): () => void {
  const { view, playing, alerts } = options;
  const clock = options.clock ?? Date.now;
  /** A look is asked (the first view, the app shown again, a card closed by the player). */
  let due = true;
  /** A look reads the profile, or a card is queued or shown. */
  let busy = false;
  let shown: AlertHandle | null = null;
  let stopped = false;
  /** The first look's end, told once (`settled`). */
  let first = true;
  const firstEnded = (): void => {
    if (!first) return;
    first = false;
    options.settled?.();
  };

  const run = (): void => {
    if (stopped || !due || busy || playing.peek() || view.peek() === null) return;
    due = false;
    busy = true;
    const settle = (): void => {
      busy = false;
      run();
    };
    options.warned().then(
      (warned) => {
        const now = view.peek();
        const warning = stopped ? null : trialWarning(now, clock(), warned);
        const ends = now?.notice?.until ?? now?.ends;
        if (warning === null || typeof ends !== 'number') {
          busy = false;
          firstEnded();
          return;
        }
        if (playing.peek()) {
          due = true;
          busy = false;
          return;
        }
        const mark: TrialWarned = { ends, bucket: warning.bucket };
        options.claim?.();
        if (warning.page) {
          // A notice: the Licence page says it (licence.js), marked as shown once it opens.
          options.mark(mark);
          options.notice?.();
          firstEnded();
          settle();
          return;
        }
        const handle = alerts.show({ id: TRIAL_WARN_ID, priority: ALERT_PRIORITY.low, actions: TRIAL_WARN_ACTIONS, text: (i18n) => trialWarnWords(i18n, warning.days) });
        shown = handle;
        firstEnded();
        void handle.answer.then((answer) => {
          shown = null;
          if (answer === 'buy' || answer === 'later') {
            options.mark(mark);
            if (answer === 'buy') options.buy();
          } else if (answer === 'closed' && !stopped) due = true;
          settle();
        });
      },
      () => {
        busy = false;
        firstEnded();
      },
    );
  };

  const stopView = view.subscribe((shown) => {
    // A notice may come with any check, not only the start's first view (its day's mark holds it to one a day).
    if (shown?.notice !== undefined) due = true;
    run();
  });
  const stopPlaying = playing.subscribe((open) => {
    // A card still queued behind another alert when the player opens: asked again after it closes.
    if (open) shown?.close();
    else run();
  });
  const stopLifecycle = options.lifecycle((event) => {
    if (event !== 'visible') return;
    due = true;
    run();
  });
  return () => {
    stopped = true;
    stopView();
    stopPlaying();
    stopLifecycle();
    shown?.close();
  };
}
