import type { LicencePage, LicencePageOptions } from './licence-page';
import { LICENCE_SCREEN, createLicencePage } from './licence-page';
import { LicenceScreen } from './LicencePage';

/**
 * licence.js (RELAY step 72b; PLAN-2 §6.1: "The lock, purchase and Licence screens are in a lazy
 * licence.js"): the lazy file's entry. The build names the file after this module, and `APP_LAZY`
 * (tools/build/src/lazy-files.ts) keeps everything under apps/tv/src/licence/screens/ in it. Main
 * asks for it through apps/tv/src/lazy/licence-file.ts, never statically; main's own licence code
 * (the schedule and the chip, apps/tv/src/licence/) stays in main.js.
 *
 * What it gives, as settings.js gives `LoadedSettings`: the Licence page made on main's licence
 * schedule, and its view with the screens the live screen paints it for (main can't import the
 * view: it is licence.js's). 72c adds the lock card, 74 the Buy screen.
 */
export interface LicenceFile {
  readonly page: LicencePage;
  /** Paints the page while one of `screens` is on top. */
  readonly Screen: typeof LicenceScreen;
  readonly screens: readonly string[];
}

export function openLicence(options: LicencePageOptions): LicenceFile {
  return { page: createLicencePage(options), Screen: LicenceScreen, screens: [LICENCE_SCREEN] };
}
