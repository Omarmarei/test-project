import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { LicenceResult } from '@lablo/data/client';
import type { Navigator } from '@lablo/ui';
import type { LicenceView } from '../licence-schedule';

/**
 * Settings › "Licence" (RELAY step 72b), licence.js's page: the licence's state in words (the
 * trial's or the pass's days and end, lifetime, why it is locked, the lock off here) and the TVs
 * on it, then "Check now" (a licence run now: "Checking…", then "Checked just now" or that it
 * couldn't) and "Close". Back closes it too. 72c adds Buy and "I already have a licence", 73 the
 * TVs.
 *
 * The state is main's licence schedule's (`LicenceSource`): the page reads its view and asks it
 * for a run. A check started before the page closed keeps going; the page shows it at its next
 * opening, and its answer after.
 *
 * licence.js code (a lazy file): main-safe as the settings are.
 */

export const LICENCE_SCREEN = 'licence';

/** The page's buttons, in order. */
export const LICENCE_ACTIONS = ['check', 'close'] as const;

/** The TVs a licence holds (`LICENCE_SEATS_MAX` in `@lablo/protocol/licence`, which licence.js doesn't load: a test pins them equal). */
export const LICENCE_SEAT_LIMIT = 5;

/** "Check now"'s state: none since the page opened, running, or how the last one went. */
export type LicenceCheck = 'idle' | 'checking' | 'checked' | 'failed';

/** What the page reads and asks of main's licence schedule (`LicenceSchedule` fits). */
export interface LicenceSource {
  readonly view: ReadonlySignal<LicenceView | null>;
  checkNow(): Promise<LicenceResult | null>;
}

export interface LicencePageOptions {
  /** The live screen's navigator. */
  readonly nav: Navigator;
  readonly licence: LicenceSource;
}

export interface LicencePage {
  /** The licence's state (`null`: not known yet). */
  readonly view: ReadonlySignal<LicenceView | null>;
  readonly check: ReadonlySignal<LicenceCheck>;
  /** Opens the page on "Check now". */
  open(): void;
}

export function createLicencePage(options: LicencePageOptions): LicencePage {
  const { nav, licence } = options;
  const check = signal<LicenceCheck>('idle');
  const run = (): void => {
    if (check.peek() === 'checking') return;
    check.value = 'checking';
    licence.checkNow().then(
      (result) => {
        check.value = result !== null && result.failure === null ? 'checked' : 'failed';
      },
      () => {
        check.value = 'failed';
      },
    );
  };
  return {
    view: licence.view,
    check,
    open() {
      // A check from an earlier opening still running shows as such; a finished one's line is gone.
      if (check.peek() !== 'checking') check.value = 'idle';
      nav.push({
        id: LICENCE_SCREEN,
        zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: LICENCE_ACTIONS.length }],
        onSelect: (focus) => {
          if (LICENCE_ACTIONS[focus.index] === 'check') run();
          else nav.pop();
        },
      });
    },
  };
}
