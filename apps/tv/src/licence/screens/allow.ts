import type { ReadonlySignal } from '@preact/signals';
import { signal } from '@preact/signals';
import type { Navigator, Screen } from '@lablo/ui';
import type { LicenceSource } from './licence-page';

/**
 * "Allow this TV's ID" (RELAY step 96y, S6), licence.js's screen over the Licence page or the lock
 * card: a TV that said "Not now" to its ID at setup may allow it after all. The screen asks first
 * (the draft text waits for counsel), then "Allow" makes the licence run with the device ID
 * (`checkNow({allow: true})`): the server starts that ID's one trial, or gives what is left of it.
 *
 * It opens on "Allow". Once the answer is taken the screen closes: the lock card lifts by itself
 * when a trial came, and says the trial ended when the ID had used it. A failed run keeps the
 * screen, with why; nothing changed on the TV. Back or "Not now" closes it, and a run already
 * asked for goes on (its answer is the licence's, as "Check now"'s).
 *
 * The buttons that open it show only while `LicenceView.canAllow` (the licence worker's guard).
 */

export const LICENCE_ALLOW_SCREEN = 'licence-allow';

/** The screen's line: none, running, the run failed, or the TV gave no ID. */
export type AllowState = 'idle' | 'allowing' | 'failed' | 'no-id';

export interface AllowScreenOptions {
  /** The live screen's navigator. */
  readonly nav: Navigator;
  readonly licence: Pick<LicenceSource, 'checkNow'>;
}

export interface AllowScreen {
  readonly state: ReadonlySignal<AllowState>;
  open(): void;
}

export function createAllow(options: AllowScreenOptions): AllowScreen {
  const { nav, licence } = options;
  const state = signal<AllowState>('idle');
  let screen: Screen | null = null;

  const allow = (): void => {
    if (state.peek() === 'allowing') return;
    state.value = 'allowing';
    licence.checkNow({ allow: true }).then(
      (result) => {
        if (result === null || result.failure !== null) {
          // `refused` on a TV that may still allow it: the platform gave no ID.
          state.value = result !== null && result.failure === 'refused' && result.canAllow === true ? 'no-id' : 'failed';
          return;
        }
        state.value = 'idle';
        if (screen !== null && nav.top === screen) nav.pop();
      },
      () => {
        state.value = 'failed';
      },
    );
  };

  return {
    state,
    open() {
      // One still running from an earlier opening shows as such.
      if (state.peek() !== 'allowing') state.value = 'idle';
      screen = nav.push({
        id: LICENCE_ALLOW_SCREEN,
        zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }],
        onSelect: (focus) => {
          if (focus.index === 0) allow();
          else nav.pop();
        },
      });
    },
  };
}
