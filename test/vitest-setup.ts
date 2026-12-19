// Before each unit test file (vitest.config.ts's setupFiles): the TV app's Arabic catalog is in,
// as it is on a TV once ar.js has loaded (RELAY step 61d), and so are licence.js's, remote.js's,
// startup.js's, search.js's, Settings', onboarding.js's and tips.js's English words, as once those files have (steps 74a1, 78a1, 81c2, 102c, 82c1, 96a and 96i2). Tests then call `appI18n('ar-SA')` synchronously, as screens
// do once their catalog is in. The loading itself is tested in apps/tv/src/i18n/languages.test.ts
// and apps/tv/src/lazy/licence-file.test.ts. loaded.ts imports only the catalogs, so this costs
// every test file almost nothing.
// Settings › "Help" in English and Arabic is in too, as it rides those files (step 84e1), and so are their
// legal texts, as once a page that shows them has opened.
import { AR, arabicHelp } from '../apps/tv/src/i18n/ar';
import { EN_FORMS } from '../apps/tv/src/i18n/en-forms';
import { EN_GALLERY } from '../apps/tv/src/i18n/en-gallery';
import { EN_LICENCE } from '../apps/tv/src/i18n/en-licence';
import { EN_ONBOARDING } from '../apps/tv/src/i18n/en-onboarding';
import { EN_PRAYER } from '../apps/tv/src/i18n/en-prayer';
import { EN_REMOTE } from '../apps/tv/src/i18n/en-remote';
import { EN_SEARCH } from '../apps/tv/src/i18n/en-search';
import { EN_SETTINGS, englishHelp } from '../apps/tv/src/i18n/en-settings';
import { EN_TIPS } from '../apps/tv/src/i18n/en-tips';
import { EN_TOUCH } from '../apps/tv/src/i18n/en-touch';
import { EN_VIEWERS } from '../apps/tv/src/i18n/en-viewers';
import { HELP, LEGAL, LOADED, addEnglish } from '../apps/tv/src/i18n/loaded';
import { FILE as ARABIC } from '../apps/tv/src/legal/legal-ar';
import { FILE as ENGLISH_LEGAL } from '../apps/tv/src/legal/legal-en';

LOADED.ar = AR;
HELP.ar = arabicHelp;
LEGAL.ar = ARABIC;
LEGAL.en = ENGLISH_LEGAL;
addEnglish(EN_LICENCE);
addEnglish(EN_REMOTE);
addEnglish(EN_VIEWERS);
addEnglish(EN_SEARCH);
addEnglish(EN_PRAYER);
addEnglish(EN_SETTINGS);
addEnglish(EN_FORMS);
addEnglish(EN_ONBOARDING);
addEnglish(EN_TIPS);
addEnglish(EN_GALLERY);
addEnglish(EN_TOUCH);
HELP.en = englishHelp;

// The build's `__PLATFORM__` (a literal in every build, apps/tv/src/env.d.ts): the desktop loop's,
// as `pnpm dev` runs the app. A test that needs a TV's stubs it (`vi.stubGlobal`, licence-file.test.ts),
// and `vi.unstubAllGlobals()` brings this back. Setup's file row folds on it (step 103a2b).
(globalThis as Record<string, unknown>)['__PLATFORM__'] = 'browser';
