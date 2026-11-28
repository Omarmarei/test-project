// Build fixture (RELAY step 61d): two lazy files that share nothing main doesn't have, as
// settings.js and ar.js: each needs only main.js, so both load, at the same time too.
import { count, tick } from './shared';

tick();
(globalThis as unknown as { fixture: unknown }).fixture = {
  part: (from: string) => import('./lazy-part').then((m) => m.describe(from)),
  words: () => import('./lazy-words').then((m) => m.WORDS.hello),
  count: () => count,
};
