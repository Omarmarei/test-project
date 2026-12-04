import type { RelayAnswer, RelayRequest } from '@lablo/data/client';
import type { LifecycleEvent } from '@lablo/platform-api';
import type { RelayAckReason, RelayPrefs } from '@lablo/protocol/relay-frames';
import type { HelperSettings } from './helper-prefs';
import { helperPrefs } from './helper-prefs';
import type { PhoneEditSources, PhoneEdits, PhoneEditsOptions } from './phone-edits';
import { createPhoneEdits } from './phone-edits';
import type { PhoneLineup, PhoneLineupOptions, PhoneLineupSources } from './phone-lineup';
import { createPhoneLineup } from './phone-lineup';

/**
 * A family helper's requests on the TV (RELAY step 79d1, ADR-017 "What a helper can do"): main's
 * helper link hands each one here once remote.js is in (main's `serveHelpers`), and each gets its
 * one answer.
 *
 * - **The lineup and its edits** (step 78's): a helper's session reads the TV as locked whatever
 *   its parental session is (`asLocked`, as-locked.ts). Each helper session pages on a lineup of
 *   its own (up to 3 at once: the listener's), stopped and forgotten when the session ends
 *   (`left`). Edits run one after another for all of them; one that went through drops every
 *   helper lineup's held rows, so their next pages read afresh.
 * - **The settings** (step 79d2, helper-prefs.ts): the app's language, "Larger text" and the
 *   captions, read and changed through Settings' own options; `refused` until main has them.
 * - **Nothing that drives what the TV shows:** a key, text, a search and a play are `refused`, as
 *   is a `trust` (the listener refuses that already). A helper far away never changes the picture.
 * - **Free** while the app shows and the config's gate is down: an alert or the keyboard on the TV
 *   stops no helper (it can't see them, and nothing it does moves the TV's focus).
 */

export interface HelperRequestsOptions {
  readonly lineup: PhoneLineupSources;
  readonly edits: PhoneEditSources;
  /** Settings' `language` and `player` (step 79d2; main makes them after the remote host, so read at each `prefs`): none = `refused`. */
  readonly settings?: () => HelperSettings | null;
  /** The config's gate stops the app (`PhoneKeysOptions.gated`). */
  readonly gated: () => boolean;
  /** The app's lifecycle (`Platform.onLifecycle`), heard for the app's life. */
  readonly lifecycle: (listener: (event: LifecycleEvent) => void) => () => void;
  /** Tests' stand-ins (default: the phone remote's own). */
  readonly makeLineup?: (options: PhoneLineupOptions) => PhoneLineup;
  readonly makeEdits?: (options: PhoneEditsOptions) => PhoneEdits;
}

export interface HelperRequests {
  /** Helper session `id`'s request: `answer` gets its one answer. */
  request(id: number, body: RelayRequest, answer: (body: RelayAnswer) => void): void;
  /** Helper session `id` ended. */
  left(id: number): void;
}

const ignore = (): void => undefined;

export function createHelperRequests(options: HelperRequestsOptions): HelperRequests {
  const makeLineup = options.makeLineup ?? createPhoneLineup;
  let hidden = false;
  options.lifecycle((event) => {
    hidden = event === 'hidden';
  });
  const free = (): boolean => !hidden && !options.gated();
  const edits = (options.makeEdits ?? createPhoneEdits)({ sources: options.edits, free, asLocked: true });
  /** Each helper session's lineup, by the listener's number for it. */
  const lineups: Record<number, PhoneLineup> = Object.create(null) as Record<number, PhoneLineup>;

  const lineupOf = (id: number): PhoneLineup => {
    let lineup = lineups[id];
    if (lineup === undefined) {
      lineup = makeLineup({ sources: options.lineup, free, closeKeyboard: ignore, activity: ignore, asLocked: true });
      lineups[id] = lineup;
    }
    return lineup;
  };

  return {
    request(id, body, answer) {
      const n = body.n;
      const acked = (why: RelayAckReason | null): void => answer(why === null ? { k: 'ack', re: n } : { k: 'ack', re: n, why });
      if (body.k === 'lineup') lineupOf(id).page(n, body.of, body.from).then(answer, () => acked('refused'));
      else if (body.k === 'edit')
        edits.edit(body.edit).then(
          (why) => {
            if (why === null) for (const key in lineups) lineups[key]!.drop();
            acked(why);
          },
          () => acked('refused'),
        );
      else if (body.k === 'prefs') {
        const settings = free() && options.settings !== undefined ? options.settings() : null;
        let prefs: RelayPrefs | null = null;
        if (settings !== null)
          try {
            prefs = helperPrefs(settings, body.set);
          } catch {
            // Settings' values throw before the player is made: nothing changed.
          }
        // No settings, or main left their language or player out: refused, as is a read that threw.
        if (prefs === null) acked('refused');
        else answer({ k: 'prefs', re: n, lang: prefs.lang, large: prefs.large, subs: prefs.subs, size: prefs.size, bg: prefs.bg, color: prefs.color });
      } else acked('refused');
    },
    left(id) {
      const lineup = lineups[id];
      if (lineup === undefined) return;
      lineup.stop();
      delete lineups[id];
    },
  };
}
