import type { ReadonlySignal } from '@preact/signals';
import { batch, signal } from '@preact/signals';
import type { DeviceInfo } from '@lablo/platform-api';
import type { Navigator, Screen, ZoneSpec } from '@lablo/ui';
import { seatLabel } from './household';
import type { LicenceSource } from './licence-page';

/**
 * "Are you sure?", licence.js's one screen for the two buttons of the Licence page that can't be
 * taken back:
 *
 * - **`refund`, "Ask for your money back":** a licence run that asks (`checkNow({refund: true})`).
 *   A person pays it back later, which ends the licence. 409 (its days are over) is `late`, and the
 *   page offers it no more.
 * - **`renew`, "Make a new code"**, for a code that others know: a run that has this TV leave its
 *   code and makes another (`checkNow({label, fresh: true})`). The licences stay on the old code
 *   until support moves them. A household that may remove no more TVs for now is `capped`, with
 *   the day it may.
 *
 * It says what happens first, and opens on the button that does it; Back or the other one leaves
 * everything as it is. A run goes on if the screen is left. When it worked the screen closes and
 * `done` tells the page; a failure stays, with why. `late` and `capped` have "Close" alone.
 */

export const LICENCE_SURE_SCREEN = 'licence-sure';

/** What the screen is about. */
export type SureAct = 'refund' | 'renew';
/** The screen's state. */
export type SureState = 'asking' | 'running' | 'failed' | 'late' | 'capped';
export type SureAction = 'yes' | 'no';

/** The state's buttons: none to press again once it can't work. */
export function sureActions(state: SureState): readonly SureAction[] {
  return state === 'late' || state === 'capped' ? ['no'] : ['yes', 'no'];
}

export interface SureOptions {
  /** The live screen's navigator. */
  readonly nav: Navigator;
  readonly licence: Pick<LicenceSource, 'checkNow'>;
  /** The TV, for its label on the new code. */
  readonly info: () => Promise<Pick<DeviceInfo, 'platform' | 'model'>>;
  /** It worked, and the screen closed if it was on top. */
  readonly done: (act: SureAct) => void;
}

export interface SureScreen {
  readonly act: ReadonlySignal<SureAct>;
  readonly state: ReadonlySignal<SureState>;
  /** While `capped`: when one more TV may leave the code (the server's time). */
  readonly until: ReadonlySignal<number | null>;
  open(act: SureAct): void;
}

const zoneOf = (state: SureState): ZoneSpec => ({ kind: 'list', id: 'actions', axis: 'horizontal', count: sureActions(state).length });

export function createSure(options: SureOptions): SureScreen {
  const { nav, licence } = options;
  const act = signal<SureAct>('refund');
  const state = signal<SureState>('asking');
  const until = signal<number | null>(null);
  let screen: Screen | null = null;

  const show = (next: SureState): void => {
    state.value = next;
    if (screen !== null && screen.open) screen.update(zoneOf(next));
  };

  const run = (): void => {
    if (state.peek() === 'running') return;
    const doing = act.peek();
    show('running');
    (doing === 'refund' ? licence.checkNow({ refund: true }) : options.info().then((info) => licence.checkNow({ label: seatLabel(info), fresh: true }))).then(
      (result) => {
        if (result !== null && result.failure === null) {
          state.value = 'asking';
          if (screen !== null && nav.top === screen) nav.pop();
          options.done(doing);
          return;
        }
        const again = result === null || result.until === undefined ? null : result.until;
        const refused = result !== null && result.failure === 'conflict';
        batch(() => {
          until.value = again;
          show(refused && doing === 'refund' ? 'late' : refused && again !== null ? 'capped' : 'failed');
        });
      },
      (error: unknown) => {
        console.warn('The licence run failed', error);
        show('failed');
      },
    );
  };

  return {
    act,
    state,
    until,
    open(next) {
      // One still running from an earlier opening shows as such.
      if (state.peek() !== 'running')
        batch(() => {
          act.value = next;
          state.value = 'asking';
          until.value = null;
        });
      screen = nav.push({
        id: LICENCE_SURE_SCREEN,
        zones: [zoneOf(state.peek())],
        onSelect: (focus) => {
          if (sureActions(state.peek())[focus.index] === 'yes') run();
          else nav.pop();
        },
      });
    },
  };
}
