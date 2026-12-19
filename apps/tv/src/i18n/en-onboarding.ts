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
  // Where Lablo isn't offered, setup stops after the language.
  'onboarding.closedTitle': "Lablo isn't offered in this TV's country yet",
  'onboarding.closedBody': "The country comes from this TV's store. For now, Lablo can't be set up on this TV.",
  'onboarding.closedLanguage': 'Language',
  // The terms: the ten key points are the legal text's (@lablo/protocol's legal-key-*.ts).
  'agree.title': 'The terms of use in ten points',
  'agree.changedTitle': 'The terms of use have changed',
  'agree.declare': 'By pressing "{agree}" you agree to the terms of use. You also say that you are of full age where you live, or that a parent or guardian agrees, and that you live in a country where Lablo is offered.',
  'agree.yes': 'I agree',
  'agree.read': 'Read everything',
  'agree.old': 'Keep the old terms',
  'agree.later': 'Not now',
  'agree.before': 'Read the old terms',
  'agree.keepNote': 'You have a licence, so you may choose "{old}": nothing is taken from you.',
  'agree.laterNote': 'With "{later}", the old terms hold for {days} more days. After that, Lablo needs your agreement to go on.',
  'agree.overNote': 'The {days} days of the old terms are over. To go on, Lablo needs your agreement.',
  'agree.scan': 'To print or keep the terms: {address}',
  'abroad.title': 'May Lablo keep your data outside your country?',
  'abroad.body': 'What Lablo keeps about this TV is kept in Germany and the United States, not in your country.',
  'abroad.why': 'Lablo needs this to work. The privacy policy says what is kept, and for how long.',
  'abroad.yes': 'Yes, keep it there',
  'abroad.no': 'No',
  'abroad.noTitle': "Without this, Lablo can't be used here",
  'abroad.noBody': "Lablo's servers are only in those countries. Your answers have not been sent. You can go back and say yes, or leave Lablo.",
  'abroad.back': 'Back',
  'policy.title': 'The privacy policy has changed',
  'policy.body': 'You can read it now, or at any time in Settings, under "About Lablo".',
  'policy.ok': 'OK',
  'policy.read': 'Read it',
  // "Is Lablo new on this TV?", the free trial's question and "Your choices": each asks about one thing, and says what is
  // made of the TV's ID. Counsel's drafts (`COUNSEL_PENDING` in ./counsel.ts, Lablo-docs/omar-checklist.md §3). The `before`
  // words are for a TV whose profile came back from a backup.
  'used.title': 'Is Lablo new on this TV?',
  'used.new': 'New here',
  'used.newHint': 'Set up Lablo from the start',
  'used.before': 'I used Lablo on this TV before',
  'used.beforeHint': "Looks for this TV's backup. For this search only, Lablo makes a number from the TV's ID and sends that number, not the ID.",
  'used.none': 'No backup was found for this TV. Choose "{new}" to set it up.',
  'used.noId': 'This TV didn\'t give Lablo an ID, so there is no backup to look for. Choose "{new}" to set it up.',
  'trial.title': '{weeks, plural, =0 {Start your free trial?} one {Start your #-week free trial?} other {Start your #-week free trial?}}',
  'trial.why': "It is once for each TV, so Lablo needs a number made from this TV's ID. Lablo sends that number, not the ID.",
  'trial.without': 'Without it there is no free trial. You can say yes later, on the {licence} page in {settings}, or buy without a trial.',
  'trial.yes': 'Start the trial',
  'trial.no': 'Not now (no free trial)',
  'trial.beforeTitle': 'Let Lablo recognise this TV?',
  'trial.beforeWhy': "It may have had its free trial, or be on a licence. To recognise it, Lablo needs a number made from this TV's ID. Lablo sends that number, not the ID.",
  'trial.beforeWithout': 'Without it Lablo counts this TV as a new one, with no free trial.',
  'trial.beforeYes': 'Yes, use the number',
  'choices.title': 'Your choices',
  'choices.body': 'Each is off until you turn it on. You can change both later in {settings}.',
  'choices.backup': 'Keep an encrypted backup',
  'choices.backupHint': "Your sources, favourites, history and settings, for after a reset. A number made from this TV's ID finds it again.",
  'choices.backupBefore': "Left off, the backup Lablo has of this TV is deleted. Turned on, it stays, and a number made from this TV's ID finds it again.",
  'choices.reports': 'Send usage and crash reports',
  'choices.reportsHint': 'How Lablo runs and which parts are used, under a random number that changes every 30 days. Never your links, logins or channel names.',
  'choices.on': 'On',
  'choices.off': 'Off',
  // Under "Your choices": the policy's place (step 96y).
  'onboarding.policyNote': 'The privacy policy is in Settings, under "About Lablo".',
  'onboarding.sourceTitle': 'Add your source',
  // Step 96f1 (S2): what the provider's details look like, and where to find them.
  'onboarding.sourceBody':
    'Your provider sent you a playlist link, or a server address with a username and password, often by email or message. Lablo has no channels of its own.',
  'onboarding.xtream': '{name} login',
  'onboarding.xtreamHint': 'A server address, a username and a password',
  'onboarding.m3u': '{format} playlist link',
  'onboarding.m3uHint': 'A link to a playlist file',
  // A phone's or tablet's own file (step 103a2b): the system's file picker.
  'onboarding.file': '{format} file on this device',
  'onboarding.fileHint': 'A playlist file your provider sent, saved on this device',
  'onboarding.phone': 'Use your phone',
  'onboarding.phoneHint': 'Scan a code, then type the details on your phone',
  // The phone row's badge (step 96f1, S1): it is first and has the focus.
  'onboarding.easiest': 'Easiest',
  'onboarding.restore': 'Use a backup code',
  'onboarding.restoreHint': 'If Lablo backed up your sources before, type the code it showed',

  // "I used Lablo on this TV before": its look-up.
  'backup.lookingTitle': 'Looking for your backup',
  'backup.lookingBody': 'Lablo is checking whether this TV has a backup of your sources. This takes a few seconds.',
  'backup.skip': 'Skip',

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
