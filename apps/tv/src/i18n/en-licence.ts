/**
 * licence.js's English words (RELAY step 74a1): every word that only the licence's screens read
 * (apps/tv/src/licence/screens/: the Licence page, the Lablo code, Your TVs, the link screen, "Add a
 * TV", the lock card, and from step 74 the Buy screen). licence.js carries them and adds them to
 * the app's English when it loads (`addEnglish` in ./loaded.ts), as ar.js adds Arabic, so they cost
 * main.js nothing. Main's licence word, the live header's countdown (`licence.chip`), stays in
 * ./en.ts. ./en-licence.test.ts checks by the sources which file reads each key. Arabic keeps every
 * key in ./ar.ts (ar.js is a file of its own already).
 *
 * Imports nothing: the root project type-checks test/ and e2e/ without JSX (./loaded.ts).
 */
export const EN_LICENCE = {
  // Settings › "Licence" and the lock card (RELAY steps 72b and 72c).
  'licence.trial': 'Free trial',
  'licence.pass': '1-year pass',
  'licence.lifetime': 'Lifetime licence',
  'licence.locked': 'Lablo is locked',
  'licence.exempt': 'No licence needed',
  'licence.unknown': 'Checking your licence',
  'licence.left': '{n, plural, one {# day left, until {date}.} other {# days left, until {date}.}}',
  'licence.until': 'Until {date}.',
  'licence.forever': 'It has no end date.',
  'licence.over': 'Your trial or pass has ended.',
  'licence.unchecked': "Lablo couldn't check your licence for too long. Connect the TV to the internet, then choose Check now.",
  'licence.exemptLine': 'Lablo needs no licence here for now.',
  'licence.unknownLine': "Lablo hasn't checked your licence yet.",
  'licence.seats': 'TVs on this licence: {n} of {max}',
  'licence.check': 'Check now',
  'licence.checking': 'Checking…',
  'licence.checked': 'Checked just now.',
  'licence.checkFailed': "Lablo couldn't check it. Try again later.",
  // The Lablo code (step 73a): made from the Licence page, shown once, then after the PIN.
  'licence.make': 'Make a Lablo code',
  'licence.show': 'Show the Lablo code',
  'licence.about': 'A Lablo code says these TVs are yours, with no email. Up to 5 TVs share one licence.',
  'licence.codeElsewhere': "This TV's Lablo code isn't kept on it. You'll find it on your other TVs, in Settings › Licence.",
  'licence.making': 'Making your Lablo code…',
  'licence.makeFailed': "Lablo couldn't make the code. Try again later.",
  'licence.makeConflict': "Lablo couldn't add this TV: its code has 5 TVs already, or this TV is on another code.",
  'licence.codeTitle': 'Your Lablo code',
  'licence.codeBody': "Note it down or take a photo of it. It says these TVs are yours: you'll type it to add a TV to your licence, or to get your licence back on a new TV.",
  'licence.codeLater': 'You can see it again in Settings › Licence, after your parental PIN if you set one.',
  'licence.codeDone': 'Done',
  // Your TVs (RELAY step 73b1).
  'licence.add': 'Add this TV',
  'licence.join': 'Type a Lablo code',
  'licence.tvs': 'Your TVs',
  'licence.codeKept': "This TV keeps a Lablo code but isn't on it. Add it again, or type another code.",
  'licence.adding': 'Adding this TV…',
  'licence.addFailed': "Lablo couldn't add this TV. Try again later.",
  'licence.joined': 'This TV is on your Lablo code now.',
  'licence.joinBody': "You'll find it on your other TVs, in Settings › Licence. It has {n, number} letters and digits.",
  'licence.joinField': 'Lablo code',
  'licence.joinRequired': 'Type your Lablo code.',
  'licence.joinLength': 'A Lablo code has {n, number} letters and digits. Check that none is missing or extra.',
  'licence.joinInvalid': "This isn't a Lablo code. Check it against the one on your other TV.",
  'licence.joiningBody': 'This takes a few seconds.',
  'licence.joinUnknown': 'No TVs use this code. Check it and try again.',
  'licence.joinFull': 'This code has 5 TVs already. Remove one to add this TV.',
  'licence.joinElsewhere': 'This TV is on another Lablo code. Remove it there first, in Your TVs.',
  'licence.seeTvs': 'See the TVs',
  'licence.tvsLoading': 'Loading your TVs…',
  'licence.tvsFailed': "Lablo couldn't load your TVs. Try again later.",
  'licence.tvUnnamed': 'A TV',
  'licence.tvSelf': 'This TV',
  'licence.tvAdded': 'Added {date}',
  'licence.removeTitle': 'Remove {name}?',
  'licence.removeSelf': 'Remove this TV?',
  'licence.removeBody': 'It loses this licence at its next check. It can be added again with the Lablo code.',
  'licence.removeSelfBody': 'This TV loses this licence now. You can add it again with the Lablo code.',
  'licence.remove': 'Remove',
  'licence.removing': 'Removing…',
  'licence.removeFailed': "Lablo couldn't remove it. Try again later.",
  // The link screen (RELAY step 73b2a): a phone sends the Lablo code to this TV.
  'licence.have': 'I have a Lablo code',
  'licence.linkTitle': 'Add this TV to your Lablo code',
  'licence.linkPhone': 'Your phone then asks for your Lablo code.',
  'licence.linkPrivate': 'Your Lablo code is encrypted on your phone. Only this TV can read it.',
  'licence.linkType': 'Type the Lablo code instead',
  // Your TVs › "Add a TV" (RELAY step 73b2b2): this TV sends the Lablo code to a new TV's link code.
  'licence.linkTv': "Or on a TV that's on the code: Settings › Licence › Your TVs › Add a TV.",
  'licence.addTv': 'Add a TV',
  'licence.addTvBody': 'On the new TV, choose I already have a licence, or Settings › Licence › I have a Lablo code. Then type here the code it shows.',
  'licence.addTvField': 'Code on the new TV',
  'licence.addTvRequired': 'Type the code the new TV shows.',
  'licence.addTvLength': 'The code has {n, number} letters and digits. Check that none is missing or extra.',
  'licence.addTvInvalid': "This isn't the new TV's code. Check it and try again.",
  'licence.send': 'Send',
  'licence.sending': 'Sending your Lablo code…',
  'licence.addTvWaiting': 'Waiting for the new TV…',
  'licence.addTvReceived': 'The new TV has it. Adding it to your Lablo code…',
  'licence.addTvAdded': 'TV added',
  'licence.addTvJoined': 'The new TV is on your Lablo code now.',
  'licence.addTvUnknown': 'No TV shows this code. Check it on the new TV and try again.',
  'licence.addTvNewCode': "This code can't be used anymore. Show a new code on the new TV, then type it here.",
  'licence.addTvRate': 'Too many tries. Try again in a few minutes.',
  'licence.addTvFailed': "Lablo couldn't send the code. Check the internet connection, then try again.",
  'licence.addTvFull': 'Your Lablo code has 5 TVs already. Remove one in Your TVs first.',
  'licence.addTvElsewhere': 'The new TV is on another Lablo code. Remove it from that code first.',
  'licence.addTvJoinFailed': "The new TV couldn't join. Check its internet connection, then show a new code on it.",
  // The lock card (RELAY step 72c).
  'lock.over': 'Your trial or pass has ended. Buy a licence to keep watching, or add this TV to a licence you have.',
  'lock.open': 'Settings, Check the connection, Help and your backup stay open.',
  'lock.buy': 'Buy',
  'lock.have': 'I already have a licence',
} as const;

/** The keys of licence.js's English words: part of the app's `MessageKey` (./en.ts). */
export type LicenceKey = keyof typeof EN_LICENCE;
