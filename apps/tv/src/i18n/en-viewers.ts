/**
 * The viewers' English words that only startup.js reads (RELAY step 81c2: the "Who's watching?"
 * picker at the start, apps/tv/src/startup/). startup.js carries them and adds them to the app's
 * English when it opens (`addEnglish` in ./loaded.ts), as remote.js adds its own
 * (./en-remote.ts), so they cost main.js nothing. ./en-licence.test.ts checks by the sources which
 * file reads each key. Arabic keeps every key in ./ar.ts.
 *
 * Imports nothing: the root project type-checks test/ and e2e/ without JSX (./loaded.ts).
 */
export const EN_VIEWERS = {
  // The picker's title (RELAY step 81c2): asked at each start when the TV has more than one viewer.
  'viewers.pickTitle': "Who's watching?",
  // A viewer with no name of its own, by its place among the TV's viewers (the first is the main one).
  'viewers.defaultName': 'Viewer {n}',
  // Under a kids viewer's name.
  'viewers.kids': 'Kids',
} as const;

/** The keys of startup.js's viewer words: part of the app's `MessageKey` (./en.ts). */
export type ViewersKey = keyof typeof EN_VIEWERS;
