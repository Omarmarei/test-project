import type { introOn as IntroOn, showDevScreen as DevScreens, tourOn as TourOn, whatsNewFixture as WhatsNewFixture } from './dev-screens';

/**
 * The store build's stand-in for dev-screens.tsx (RELAY step 35b): no developer screen, so
 * `?screen=` starts the app as a TV does. tools/build swaps it in for every TV build but the test
 * copy (`STORE_SWAPS`); its type keeps the two alike.
 */
export const showDevScreen: typeof DevScreens = () => false;

/** No "What's new" test entry (step 96i5): only `WHATS_NEW`'s own. */
export const whatsNewFixture: typeof WhatsNewFixture = () => null;

/** The welcome tour always may show (step 96j5): only the dev server and the test copy ask `?tour=on`. */
export const tourOn: typeof TourOn = () => true;

/** The one viewer's intro always may show (step 96w): only the dev server and the test copy ask `?intro=on`. */
export const introOn: typeof IntroOn = () => true;
