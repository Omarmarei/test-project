// Before each unit test file (vitest.config.ts's setupFiles): the TV app's Arabic catalog is in,
// as it is on a TV once ar.js has loaded (RELAY step 61d), and so are licence.js's English words,
// as once licence.js has (step 74a1). Tests then call `appI18n('ar-SA')` synchronously, as screens
// do once their catalog is in. The loading itself is tested in apps/tv/src/i18n/languages.test.ts
// and apps/tv/src/lazy/licence-file.test.ts. loaded.ts imports only the catalogs, so this costs
// every test file almost nothing.
import { AR } from '../apps/tv/src/i18n/ar';
import { EN_LICENCE } from '../apps/tv/src/i18n/en-licence';
import { LOADED, addEnglish } from '../apps/tv/src/i18n/loaded';

LOADED.ar = AR;
addEnglish(EN_LICENCE);
