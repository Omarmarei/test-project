import type { Navigator } from '@lablo/ui';
import { LICENCE_LOCK_SCREEN } from '../licence-lock';

/**
 * "Share with the TVs on this code?", licence.js's question once this TV is on a Lablo code (made,
 * added, joined, or bought with a code made for it): the sources with their logins, the favourites,
 * the settings and what was watched go to the code's TVs and come from them only after "Share".
 *
 * Until then nothing is synced: the licence worker forgets an earlier "yes" when the code changes,
 * and a TV with no answer sends and reads nothing. "Share" and "Not now" are this TV's answer (the
 * sync worker keeps it, as Your TVs' "Keep this TV in sync" does); Back is "Not now".
 *
 * Where Lablo isn't offered (`off`) nothing would be shared after a yes, so it isn't asked: Your
 * TVs' "Keep this TV in sync" says why.
 *
 * It shows over the Licence page or the lock card only. A join that ends while the user is
 * somewhere else asks at the page's next opening: no question comes up over a film.
 */

export const LICENCE_SHARE_SCREEN = 'licence-share';

export interface ShareOptions {
  /** The live screen's navigator. */
  readonly nav: Navigator;
  /** The Licence page's screen id. */
  readonly page: string;
  /** Keeps this TV's answer, and syncs at once after a yes. */
  readonly answer: (yes: boolean) => void;
  /** The sync sends nothing here, so there is nothing to ask. */
  readonly off?: () => boolean;
}

export interface Share {
  /** This TV is on a code now: asks here, or at `resume`. `then` runs after the answer, or at once when it can't ask here. */
  ask(then?: () => void): void;
  /** The page opened: a question still waiting shows. */
  resume(): void;
}

export function createShare(options: ShareOptions): Share {
  const { nav } = options;
  let waiting = false;

  const show = (then?: () => void): boolean => {
    const at = nav.top.id;
    if (at !== options.page && at !== LICENCE_LOCK_SCREEN) return false;
    waiting = false;
    const said = (yes: boolean): void => {
      nav.pop();
      options.answer(yes);
      then?.();
    };
    nav.push({
      id: LICENCE_SHARE_SCREEN,
      zones: [{ kind: 'list', id: 'actions', axis: 'horizontal', count: 2 }],
      onIntent: (intent) => {
        if (intent !== 'BACK') return false;
        said(false);
        return true;
      },
      onSelect: (focus) => said(focus.index === 0),
    });
    return true;
  };

  return {
    ask(then) {
      waiting = options.off?.() !== true;
      if (!waiting || !show(then)) then?.();
    },
    resume() {
      if (waiting) show();
    },
  };
}
