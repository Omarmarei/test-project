import type { MessageKey } from './en';
import { EN } from './en';
import { EN_LICENCE } from './en-licence';
import { EN_REMOTE } from './en-remote';

/**
 * Every English word: main's (./en.ts), licence.js's (./en-licence.ts) and remote.js's
 * (./en-remote.ts), as the app has them once those files have loaded (RELAY steps 74a1 and 78a1). For tests and e2e only: a module in main.js that
 * imported it would bring licence.js's words into main.js, which the build refuses (`APP_LAZY`).
 */
export const ENGLISH: Readonly<Record<MessageKey, string>> = { ...EN, ...EN_LICENCE, ...EN_REMOTE };
