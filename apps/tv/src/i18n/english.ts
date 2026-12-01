import type { MessageKey } from './en';
import { EN } from './en';
import { EN_LICENCE } from './en-licence';

/**
 * Every English word: main's (./en.ts) and licence.js's (./en-licence.ts), as the app has them
 * once licence.js has loaded (RELAY step 74a1). For tests and e2e only: a module in main.js that
 * imported it would bring licence.js's words into main.js, which the build refuses (`APP_LAZY`).
 */
export const ENGLISH: Readonly<Record<MessageKey, string>> = { ...EN, ...EN_LICENCE };
