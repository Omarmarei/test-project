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
  // The picker's title in the one viewer's intro as setup ends (RELAY step 96w; `viewers.intro` under it), and its button.
  'viewers.introTitle': 'This is you. Add the people who watch?',
  'viewers.introStart': 'Start watching',
  // A viewer with no name of its own: the main one (step 96w), then the others by their place among the TV's viewers.
  'viewers.me': 'Me',
  'viewers.defaultName': 'Profile {n}',
  // Under a kids viewer's name.
  'viewers.kids': 'Kids',
  // The picker's last tile, under a "+" (RELAY step 96v): a new adult viewer.
  'viewers.addTile': 'Add',
  // Settings › "Viewers" (RELAY step 81d1): the line under each viewer's name (the main one, kids or adult, then the one watching).
  'viewers.main': 'Main profile',
  'viewers.adult': 'Adult',
  // A kids viewer's (RELAY step 96v): {n} counts the lists and groups it may open.
  'viewers.kidsAllowed': 'Kids · {n, plural, one {# group allowed} other {# groups allowed}}',
  'viewers.kidsNone': 'Kids · Nothing allowed yet',
  'viewers.watching': 'Watching now',
  // The line under the page's header: what it is for, a TV with every viewer it keeps, a change that didn't go through.
  'viewers.intro': 'Each profile has its own favourites, lists and where they stopped. Press OK on one to change it.',
  // In its place while adults' starts ask the PIN (RELAY step 96u2); {parental} is "Parental control".
  'viewers.introPin': 'Adult profiles ask the PIN at each start. You can turn that off in {parental}.',
  'viewers.full': 'A TV keeps up to {n} profiles.',
  'viewers.failed': "That change wasn't saved. Try again.",
  'viewers.readFailed': "The profiles couldn't be read.",
  // The last two rows (the kids one: RELAY step 96v), their form's title, and the menu's actions.
  'viewers.add': 'Add a profile',
  'viewers.addKids': 'Add a kids profile',
  'viewers.rename': 'Rename',
  'viewers.colour': 'Colour',
  'viewers.avatar': 'Picture',
  'viewers.remove': 'Remove',
  // The menu's kind for viewers 2 to 5 (RELAY step 81d2a), before "Remove": only the PIN leaves kids.
  'viewers.makeKids': 'Set as kids',
  'viewers.makeAdult': 'Set as adult',
  // The name field: what the viewers call each other, not a full name.
  'viewers.name': 'Nickname',
  // Under it: an empty name shows as the default one ({name}: "Viewer 2").
  'viewers.nameHint': 'Leave it empty for “{name}”',
  // The colours' dialog, and each colour's spoken name.
  'viewers.colourTitle': 'Pick a colour',
  'viewers.colourN': 'Colour {n}',
  // The pictures' dialog (RELAY step 96w), each picture's spoken name, and the first choice's: the profile's letter, no picture.
  'viewers.avatarTitle': 'Pick a picture',
  'viewers.avatarN': 'Picture {n}',
  'viewers.avatarNone': 'No picture',
  // Removing a viewer: everything of its own goes with it.
  'viewers.removeTitle': 'Remove {name}?',
  'viewers.removeBody': 'Their favourites, lists and places go with them.',
  // A kids viewer's allow-list (RELAY step 81d2b): the menu's action, the page's title ({name}: the viewer's), the line under it, each row's state, a list's line, a failed read.
  'viewers.allowList': 'What they can watch',
  'viewers.allowTitle': 'What {name} can watch',
  'viewers.allowIntro': 'Select a list or a group to allow it or not. Kids see only what is allowed.',
  // In its place while nothing is allowed (RELAY step 96v): the page opens by itself for a new kids viewer.
  'viewers.allowFirst': 'Choose what {name} can watch. Nothing is allowed yet.',
  'viewers.allowed': 'Allowed',
  'viewers.notAllowed': 'Not allowed',
  'viewers.ownList': 'Their own list',
  'viewers.allowReadFailed': "The groups couldn't be read.",

  // startup.js's "Welcome back" (apps/tv/src/backup/BackupStartApp.tsx; moved here in RELAY step 102c, for room in main.js):
  // the backup's look-up at a start with no profile (RELAY step 32c2), and the restore's welcome.
  'backup.welcomeTitle': 'Welcome back',
  'backup.welcomeBody': 'Your sources, favourites and settings are back. Your channels are loading now.',
  // No source loads by itself: each is a file to send again or needs its login (RELAY step 32d4b).
  'backup.welcomeBack': 'Your sources, favourites and settings are back.',
  'backup.welcomeFiles': 'Files sent from your phone need to be sent again: in {settings}, open {sources}, then {add}.',
  // A backup made without logins and links (RELAY step 32d4b): the sources screen opens next.
  // The user's TV guides without their link (RELAY step 32d4c): where they are when Sources opens next, or that Guide sources does.
  'backup.welcomeGuides': '{n, plural, one {One TV guide needs its link again} other {# TV guides need their links again}}: in {settings}, open {guides}.',
  'backup.welcomeGuidesNext': '{n, plural, one {One TV guide needs its link again} other {# TV guides need their links again}}: {guides} in {settings} opens next.',
  'backup.welcomeLogins':
    '{n, plural, one {One source needs its login or link again} other {# sources need their logins or links again}}: {sources} in {settings} opens next.',
} as const;

/** The keys of startup.js's words (the viewers' and "Welcome back"'s): part of the app's `MessageKey` (./en.ts). */
export type ViewersKey = keyof typeof EN_VIEWERS;
