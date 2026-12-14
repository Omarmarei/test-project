import { EN_ONBOARDING } from '../i18n/en-onboarding';
import { addEnglish } from '../i18n/loaded';
import { createOnboarding } from './onboarding-state';
import { OnboardingApp } from './OnboardingApp';

/**
 * onboarding.js (RELAY step 96a): the first start's screens (language, disclaimer, consent, the
 * source, the form, the load, "Restore with a backup code", done), which run only until a source
 * is added, so main.js never carries them. Their English words (../i18n/en-onboarding.ts) are
 * added to the app's English when the file opens.
 *
 * What main.js and the other files share with onboarding stays in main.js: the data engine's
 * loader (./engine-loader.ts), the form's checks (./form.ts), the load's errors and words
 * (./loader.ts, ./load-text.ts), the start point (./start.ts), the offered languages
 * (./languages.ts) and the backup code's typing (./code-text.ts), as do the pairing screen and the
 * PIN pad, which Settings opens too.
 *
 * Main loads it through apps/tv/src/lazy/onboarding-file.ts (its `import()`), with the start's
 * spinner up meanwhile. `APP_LAZY` (tools/build/src/lazy-files.ts) fails the build if main.js
 * holds any of its modules.
 */
export interface OnboardingFile {
  readonly createOnboarding: typeof createOnboarding;
  readonly OnboardingApp: typeof OnboardingApp;
}

export function openOnboarding(): OnboardingFile {
  addEnglish(EN_ONBOARDING);
  return { createOnboarding, OnboardingApp };
}
