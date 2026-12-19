import { Spinner } from '@lablo/ui';
import { AlertApp } from './alerts/AlertApp';
import type { AppViews } from './create-app';
import { GateApp } from './gate/GateApp';
import { HELP, addEnglish } from './i18n/loaded';
import { LiveApp } from './live/LiveApp';
import { PairPage } from './pairing/PairPage';

/**
 * The TV's views (RELAY steps 102a and 102b), which main.tsx gives `createApp`: the screens main.js
 * draws, and the `import()`s of the lazy files with the others (main.js holds them: the build makes
 * each a lazy file named after its module, tools/build/src/amd-loader.ts). The touch app gives its
 * own (step 103), so its bundle carries none of these.
 */
export const TV_VIEWS: AppViews = {
  Live: LiveApp,
  Starting: () => (
    <main class="onboarding" data-testid="onboarding" data-ready="false">
      <Spinner size="l" />
    </main>
  ),
  Alerts: AlertApp,
  Gate: GateApp,
  PairPage,
  files: {
    // onboarding.js with the source form's English words (en-forms.js, step 102d3; settings.js reads them too).
    onboarding: () =>
      Promise.all([import('./onboarding/onboarding'), import('./i18n/en-forms')]).then(([file, words]) => {
        addEnglish(words.EN_FORMS);
        return file.openOnboarding();
      }),
    startup: () => import('./startup/startup').then((file) => file.openStartup()),
    viewers: (options) => import('./startup/startup').then((file) => file.openViewers(options)),
    search: (options) => import('./search/search').then((file) => file.openSearch(options)),
    licence: (options) => import('./licence/screens/licence').then((file) => file.openLicence(options)),
    remote: (options) => import('./remote/remote').then((file) => file.openRemote(options)),
    // settings.js with its English words (en-settings.js, step 82c1; the source form's, en-forms.js, step 102d3), and the English "Help" (step 84e1; the other languages' come with their catalogs).
    settings: () =>
      Promise.all([import('./settings/settings'), import('./i18n/en-settings'), import('./i18n/en-forms')]).then(([file, words, forms]) => {
        addEnglish(words.EN_SETTINGS);
        addEnglish(forms.EN_FORMS);
        HELP.en = words.englishHelp;
        return file;
      }),
    tips: () => import('./tips/tips').then((file) => file.openTips()),
    cities: () => import('./cities/cities').then((file) => file.openCities()),
    yourData: () => import('./your-data/yourdata').then((file) => file.openYourData()),
  },
};
