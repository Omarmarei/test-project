/**
 * tips.js's English words (RELAY step 96i2, docs/design/ux-pass.md L2): the one-time tips' cards.
 * tips.js carries them and adds them to the app's English when it loads (`addEnglish` in
 * ./loaded.ts), as remote.js adds its own (./en-remote.ts), so they cost main.js nothing.
 * ./en-licence.test.ts checks by the sources which file reads each key. Arabic, French and Spanish
 * keep every key in their own catalogs.
 *
 * Imports nothing: the root project type-checks test/ and e2e/ without JSX (./loaded.ts).
 */
export const EN_TIPS = {
  // Every tip's two buttons: "Show me" opens the feature, "Not now" (and BACK) ends the tip for good.
  'tips.showMe': 'Show me',
  'tips.later': 'Not now',
  // After the first reminder set (`follow-after-reminder`): "My teams" (Settings' row, `settings.follows`).
  'tips.follow.title': 'Follow your teams',
  'tips.follow.body': 'Follow a team or a show in My teams: Lablo lists every programme to come that names it.',
  // The second time the TV's own keyboard opened in a start (`keyboard-phone`, step 96i3): "Phone remote" (`settings.remote`).
  'tips.keyboard.title': 'Type with your phone',
  'tips.keyboard.body': 'Typing with the remote takes a while. With Phone remote, your phone types for the TV: scan the code once, then type there.',
  // The TV's first PIN kept (`kids-after-pin`): "Profiles" (`settings.viewerList`) and its "Set as kids" (`viewers.makeKids`).
  'tips.kids.title': 'A profile for children',
  'tips.kids.body': 'Add a profile in Profiles and set it as kids: it shows only the groups you choose, and your PIN guards the rest.',
  // The first "Still watching?" (`sleep-after-still`): "Player"'s "Sleep timer" (`settings.player`, `playerSettings.sleep`).
  'tips.sleep.title': 'Set a sleep timer',
  'tips.sleep.body': 'Dozing off while you watch? The sleep timer in Player stops playback after half an hour to two hours.',
  // The first phone taken (`helper-after-remote`): "Trusted phones" (`settings.helpers`); a phone asks to help from its page (`helpers.none`).
  'tips.helper.title': 'Let your phone help',
  'tips.helper.body': 'Allow your phone as a helper and it can change favourites, groups and channels from anywhere while Lablo is open. It asks from its page.',
  // "What's new" after an update (step 96i5, ../tips/whats-new.ts): its title names the version; its lines are
  // `whatsNew.<version>.<n>` keys, written out here when a version has some. OK ends it ("Show me" too when it names a row).
  'whatsNew.title': 'New in Lablo {version}',
  'whatsNew.ok': 'OK',
} as const;

/** The keys of tips.js's English words: part of the app's `MessageKey` (./en.ts). */
export type TipsKey = keyof typeof EN_TIPS;
