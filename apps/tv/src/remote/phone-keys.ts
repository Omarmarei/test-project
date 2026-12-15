import type { Intent, LifecycleEvent } from '@lablo/platform-api';
import type { Navigator } from '@lablo/ui';

/**
 * A phone's keys on the TV (RELAY step 78b1, ADR-017 "The TV's screen"): each goes where the TV's
 * own remote key would, so no screen needs to know about phones.
 *
 * - **The gate shows a view, or the app is hidden:** not taken. The gate stops the app (step
 *   30c2a), and a hidden app's screens shouldn't move unseen.
 * - **An alert shows:** its own navigator gets the key (OK answers it, Back its last button), as the
 *   alert host's capture listener takes every key of the remote while it shows (step 62a).
 * - **The TV's own keyboard is open, or a text field has the DOM focus:** not taken; the phone's
 *   text goes there instead (step 78c, `phone-text.ts`).
 * - **Otherwise** the live screen's navigator, after the activity a remote key reports (LiveApp's
 *   `connectRemote`: the refresh pause, a preview's rest, "Still watching?"'s count).
 *
 * Not a synthetic `KeyboardEvent`: that would need each platform's key code for each Intent, and
 * webOS has none for PREV_CH, AUDIO or SUBTITLES. The licence's lock and the PIN pad take a phone's
 * keys as the remote's: the lock's own screens decide, and the PIN must still be typed.
 */

type Handles = Pick<Navigator, 'handle'>;

export interface PhoneKeysOptions {
  /** The live screen's navigator, where the remote's keys go. */
  readonly nav: Handles;
  /** The gate shows a view (it stops the app). */
  readonly gated: () => boolean;
  /** The alert host's navigator while an alert shows, else null. */
  readonly alert: () => Handles | null;
  /** The TV's own keyboard is open, or a text field has the DOM focus. */
  readonly typing: () => boolean;
  /** What a remote key tells the live screen and the player. */
  readonly activity: () => void;
  /** The app's lifecycle (`Platform.onLifecycle`), heard for the app's life (the companion's). */
  readonly lifecycle: (listener: (event: LifecycleEvent) => void) => () => void;
}

export interface PhoneKeys {
  /** A phone's key: true when a screen took it (the TV acks it), false when nothing may (`refused`). */
  press(intent: Intent): boolean;
  /** Lablo isn't the app on show: hidden, or stopped by the gate (the sound buttons, step 96x: as the TV's own keys, they work under an alert). */
  stopped(): boolean;
  /** Nothing is in a phone's way: no gate, no alert, the app not hidden (a phone's text, step 78c). */
  free(): boolean;
}

export function createPhoneKeys(options: PhoneKeysOptions): PhoneKeys {
  let hidden = false;
  options.lifecycle((event) => {
    hidden = event === 'hidden';
  });
  const stopped = (): boolean => hidden || options.gated();
  return {
    stopped,
    free(): boolean {
      return !stopped() && options.alert() === null;
    },
    press(intent: Intent): boolean {
      if (stopped()) return false;
      const alert = options.alert();
      if (alert !== null) {
        options.activity();
        alert.handle(intent);
        return true;
      }
      if (options.typing()) return false;
      options.activity();
      options.nav.handle(intent);
      return true;
    },
  };
}
