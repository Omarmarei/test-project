import type { MessageKey } from './en';
import { EN } from './en';
import { EN_GALLERY } from './en-gallery';
import { EN_LICENCE } from './en-licence';
import { EN_ONBOARDING } from './en-onboarding';
import { EN_REMOTE } from './en-remote';
import { EN_SEARCH } from './en-search';
import { EN_SETTINGS } from './en-settings';
import { EN_TIPS } from './en-tips';
import { EN_VIEWERS } from './en-viewers';

/**
 * Every English word: main's (./en.ts), licence.js's (./en-licence.ts), remote.js's
 * (./en-remote.ts), startup.js's (./en-viewers.ts), search.js's (./en-search.ts), tips.js's (./en-tips.ts) and Settings' (./en-settings.ts), as the
 * app has them once those files have loaded (RELAY steps 74a1, 78a1, 81c2, 82c1, 96i2 and 102c). For tests and e2e only: a module in main.js that
 * imported it would bring licence.js's words into main.js, which the build refuses (`APP_LAZY`).
 */
export const ENGLISH: Readonly<Record<MessageKey, string>> = { ...EN, ...EN_GALLERY, ...EN_LICENCE, ...EN_ONBOARDING, ...EN_REMOTE, ...EN_VIEWERS, ...EN_SEARCH, ...EN_TIPS, ...EN_SETTINGS };
