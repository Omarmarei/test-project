/**
 * remote.js's English words (RELAY step 78a1): every word that only the phone remote's TV side
 * reads (apps/tv/src/remote/). remote.js carries them and adds them to the app's English when it
 * loads (`addEnglish` in ./loaded.ts), as licence.js adds its own (./en-licence.ts), so they cost
 * main.js nothing. Settings' row ("Phone remote", `settings.remote`) stays in ./en.ts: settings.js
 * reads it. ./en-licence.test.ts checks by the sources which file reads each key. Arabic keeps
 * every key in ./ar.ts.
 *
 * Imports nothing: the root project type-checks test/ and e2e/ without JSX (./loaded.ts).
 */
export const EN_REMOTE = {
  // The phone remote's screen (RELAY step 78a1). The phone page calls the feature "Phone remote" too (apps/web).
  'remote.title': 'Phone remote',
  'remote.what': 'Your phone becomes a remote and keyboard for this TV.',
  'remote.joining': 'Your phone is connecting…',
  'remote.reconnecting': "Can't reach the phone remote's service. Still trying…",
  'remote.private': 'What your phone and this TV send each other is encrypted between the two.',
  'remote.connected': 'Phone connected',
  'remote.connectedBody': 'Your phone stays connected after you close this screen.',
  'remote.away': "Your phone isn't connected right now. It comes back by itself.",
  'remote.left': 'Your phone closed its remote. Open the page again on your phone, or show a new code.',
  'remote.unavailable': "Couldn't start the phone remote. Check your internet connection and try again.",
  'remote.ended': 'This code has ended. Show a new code to connect a phone.',
  'remote.stopped': 'The phone remote stopped. Show a new code to connect a phone.',
  'remote.disconnect': 'Disconnect the phone',
  // A phone that came with the typed code (RELAY step 78a2b): the TV asks, with the six digits both show.
  'remote.allowTitle': 'Allow this phone?',
  'remote.allowBody': "A phone typed this TV's code. Allow it only if it shows this number:",
  'remote.allow': 'Allow',
  'remote.refuse': "Don't allow",
  // A taken phone asks to be kept as a helper (RELAY step 79a2): the alert's title and message; its buttons are "Allow" and "Don't allow".
  'remote.trustTitle': 'Keep {name} as a helper?',
  'remote.trustBody': 'A helper can add a source and change your favourites, groups, channels and some settings from anywhere while Lablo is open, never parental control. Allow it only if the phone shows {sas}.',
  // A helper's phone sent a source: the alert's message, with or without the name it gave. The title and "Add" are the pairing's (`pair.confirmTitle`, `pair.add`).
  'remote.addBody': "A helper's phone sent a source from this server: {server}. Lablo doesn't open it until you choose Add.",
  'remote.addNamed': "A helper's phone sent a source from this server: {server}. Its name: “{name}”. Lablo doesn't open it until you choose Add.",
  // The mark over every screen while a helper is connected (RELAY step 79b3b): a line per helper, so no plural forms.
  'remote.helperConnected': '{name} is connected',
  'remote.typeHere': 'Type on your phone',
  // While the phone's Mute is on and the TV's own remote can't end it (LG, step 96x).
  'remote.soundOff': 'Sound turned off from the phone',
} as const;

/** The keys of remote.js's English words: part of the app's `MessageKey` (./en.ts). */
export type RemoteKey = keyof typeof EN_REMOTE;
