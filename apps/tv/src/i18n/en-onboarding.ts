/**
 * Onboarding's English words that only onboarding.js reads (RELAY step 96a: the first start's
 * screens, apps/tv/src/onboarding/onboarding.ts). onboarding.js carries them and adds them to the
 * app's English when it opens (`addEnglish` in ./loaded.ts), as startup.js adds its own
 * (./en-viewers.ts), so they cost main.js nothing. A word another screen reads too (the form's
 * fields, the load's phases, "Add source", the done screen's counts) stays in main's ./en.ts.
 * ./en-licence.test.ts checks by the sources which file reads each key. Arabic keeps every key in
 * ./ar.ts.
 *
 * Imports nothing: the root project type-checks test/ and e2e/ without JSX (./loaded.ts).
 */
export const EN_ONBOARDING = {
  // Onboarding (RELAY step 13): the first start. Brand and format names (Xtream, M3U, XMLTV,
  // http://) are arguments, so they are isolated and the Arabic holds no Latin of its own. (The
  // first screen's titles are CHOOSE_LANGUAGE in ./index.ts, step 84a2: no file loads for them.)
  'onboarding.disclaimerTitle': 'Lablo is a player',
  'onboarding.disclaimerBody': 'Lablo provides no channels, films or other content, and it is not linked to any provider.',
  'onboarding.disclaimerAdd': 'To watch, add a playlist or a login from a provider you have the right to use. You are responsible for what you add.',
  'onboarding.understand': 'I understand',
  'onboarding.consentTitle': "Use this TV's ID for your backup?",
  // Since step 85a2 also the licence ID (step 72a, ADR-016 §A). Counsel's draft (Lablo-docs/omar-checklist.md §3).
  'onboarding.consentBody':
    "Lablo can use this TV's device ID to find and encrypt a backup of your sources and favourites, so they come back after an app update or a reset, and to make its licence ID. The ID itself never leaves your TV.",
  'onboarding.backupNote':
    "The backup is on by default and is encrypted on your TV before it is sent, so we can't read it. You can turn it off, or leave out your login details, in Settings.",
  'onboarding.consentNo': "If you don't allow it, Settings shows a backup code for you to note down instead.",
  // After consentNo (RELAY step 78x1b, decision 11). Counsel's draft (Lablo-docs/omar-checklist.md §3).
  'onboarding.consentTrial': 'Without it, this TV also has no free trial where Lablo needs a licence.',
  // Under the consent's buttons (step 33b3): they answer the TV ID only. The setup steps since step 85a2 (`FUNNEL_STEPS`).
  'onboarding.telemetryNote':
    'Lablo also sends anonymous usage and crash reports, and a few setup steps, to improve the app, never your links, logins or channel names. You can turn them off in Settings.',
  'onboarding.privacyNote': 'The full privacy policy is in Settings, under "About Lablo".',
  'onboarding.allow': 'Allow',
  'onboarding.notNow': 'Not now',
  'onboarding.sourceTitle': 'Add your source',
  // Step 96f1 (S2): what the provider's details look like, and where to find them.
  'onboarding.sourceBody':
    'Your provider sent you a playlist link, or a server address with a username and password, often by email or message. Lablo has no channels of its own.',
  'onboarding.xtream': '{name} login',
  'onboarding.xtreamHint': 'A server address, a username and a password',
  'onboarding.m3u': '{format} playlist link',
  'onboarding.m3uHint': 'A link to a playlist file',
  'onboarding.phone': 'Use your phone',
  'onboarding.phoneHint': 'Scan a code, then type the details on your phone',
  // The phone row's badge (step 96f1, S1): it is first and has the focus.
  'onboarding.easiest': 'Easiest',
  'onboarding.restore': 'Use a backup code',
  'onboarding.restoreHint': 'If Lablo backed up your sources before, type the code it showed',

  // "Restore with a backup code" at the first start (RELAY step 32d3c). The code itself is never
  // translated. (Its field's hint, `restore.fieldHint`, stays in ./en.ts: Settings reads it too.)
  'restore.title': 'Restore with a backup code',
  'restore.body': 'Type the code you noted down from {backup} in {settings}. It has {n, number} letters and digits.',
  'restore.field': 'Backup code',
  'restore.required': 'Type your backup code.',
  'restore.length': 'A backup code has {n, number} letters and digits. Check that none is missing or extra.',
  'restore.invalid': "This isn't a backup code. Check it against the one you noted down.",
  'restore.opening': 'Opening your backup…',
  'restore.openingBody': 'Lablo is looking for the backup of this code and opening it. This takes a few seconds.',
  'restore.none': 'No backup was found for this code. Check it and try again.',
  'restore.rate': 'Too many tries. Wait a few minutes, then try again.',
  'restore.status': 'The backup service had a problem. Try again in a few minutes.',

  // The done screen's button (the source is added; its other words are in ./en.ts).
  'done.start': 'Start watching',
  // Setup's "Good to know" (step 96j1, ux-pass L1): three keys, each beside its symbol (an OK keycap, the green and the
  // blue key's dots). `done.keyOk` is the keycap's text: the remote's OK key (in Arabic, an Arabic word: the catalogs
  // test refuses Latin letters there).
  'done.tipsTitle': 'Good to know',
  'done.keyOk': 'OK',
  'done.tipOk': 'Watch a channel',
  'done.tipGuide': 'Open the guide',
  'done.tipSearch': 'Search',
} as const;

/** The keys of onboarding.js's words: part of the app's `MessageKey` (./en.ts). */
export type OnboardingKey = keyof typeof EN_ONBOARDING;
