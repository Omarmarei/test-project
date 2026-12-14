// Before each unit test file (vitest.config.ts's setupFiles): the TV app's Arabic catalog is in,
// as it is on a TV once ar.js has loaded (RELAY step 61d), and so are licence.js's, remote.js's,
// startup.js's, Settings', onboarding.js's and tips.js's English words, as once those files have (steps 74a1, 78a1, 81c2, 82c1, 96a and 96i2). Tests then call `appI18n('ar-SA')` synchronously, as screens
// do once their catalog is in. The loading itself is tested in apps/tv/src/i18n/languages.test.ts
// and apps/tv/src/lazy/licence-file.test.ts. loaded.ts imports only the catalogs, so this costs
// every test file almost nothing.
// Settings › "Help" and the legal text in English and Arabic are in too, as they ride those files (step 84e1).
import { AR, arabicHelp, arabicLegal } from '../apps/tv/src/i18n/ar';
import { EN_LICENCE } from '../apps/tv/src/i18n/en-licence';
import { EN_ONBOARDING } from '../apps/tv/src/i18n/en-onboarding';
import { EN_REMOTE } from '../apps/tv/src/i18n/en-remote';
import { EN_SETTINGS, englishHelp, englishLegal } from '../apps/tv/src/i18n/en-settings';
import { EN_TIPS } from '../apps/tv/src/i18n/en-tips';
import { EN_VIEWERS } from '../apps/tv/src/i18n/en-viewers';
import { HELP, LEGAL, LOADED, addEnglish } from '../apps/tv/src/i18n/loaded';

LOADED.ar = AR;
HELP.ar = arabicHelp;
LEGAL.ar = arabicLegal;
LEGAL.en = englishLegal;
addEnglish(EN_LICENCE);
addEnglish(EN_REMOTE);
addEnglish(EN_VIEWERS);
addEnglish(EN_SETTINGS);
addEnglish(EN_ONBOARDING);
addEnglish(EN_TIPS);
HELP.en = englishHelp;
