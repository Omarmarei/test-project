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
  // The consent in plain words (step 96y, S5): counsel's drafts (`COUNSEL_PENDING` in ./counsel.ts, Lablo-docs/omar-checklist.md §3).
  // The trial's weeks (=0: under one) where a lock may come, the backup alone elsewhere, as the button's "no free trial".
  'onboarding.consentTitle': "Allow Lablo to use this TV's ID?",
  'onboarding.consentTrial':
    '{weeks, plural, =0 {It starts your free trial} one {It starts your #-week free trial} other {It starts your #-week free trial}} and keeps an encrypted backup of your channels and favourites.',
  'onboarding.consentBackup': 'It keeps an encrypted backup of your channels and favourites.',
  'onboarding.consentId': 'The ID never leaves this TV.',
  // Under the consent's buttons (step 33b3): they answer the TV ID only. The setup steps since step 85a2 (`FUNNEL_STEPS`), the policy's place since 96y.
  'onboarding.telemetryNote':
    'Lablo also sends anonymous usage and crash reports, and a few setup steps, never your links, logins or channel names. You can turn them off in Settings; the privacy policy is there too, under "About Lablo".',
  'onboarding.allow': 'Allow',
  'onboarding.notNow': 'Not now',
  'onboarding.notNowNoTrial': 'Not now (no free trial)',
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
  // Whose code it is (step 98f2): under `restore.body`, before anything is typed.
  'restore.own': 'Use only a code from a TV of your own. Anyone who knows the code can open what is backed up under it, the sources you add later too.',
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
