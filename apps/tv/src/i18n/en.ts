import type { LicenceKey } from './en-licence';
import type { RemoteKey } from './en-remote';
import type { SettingsKey } from './en-settings';
import type { ViewersKey } from './en-viewers';

/**
 * The English catalog: the source of every UI string and the fallback (RELAY step 12, ADR-011).
 * Messages use the ICU subset in `@lablo/ui`'s message.ts: `{name}`, `{n, plural, …}` with `#`,
 * `{x, select, …}`. Keys are `area.what`. ar.ts must have the same keys (tsc) with the same
 * arguments, and its plurals must give all six Arabic forms (`catalogs.test.ts`).
 *
 * main.js holds this part. The words only a lazy file reads live in that file: licence.js's in
 * ./en-licence.ts (RELAY step 74a1), remote.js's in ./en-remote.ts (step 78a1) and startup.js's in
 * ./en-viewers.ts (step 81c2), each added when its file loads (./loaded.ts). Settings' words are a
 * lazy file of their own, en-settings.js (./en-settings.ts, step 82c1), which main asks for beside
 * settings.js. `MessageKey` has every part.
 */
export const EN = {
  // The component gallery (?screen=gallery).
  'gallery.title': 'Components',
  'gallery.channelCount': '{n, plural, one {# channel} other {# channels}}',
  'gallery.selected': 'Selected: {what}',
  'gallery.pressOk': 'Press OK on any item',
  'gallery.guideTitle': 'TV guide',
  'gallery.continueWatching': 'Continue watching',
  'gallery.status': 'Progress and status',
  'gallery.loading': 'Loading channels',
  'gallery.guideUpdated': 'Guide updated',
  'gallery.timeline': 'Media timeline',
  'gallery.playMessage': 'Playback arrives with the player. This is the Dialog component.',

  // Actions.
  'action.play': 'Play',
  'action.favourite': 'Add to favourites',
  'action.removeSource': 'Remove source',
  'action.record': 'Record',
  'action.cancel': 'Cancel',
  'action.close': 'Close',

  // Channel categories of our own (a provider's category names are its data).
  'category.all': 'All channels',
  'category.favourites': 'Favourites',
  'category.sports': 'Sports',
  'category.news': 'News',
  'category.movies': 'Movies',
  'category.kids': 'Kids',
  'category.documentaries': 'Documentaries',
  'category.music': 'Music',
  'category.radio': 'Radio',

  // The guide.
  'guide.next': 'Next',
  'guide.none': 'No guide for this channel',
  'guide.noInfo': 'No information',
  /** A placeholder cell's text at "Guide density: Compact" (step 82e): its 30-minute cells are 206 px. */
  'guide.noInfoShort': 'No info',
  // The guide screen (RELAY step 23c): the live screen's header button, and the screen's title.
  'guide.open': 'Guide',
  'guide.title': 'Guide',
  // The programme details (RELAY step 24a): a dialog over the guide.
  'details.archive': 'From the start',
  'details.watch': 'Watch the channel',
  'details.close': 'Close',
  'details.mapping': 'Guide channel',
  'details.length': '{n, plural, one {# minute} other {# minutes}}',
  'details.noDescription': 'No description',
  'details.failed': "Couldn't read the details.",
  // "Remind me" on a programme to come (step 68b1; "Reminder set" once it has one: OK takes it out), and the cap's line (`MAX_REMINDERS`).
  'details.remind': 'Remind me',
  'details.reminded': 'Reminder set',
  'details.remindersFull': '{n, plural, one {You have # reminder. Remove it to add another.} other {You have # reminders. Remove one to add another.}}',
  // A reminder's alert (step 68b1): its title, then what is on where and when.
  'reminder.soon': 'Starting in 1 minute',
  'reminder.onNow': 'On now',
  'reminder.message': '{title} on {channel}, {times}.',
  'reminder.untitled': 'A programme on {channel}, {times}.',
  'reminder.watch': 'Watch',
  'reminder.dismiss': 'Dismiss',
  'reminders.untitled': 'No title',
  // "Coming up for you"'s tile caption before its time (step 84f: French's "Aujourd'hui 18 h 08" was cut at
  // Larger text; "My teams" keeps the long word, in en-settings.ts).
  'home.today': 'Today',

  // Badges.
  'badge.live': 'LIVE',
  'badge.new': 'NEW',
  'badge.catchUp': 'Catch-up',
  'badge.expires': '{days, plural, =0 {Expires today} one {Expires in # day} other {Expires in # days}}',

  // Dialogs.
  'play.title': 'Play {name}?',
  'exit.title': 'Exit Lablo?',
  'exit.message': 'You can come back any time.',
  'exit.stay': 'Stay',
  'exit.confirm': 'Exit',

  // The signed config's gate (RELAY step 30c2a): the app turned off, an update asked for, a notice.
  'gate.disabledTitle': 'Lablo is unavailable',
  'gate.disabledMessage': "Lablo can't be used on this TV right now.",
  'gate.updateTitle': 'Update Lablo',
  'gate.updateMessage': "This version of Lablo can't be used any more. Update Lablo from your TV's app store, then open it again.",
  'gate.versions': 'This version: {current}. Needed: {needed} or later.',
  'gate.close': 'Close Lablo',
  'gate.noticeTitle': 'A message from Lablo',
  'gate.ok': 'OK',

  // The app's name, in each language's script.
  'app.name': 'Lablo',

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
  // The app's own on-screen keyboard (step 40e).
  'keyboard.title': 'Keyboard',
  'keyboard.done': 'Done',
  'keyboard.native': 'TV keyboard',
  'keyboard.space': 'Space',
  'keyboard.delete': 'Delete',
  'keyboard.shift': 'Shift',
  'keyboard.symbols': 'Numbers and symbols',
  'keyboard.letters': 'Letters',
  'keyboard.arabic': 'Arabic letters',
  'keyboard.latin': 'English letters',
  'keyboard.accents': 'Accented letters',
  'onboarding.allow': 'Allow',
  'onboarding.notNow': 'Not now',
  'onboarding.sourceTitle': 'Add your source',
  'onboarding.sourceBody': 'Use the details your provider gave you. Lablo comes with no sources of its own.',
  'onboarding.xtream': '{name} login',
  'onboarding.xtreamHint': 'A server address, a username and a password',
  'onboarding.m3u': '{format} playlist link',
  'onboarding.m3uHint': 'A link to a playlist file',
  'onboarding.typeHint': 'Press OK on a field to type, and OK again when you are done.',
  'onboarding.add': 'Add source',
  'onboarding.phone': 'Use your phone',
  'onboarding.phoneHint': 'Scan a code on this screen, then type the details on your phone',
  'onboarding.restore': 'Use a backup code',
  'onboarding.restoreHint': 'If Lablo backed up your sources before, type the code it showed',

  // "Restore with a backup code" at the first start (RELAY step 32d3c). The code itself is never translated.
  'restore.title': 'Restore with a backup code',
  'restore.body': 'Type the code you noted down from {backup} in {settings}. It has {n, number} letters and digits.',
  'restore.field': 'Backup code',
  'restore.fieldHint': 'Upper or lower case, with or without spaces',
  'restore.required': 'Type your backup code.',
  'restore.length': 'A backup code has {n, number} letters and digits. Check that none is missing or extra.',
  'restore.invalid': "This isn't a backup code. Check it against the one you noted down.",
  'restore.opening': 'Opening your backup…',
  'restore.openingBody': 'Lablo is looking for the backup of this code and opening it. This takes a few seconds.',
  'restore.none': 'No backup was found for this code. Check it and try again.',
  'restore.rate': 'Too many tries. Wait a few minutes, then try again.',
  'restore.status': 'The backup service had a problem. Try again in a few minutes.',

  // The backup's look-up at a start with no profile (RELAY step 32c2), and the restore's welcome.
  'backup.lookingTitle': 'Looking for your backup',
  'backup.lookingBody': 'Lablo is checking whether this TV has a backup of your sources. This takes a few seconds.',
  'backup.skip': 'Skip',
  'backup.welcomeTitle': 'Welcome back',
  'backup.welcomeBody': 'Your sources, favourites and settings are back. Your channels are loading now.',
  // No source loads by itself: each is a file to send again or needs its login (RELAY step 32d4b).
  'backup.welcomeBack': 'Your sources, favourites and settings are back.',
  'backup.welcomeFiles': 'Files sent from your phone need to be sent again: in {settings}, open {sources}, then {add}.',
  // A backup made without logins and links (RELAY step 32d4b): the sources screen opens next.
  // The user's TV guides without their link (RELAY step 32d4c): where they are when Sources opens next, or that TV guides does.
  'backup.welcomeGuides': '{n, plural, one {One TV guide needs its link again} other {# TV guides need their links again}}: in {settings}, open {guides}.',
  'backup.welcomeGuidesNext': '{n, plural, one {One TV guide needs its link again} other {# TV guides need their links again}}: {guides} in {settings} opens next.',
  'backup.welcomeLogins':
    '{n, plural, one {One source needs its login or link again} other {# sources need their logins or links again}}: {sources} in {settings} opens next.',
  'backup.continue': 'Continue',

  // Settings' backup page (RELAY step 32d2b).
  'backup.on': 'On',
  'backup.off': 'Off',
  'backup.restoreConfirm': 'Restore',
  'backup.restoreFailed': "Couldn't reach the server. Check your internet connection and try again.",
  'backup.restoreNewer': 'This backup was made by a newer version of Lablo. Update Lablo, then restore it.',
  'backup.restoreOther': "It couldn't be restored. Nothing on this TV was changed.",

  // The pairing screen (RELAY step 31c2a): a source sent from the phone page.
  'pair.title': 'Add a source from your phone',
  'pair.scan': "Scan the {qr} code with your phone's camera.",
  'pair.open': "Or open this address in your phone's browser:",
  'pair.enter': 'Then type this code:',
  'pair.waiting': 'Waiting for your phone…',
  'pair.trouble': "Can't reach Lablo's server. Still trying…",
  'pair.unreadable': "What your phone sent couldn't be read. Send it again with this new code.",
  'pair.private': 'Your details are encrypted on your phone. Only this TV can read them.',
  'pair.opening': 'Getting a code…',
  'pair.unavailable': "Couldn't get a code. Check your internet connection and try again.",
  'pair.rate': 'Too many codes were asked for. Try again in a few minutes.',
  'pair.ended': 'The code ended before anything was sent. Show a new code when your phone is ready.',
  'pair.newCode': 'Show a new code',
  'pair.done': 'Done',
  'pair.fileName': 'Playlist from your phone',
  'pair.checkTitle': 'Confirm a login from your phone',
  'pair.mismatch': "That isn't the login of a source on this TV. Show a new code to send it again.",

  // The source form's fields.
  'field.server': 'Server address',
  'field.serverHint': 'As your provider sent it. {scheme} is added if you leave it out.',
  'field.username': 'Username',
  'field.password': 'Password',
  'field.playlist': 'Playlist link',
  'field.linkHint': 'Starts with {http} or {https}',
  'field.epg': 'Guide link (optional)',
  'field.epgHint': 'An {format} link, if your provider gave you one',
  'field.name': 'Name (optional)',
  'field.nameHint': 'Shown in your list of sources',
  'field.required': 'Fill this in',
  'field.url': 'Enter a link that starts with {http} or {https}',
  'field.spaces': "A link can't contain spaces",

  // Adding a source.
  'loading.title': 'Adding {name}',
  'loading.checking': 'Checking the details',
  'loading.download': 'Loading: {n, plural, one {# item} other {# items}}',
  'loading.saving': 'Saving',
  'loading.guide': 'Loading the guide',
  'loading.failed': "Couldn't add {name}",
  'loading.edit': 'Edit details',
  'loading.retry': 'Try again',

  // Why a source couldn't be added.
  'error.auth': "The provider didn't accept this username and password.",
  'error.expired': 'This account has expired. Contact your provider.',
  'error.blocked': 'Your provider has blocked or turned off this account. Contact your provider.',
  'error.network': "Couldn't reach the server. Check the address and your internet connection.",
  'error.http': 'The server answered with error {status, number}.',
  'error.format': "This link didn't give a playlist.",
  'error.empty': 'The playlist has no channels.',
  'error.other': 'Something went wrong. Try again.',
  'error.refused': "Lablo isn't adding new sources right now. Try again later.",
  'error.blocklisted': "This server can't be used with Lablo.",
  'error.file': "The file from your phone couldn't be read. Send it again.",
  'error.fileFormat': "This file isn't a playlist.",
  'error.fileNetwork': "Couldn't get the file from your phone. Check your internet connection and send it again.",
  // Step 39s1: Lablo's storage on the TV is full, even after the guides made room.
  'error.storage': "There isn't enough storage left on this TV for Lablo to save this list.",

  // The source is added.
  'done.title': "You're all set",
  'done.body': '{name} is ready.',
  'done.live': '{n, plural, one {# channel} other {# channels}}',
  'done.movies': '{n, plural, one {# film} other {# films}}',
  'done.series': '{n, plural, one {# series} other {# series}}',
  'done.start': 'Start watching',
  // Locked groups and no PIN (step 38c3): the done screens offer "Set a PIN" or "Later".
  'done.pinNote': "Adult groups are locked and out of sight. A PIN opens them. Setting one later needs one of your sources' logins.",
  'done.later': 'Later',

  // The live screen (RELAY step 14a). A provider's category names are its data.
  'live.title': 'Live TV',
  'live.channels': '{n, plural, one {# channel} other {# channels}}',
  'live.noGroup': 'Other channels',
  // The rail's first entry (step 92b): the channels played last, newest first.
  'live.recent': 'Recently watched',
  'live.loading': 'Loading your channels',
  'live.empty': 'Your sources have no live channels.',
  'live.failed': "Couldn't read your channels.",
  'live.storageFull': "Lablo's storage is full, so updates can't be saved. Remove a TV guide you don't use in Settings to make room.",
  'live.retry': 'Try again',
  // The preview's box beside the list (step 67b), when the channel doesn't play there.
  'live.previewFailed': "This channel didn't play here. Press OK to open it.",
  // The box after a preview ended by itself (step 67d2): no button for "Still watching?"'s hours, or the sleep timer.
  'live.previewRested': 'No button has been pressed for a while. Press any button to play it again.',
  'live.previewSlept': 'The sleep timer has ended. Press any button to play it again.',

  // What was left part way (RELAY step 27d): first in the movies and series rails when there is any.
  'continue.title': 'Continue watching',
  // The Movies and Series rails' "Watched" (step 92c): everything that started playing, finished or not.
  'watched.title': 'Watched',

  // The movies screen (RELAY step 26a).
  'movies.open': 'Movies',
  'movies.title': 'Movies',
  'movies.all': 'All movies',
  // The newest movies of the panels (RELAY step 26e), first in the rail.
  'movies.recent': 'Recently added',
  'movies.count': '{n, plural, one {# movie} other {# movies}}',
  'movies.noGroup': 'Other movies',
  'movies.loading': 'Loading your movies',
  'movies.empty': 'Your sources have no movies.',
  'movies.failed': "Couldn't read your movies.",

  // The series screen (RELAY step 27a): the movies screen for series.
  'series.open': 'Series',
  'series.title': 'Series',
  'series.all': 'All series',
  // The shows a panel changed last (a new episode changes its date), first in the rail.
  'series.recent': 'Recently updated',
  'series.count': '{n, plural, one {# series} other {# series}}',
  // A playlist's series category: its lines are episodes, listed one by one.
  'series.episodes': '{n, plural, one {# episode} other {# episodes}}',
  'series.noGroup': 'Other series',
  'series.loading': 'Loading your series',
  'series.empty': 'Your sources have no series.',
  'series.failed': "Couldn't read your series.",

  // Home (RELAY step 28b1): shelves of what was left part way, the newest movies and the series updated last.
  'home.open': 'Home',
  'home.title': 'Home',
  'home.coming': 'Coming up for you',
  'home.channels': 'Recent channels',
  'home.movies': 'Recently added movies',
  'home.series': 'Recently updated series',
  'home.loading': 'Loading Home',
  'home.empty': 'What you watch and what your sources add shows up here.',
  'home.failed': "Couldn't read your sources.",

  // The search screen (RELAY step 28a): the channels, movies and series whose names hold every word typed.
  'search.open': 'Search',
  'search.title': 'Search',
  'search.field': 'Channels, movies and series',
  'search.hint': 'Part of a name, in any language',
  'search.none': 'Nothing has these words.',
  'search.failed': "Couldn't search your sources.",
  'search.count': '{n, plural, one {# result} other {# results}}',
  // More matched than are listed: the best {n} are listed, of {total} that matched.
  'search.more': 'The best {n} of {total}',
  // The filter buttons at the field's end (step 92d): every kind, or one.
  'search.filterAll': 'All',
  'search.filterLive': 'Live',
  'search.filterMovies': 'Movies',
  'search.filterSeries': 'Series',
  // With "All", a row of results per kind, each titled.
  'search.rowLive': 'Channels',
  'search.rowMovies': 'Movies',
  'search.rowSeries': 'Series',
  // Opened from a screen showing a category (step 92e): the line naming it, and its one button.
  'search.inCategory': 'In {name}',
  'search.everything': 'Search everything',

  // A show's details (RELAY step 27b): its seasons and episodes, read from the panel.
  'show.reading': "Reading the show's episodes",
  'show.failed': "Couldn't read this show's episodes.",
  'show.noEpisodes': 'This show has no episodes yet.',
  // A season's chip when the panel's name says no more than this; {n} is its number.
  'show.season': 'Season {n}',
  // An episode the panel gave no title; {n} is its number.
  'show.episode': 'Episode {n}',
  // An episode's season and number (RELAY step 27c1), in the player's info bar: "S1 E2".
  'show.mark': 'S{season} E{episode}',

  'movie.play': 'Play',
  // A movie left part way (RELAY step 26d): {time} is where it was left, as 12:34 or 1:02:03.
  'movie.resume': 'Resume from {time}',
  'movie.restart': 'Play from the start',
  'movie.back': 'Back',
  'movie.reading': "Reading the movie's details",
  'movie.failed': "Couldn't read more about this movie.",
  'movie.hours': '{h} h {m} min',
  'movie.minutes': '{m} min',
  'movie.rating': 'Rated {rating}',
  'movie.director': 'Director: {name}',
  'movie.cast': 'Cast: {names}',
  'badge.radio': 'Radio',

  // A screen whose file loads on first open (RELAY step 35e: the settings'), when the file didn't load.
  'lazy.failed': "Couldn't open this screen.",

  // The city picker for prayer times (RELAY step 69c2). The rows are cities.js's data: names, countries and their commas.
  'cities.title': 'Choose your city',
  'cities.field': 'City',
  'cities.hint': 'Type the start of the name, in English or Arabic',
  'cities.none': 'No city in the list starts like this.',

  // Settings › "Prayer times" (RELAY step 69e1). The city's row is the picker's data; times are the TV's.
  'prayer.fajr': 'Fajr',
  'prayer.dhuhr': 'Dhuhr',
  'prayer.asr': 'Asr',
  'prayer.maghrib': 'Maghrib',
  'prayer.isha': 'Isha',
  'prayerAlert.notice': 'Prayer time: {time} in {city}',
  'prayerAlert.ok': 'OK',
  'prayerAlert.paused': 'Prayer time: {time} in {city}. Paused until {until}',
  'prayerAlert.muted': 'Prayer time: {time} in {city}. Sound off until {until}',
  'prayerAlert.pausedVoice': 'Prayer time: {time} in {city}. Paused until {until}: muting would silence Voice Guide too',
  'prayerAlert.pausedNoMute': "Prayer time: {time} in {city}. Paused until {until}: this TV can't mute Lablo alone",
  'prayerAlert.resume': 'Resume now',
  'prayerAlert.soundOn': 'Sound on',
  // Ramadan's countdowns (RELAY step 69f1), beside the clock in the live header and the info bar: {time} is the movie details' length ("2 h 14 min").
  'ramadan.iftar': 'Iftar in {time}',
  'ramadan.suhoor': 'Suhoor ends in {time}',
  // The Hijri date (RELAY step 69f2), beside the clock in the live header and the info bar: each month's whole date, {day} and {year} in the locale's digits.
  'hijri.m1': '{day} Muharram {year}',
  'hijri.m2': '{day} Safar {year}',
  'hijri.m3': "{day} Rabi' al-Awwal {year}",
  'hijri.m4': "{day} Rabi' al-Thani {year}",
  'hijri.m5': '{day} Jumada al-Ula {year}',
  'hijri.m6': '{day} Jumada al-Akhirah {year}',
  'hijri.m7': '{day} Rajab {year}',
  'hijri.m8': "{day} Sha'ban {year}",
  'hijri.m9': '{day} Ramadan {year}',
  'hijri.m10': '{day} Shawwal {year}',
  'hijri.m11': "{day} Dhu al-Qa'dah {year}",
  'hijri.m12': '{day} Dhu al-Hijjah {year}',

  // The settings screen and the guides screen (RELAY step 22b2). Links are data; XMLTV is an argument.
  'settings.open': 'Settings',
  'settings.title': 'Settings',
  'settings.backup': 'Backup',
  'settings.licence': 'Licence',
  // Switching viewer (RELAY step 81c3): Settings' row (its name and line) and the live header's button, with more than one viewer.
  'viewers.switch': "Who's watching?",
  // Settings › "Viewers" (RELAY step 81d1): the row (its name and line), and the page's title in startup.js.
  'settings.viewerList': 'Viewers',
  // The licence (RELAY step 72b): the live header's countdown. Its other words are licence.js's (en-licence.ts, step 74a1).
  'licence.chip': '{n, plural, one {# day left} other {# days left}}',
  'guides.title': 'TV guides',
  'guides.from': 'From {name}',

  // The sources screen (RELAY step 30c3a).
  'sources.title': 'Sources',
  'sources.addPhone': 'Add from your phone',
  'sources.save': 'Save',
  'mapping.reading': 'Reading the guides…',

  // The player (RELAY step 20a). Codes are data (PRV-HTTP-404): they stay as they are.
  'player.connecting': 'Connecting…',
  'player.reconnecting': 'Reconnecting…',
  'player.previous': 'Previous channel',
  'player.noChannel': 'No channel {number}',
  'player.retry': 'Try again',
  'player.channels': 'Channels',
  'player.code': 'Code {code}',
  'player.internet.title': 'No internet connection',
  'player.internet.advice': 'Check that the TV is connected to the internet, then try again.',
  'player.provider.title': "Your provider isn't sending this channel",
  'player.provider.advice': "The problem is on the provider's side. Try again later, or contact your provider.",
  'player.provider.gone': "Your provider says it's no longer available. It may have been removed or renamed. Choose another, or ask your provider.",
  'player.device.title': "This TV can't play this channel",
  'player.device.advice': "The channel uses a format this TV doesn't support. Try another channel.",
  'player.app.title': 'Something went wrong in Lablo',
  'player.app.advice': 'Try again. If it keeps happening, restart the app.',
  'player.account.refused': "Your provider didn't accept the login. Check the username and password.",
  'player.account.expired': 'Your subscription with this provider has expired.',
  'player.account.blocked': 'Your provider has blocked or turned off this account.',
  'player.account.full': 'Your account is already watching on other screens.',
  'player.account.expiry': 'Subscription ends {date}',
  'player.account.connections': 'Connections in use: {active, number} of {max, number}',
  'player.tracks': 'Audio and subtitles',
  // The stream info (RELAY step 20c2a): technical names (codecs, formats) are shown as they are.
  'player.streamInfo': 'Stream info',
  'player.info.waiting': 'Waiting for the picture…',
  'player.info.resolution': 'Resolution',
  'player.info.frameRate': 'Frame rate',
  'player.info.bitrate': 'Bitrate',
  'player.info.video': 'Video',
  'player.info.audio': 'Audio',
  'player.info.format': 'Format',
  'player.info.engine': 'Player',
  'player.info.dropped': 'Dropped frames',
  'player.info.fps': '{fps, number} fps',
  'player.info.mbps': '{value, number} Mb/s',
  'player.info.kbps': '{value, number} kb/s',
  // The picture's mode (RELAY step 20c2b): the info bar's fourth button goes round them.
  'player.picture': 'Picture: {mode}',
  'player.picture.fit': 'Fit',
  'player.picture.zoom': 'Zoom',
  'player.picture.stretch': 'Stretch',
  'player.picture.43': '4:3',
  // The info bar's star and its panel (step 35c).
  'player.favourites': 'Favourites',
  'favourites.title': 'Add to a list',
  'favourites.new': 'New list',
  'favourites.nameHint': 'Leave it empty to call it {name}',
  'favourites.create': 'Create list',
  'favourites.full': 'This list is full.',
  'favourites.refused': "Couldn't make the list.",
  // The info bar's pencil and its panel, and Settings › "Channels" (step 36c).
  'player.editChannel': 'Edit channel',
  // A catch-up's seek bar and end (RELAY step 25d).
  'player.paused': 'Paused',
  'player.position': 'Position in the programme',
  'player.aired': 'Aired at {time}',
  'player.live': 'Live',
  'player.ended': 'The programme has ended',
  'player.movieEnded': 'The movie has ended',
  // A show's episode played to its end (RELAY step 27c1).
  'player.episodeEnded': 'The episode has ended',
  // Auto-next (RELAY step 27c2), on that card: the next episode, {mark} its "S1 E3"; the seconds before it starts.
  'player.nextEpisode': 'Next: {mark}',
  'player.nextIn': 'Starts in {seconds, number} s',
  'player.playNow': 'Play now',
  'player.moviePosition': 'Position in the movie',
  // Under a movie's or an episode's seek bar (RELAY step 92a): {left} the time left ("1:23:45"), {end} the time it ends at ("10:41 PM").
  'player.timeLeft': '{left} left · Ends at {end}',
  'player.watchLive': 'Watch live',
  'player.toGuide': 'Back to the guide',
  // Start over (RELAY step 66c): the programme on air from its start, out of the channel's archive (the info bar, the guide's cell on air).
  'player.startOver': 'Start over',
  // Pause on live (RELAY step 66d): how far a catch-up of the channel's programme on air is behind live (the seek bar's end), and the hint when
  // a channel without catch-up plays on live after a pause.
  'player.behind': '{n, plural, one {# min behind live} other {# min behind live}}',
  'player.liveAgain': 'This channel has no catch-up: back to live',
  // Rewind on live (RELAY step 66e): the info bar's button at the end of a catch-up's seek bar, while it came from live: the channel live again.
  'player.goLive': 'Go live',
  // Catch-up from live (RELAY step 66f): the provider refused the minutes asked for, and a minute further back: the channel plays live.
  'player.notYet': "This part isn't in the channel's archive yet: back to live",
  'player.refused.title': 'Playback is turned off',
  'player.refused.text': "Lablo isn't playing anything right now. Try again later.",
  'player.blocked.title': "Can't play this",
  'player.blocked.text': "Its server can't be used with Lablo.",

  // The track menu (RELAY step 20b).
  'tracks.audio': 'Audio',
  'tracks.subtitles': 'Subtitles',
  'tracks.off': 'Off',
  'tracks.unsupported': 'Not supported on this TV',
  'tracks.none': 'None in this stream',
  'tracks.refused': "The TV didn't switch to it. Try again.",
  'tracks.track': 'Track {n, number}',
  // Subtitle files and the subtitle style (RELAY step 20b2b).
  'tracks.file': 'File',
  'tracks.fileFailed': "This subtitle file couldn't be loaded.",
  'tracks.style': 'Subtitle style',
  'tracks.styleHint': 'Press left or right to change',
  'tracks.size': 'Size',
  'tracks.size.s': 'Small',
  'tracks.size.m': 'Medium',
  'tracks.size.l': 'Large',
  'tracks.timing': 'Timing',
  'tracks.timing.none': 'No delay',
  'tracks.timing.later': '{seconds, number} s later',
  'tracks.timing.earlier': '{seconds, number} s earlier',

  // Language names, for audio and subtitle tracks.
  'lang.ar': 'Arabic',
  'lang.en': 'English',
  'lang.fr': 'French',
  'lang.es': 'Spanish',
  'lang.de': 'German',
  'lang.it': 'Italian',
  'lang.pt': 'Portuguese',
  'lang.ru': 'Russian',
  'lang.tr': 'Turkish',
  'lang.fa': 'Persian',
  'lang.ur': 'Urdu',
  'lang.hi': 'Hindi',
  'lang.zh': 'Chinese',
  'lang.ja': 'Japanese',
  'lang.ko': 'Korean',
  'lang.bn': 'Bengali',
  'lang.ta': 'Tamil',
  'lang.ml': 'Malayalam',
  'lang.tl': 'Filipino',
  'lang.ku': 'Kurdish',

  // Parental control (RELAY step 38b): the rail's entry, the PIN pad.
  'parental.lockedGroups': 'Locked groups',
  'parental.lockAgain': 'Lock again',
  'parental.padTitle': 'Enter your PIN',
  'parental.returnTitle': 'Enter your PIN to carry on',
  'parental.padHint': 'Use the number keys, or pick the digits.',
  'parental.wrong': 'Wrong PIN. Try again.',
  'parental.wait': 'Too many tries. Try again in a minute.',
  'parental.failed': "Couldn't check the PIN. Try again.",
  'parental.setTitle': 'Choose a new PIN',
  'parental.againTitle': 'Enter the new PIN again',
  'parental.mismatch': "The PINs didn't match. Try again.",
  'parental.unsaved': "Couldn't save the PIN. Try again.",
  'parental.delete': 'Delete',
  'parental.boxes': '{n, plural, one {# digit of 4 typed} other {# digits of 4 typed}}',
  'parental.noPinTitle': 'Locked groups',
  'parental.noPinMessage': "Locked groups need a PIN. Set one with one of your sources' logins.",
  'parental.ok': 'OK',
  'player.still.title': 'Still watching?',
  'player.still.idle': 'No button has been pressed for a while.',
  'player.still.sleep': 'The sleep timer has ended.',
  'player.still.in': 'Playback stops in {seconds, number} s',
  'player.still.keep': 'Keep watching',
  'parental.noGroups': 'Your sources have no groups.',
  'parental.set': 'Set a PIN',
} as const;

/** Every key of the app's catalogs: main's English, licence.js's (./en-licence.ts), remote.js's (./en-remote.ts), startup.js's (./en-viewers.ts) and Settings' (./en-settings.ts); type-only imports, so no words come with them. */
export type MessageKey = keyof typeof EN | LicenceKey | RemoteKey | SettingsKey | ViewersKey;
