import { EN_REMOTE } from '../i18n/en-remote';
import { addEnglish } from '../i18n/loaded';
import type { Companion, CompanionOptions } from './companion';
import { createCompanion } from './companion';
import { HelperMark } from './HelperMark';
import type { HelperAddSettings } from './helper-add';
import type { HelperSettings } from './helper-prefs';
import type { HelperRequests } from './helper-requests';
import { createHelperRequests } from './helper-requests';
import { REMOTE_SCREENS, RemoteScreen } from './RemoteScreen';

/**
 * remote.js (RELAY step 78a1): the lazy file of the phone remote's TV side. The build names the
 * file after this module, and `APP_LAZY` (tools/build/src/lazy-files.ts) keeps everything under
 * apps/tv/src/remote/ in it, with its English words (apps/tv/src/i18n/en-remote.ts). Main asks for
 * it through apps/tv/src/lazy/remote-file.ts, never statically: Settings › "Phone remote" and the
 * live list's yellow key open it. The QR encoder (core's `encodeQr`) comes with it; the drawing is
 * main's (apps/tv/src/pairing/).
 *
 * What it gives, as licence.js gives `LicenceFile`: the companion, made once when the file loads
 * (it keeps a phone connected for the app's life), and its screen with the ids the live screen
 * paints it for. Steps 78b–78f grow the companion: the keys, the keyboard, search, the lineup.
 * Step 79b3b adds the helper's mark (`Mark`): the first helper to connect loads the file quietly
 * (main's `fetch()`, no loading screen), and main's root paints the mark. Step 79d1 adds a
 * helper's requests (`helpers`): main's helper link hands each one here once the file is in.
 */
export interface RemoteFile {
  readonly companion: Companion;
  /** Paints the companion's screen while one of `screens` is on top. */
  readonly Screen: typeof RemoteScreen;
  readonly screens: readonly string[];
  /** The helper's mark (step 79b3b): main's root paints it while a helper is connected. */
  readonly Mark: typeof HelperMark;
  /** A helper's requests (step 79d1): main's helper link hands each one here. */
  readonly helpers: HelperRequests;
}

export interface RemoteFileOptions extends CompanionOptions {
  /** Settings' options: a helper's settings go through `language` and `player` (step 79d2), its source through `addSource` and `sourceAdded` (79d3). */
  readonly settings?: () => (HelperSettings & HelperAddSettings) | null;
}

export function openRemote(options: RemoteFileOptions): RemoteFile {
  // remote.js's English words, in before its screen or the mark paints: main paints neither until this answers.
  addEnglish(EN_REMOTE);
  return {
    companion: createCompanion(options),
    Screen: RemoteScreen,
    screens: REMOTE_SCREENS,
    Mark: HelperMark,
    helpers: createHelperRequests({ lineup: options.lineup, edits: options.edits, settings: options.settings, alerts: options.alerts, gated: options.keys.gated, lifecycle: options.keys.lifecycle }),
  };
}
