import type { MessageKey } from './en';
import { EN } from './en';
import { EN_LICENCE } from './en-licence';
import { EN_REMOTE } from './en-remote';
import { EN_VIEWERS } from './en-viewers';

/**
 * Every English word: main's (./en.ts), licence.js's (./en-licence.ts), remote.js's
 * (./en-remote.ts) and startup.js's (./en-viewers.ts), as the app has them once those files have
 * loaded (RELAY steps 74a1, 78a1 and 81c2). For tests and e2e only: a module in main.js that
 * imported it would bring licence.js's words into main.js, which the build refuses (`APP_LAZY`).
 */
export const ENGLISH: Readonly<Record<MessageKey, string>> = { ...EN, ...EN_LICENCE, ...EN_REMOTE, ...EN_VIEWERS };
