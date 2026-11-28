// Before each unit test file (vitest.config.ts's setupFiles): the TV app's Arabic catalog is in,
// as it is on a TV once ar.js has loaded (RELAY step 61d). Tests then call `appI18n('ar-SA')`
// synchronously, as screens do once their catalog is in. The loading itself is tested in
// apps/tv/src/i18n/languages.test.ts. loaded.ts imports only the catalogs, so this costs every
// test file almost nothing.
import { AR } from '../apps/tv/src/i18n/ar';
import { LOADED } from '../apps/tv/src/i18n/loaded';

LOADED.ar = AR;
