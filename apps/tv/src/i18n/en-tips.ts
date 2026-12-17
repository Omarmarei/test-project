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
  // The TV's first PIN kept (`kids-after-pin`): "Profiles" (`settings.viewerList`) and its "Add a kids profile" (`viewers.addKids`).
  'tips.kids.title': 'A profile for children',
  'tips.kids.body': 'Add a kids profile in Profiles: it shows only the groups you choose, and your PIN guards the rest.',
  // The first "Still watching?" (`sleep-after-still`): "Player"'s "Sleep timer" (`settings.player`, `playerSettings.sleep`).
  'tips.sleep.title': 'Set a sleep timer',
  'tips.sleep.body': 'Dozing off while you watch? The sleep timer in Player stops playback after half an hour to two hours.',
  // The first phone taken (`helper-after-remote`): "Family helpers" (`settings.helpers`); a phone asks to help from its page (`helpers.none`).
  'tips.helper.title': 'Let your phone help',
  'tips.helper.body': 'Allow your phone as a helper and it can add a source and change favourites, groups and channels from anywhere while Lablo is open. It asks from its page.',
  // The key strip over a live channel's timeline (`catchup-keys`, step 96o2b, ux-pass W1): "◀ Rewind · OK Pause", the
  // keys drawn, each with what it does there; the keys' names are for a screen reader.
  'tips.liveRewind.left': 'Rewind',
  'tips.liveRewind.ok': 'Pause',
  'tips.key.left': 'Left',
  'tips.key.ok': 'OK',
  // The key strip over the info bar (`colour-keys`, step 96o3, ux-pass W2), the first time the focus rests on a button
  // with a colour key's mark ("Previous channel" yellow, "Favourites" red): one line, no keys drawn.
  'tips.colourKeys': 'Coloured marks match the coloured keys on your remote',
  // "What's new" after an update (step 96i5, ../tips/whats-new.ts): its title names the version; its lines are
  // `whatsNew.<version>.<n>` keys, written out here when a version has some. OK ends it ("Show me" too when it names a row).
  'whatsNew.title': 'New in Lablo {version}',
  'whatsNew.ok': 'OK',
  // The prayer offer (step 96j3, `prayer-offer`) on an Arabic or Gulf TV with no city: its first button is the TV country's
  // main city by name (cities.js' words), then "Another city" (the city picker) and "Not now"; with no city for the country,
  // "Choose your city". A city picked: "Prayer times are on", the city in `{city}` as Settings › "Prayer times" shows it.
  'prayerOffer.title': 'Prayer times for your city',
  'prayerOffer.body': "Lablo can show the day's prayer times and a short notice at each prayer. Pick your city once.",
  'prayerOffer.other': 'Another city',
  'prayerOffer.choose': 'Choose your city',
  'prayerOffer.done': 'Prayer times are on',
  'prayerOffer.doneBody': "A notice shows at each prayer time in {city}. The day's times are in Prayer times, in Settings.",
  // Its Ramadan card (step 96j4, `prayer-ramadan`), on a start in Ramadan: "Choose your city" (the picker) and "Not now";
  // a city picked stores the same as the offer, and says "Prayer times are on".
  'prayerRamadan.title': 'Iftar and Suhoor beside the clock',
  'prayerRamadan.body': 'Pick your city once, and Lablo shows the time left to Iftar and to the end of Suhoor beside the clock, with a short notice at each prayer.',
  // The welcome tour (step 96j5, ../tips/tips.ts' `welcomeCards`): three cards after the first channel, each one short line
  // under "Welcome to Lablo (1 of 3)". Every card's "Show me" (`tips.showMe`) opens its feature and ends the tour: the phone
  // card "Phone remote" (`settings.remote`), the prayer card the prayer offer, the follow card "My teams" (`settings.follows`),
  // the last card "Profiles" (`settings.viewerList`). "Next" goes on, "Skip" (BACK too) ends the tour, the last card's "Done" ends it.
  'welcome.title': 'Welcome to Lablo ({n} of {count})',
  'welcome.phone': 'Use your phone as a remote and a keyboard.',
  'welcome.prayer': 'Prayer times and a notice at each prayer, for your city.',
  'welcome.follow': 'Follow your teams and shows in My teams.',
  'welcome.viewers': 'A profile for each person, children included.',
  'tips.next': 'Next',
  'tips.skip': 'Skip',
  'tips.done': 'Done',
} as const;

/** The keys of tips.js's English words: part of the app's `MessageKey` (./en.ts). */
export type TipsKey = keyof typeof EN_TIPS;
