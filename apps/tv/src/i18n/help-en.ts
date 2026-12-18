import type { HelpBlock, HelpNames, HelpTopicTexts } from '../settings/help-text';

/**
 * Settings › "Help"'s English words (RELAY step 40c; a file of their own since step 84e1). They ride
 * en-settings.js: ./en-settings.ts re-exports them, main asks for that file beside settings.js and
 * keeps them in `HELP` (./loaded.ts) before Settings paints, so settings.js holds no help text. The
 * shape, the topics and the rules are settings/help-text.ts's; the other languages' help has the
 * same blocks in the same order (help-page.test.ts).
 *
 * Main-safe code, as the settings are: no regex, no `.split(`, no spread. Imports only types: the
 * root project type-checks test/ and e2e/ without JSX.
 */

function p(text: string): HelpBlock {
  return { kind: 'p', text };
}

function code(term: string, text: string): HelpBlock {
  return { kind: 'item', term, text, ltr: true };
}

function key(term: string, text: string): HelpBlock {
  return { kind: 'item', term, text, ltr: false };
}

export function englishHelp(n: HelpNames): HelpTopicTexts {
  return {
    add: {
      title: 'Add a playlist or a login',
      hint: 'Your provider’s link or login, from your phone',
      blocks: [
        p(`Open Settings, then “${n.sources}”. Choose “${n.addPhone}”, open the page it shows on your phone and type your playlist link or your provider’s login there. Then choose “${n.add}” on the TV.`),
        p('Your provider gives you either a playlist link (M3U) or a server address with a username and a password (Xtream). Lablo has no channels of its own.'),
        p(`To change a login later, open “${n.sources}” and choose the source.`),
      ],
    },
    play: {
      title: 'A channel doesn’t play',
      hint: 'What the message on the screen means',
      blocks: [
        p('When a channel fails, a card names the cause and shows a code. The cause is one of four:'),
        key('Internet', 'Your TV is offline or the network is down.'),
        key('Provider', 'Your provider’s server or your account.'),
        key('TV', 'This TV can’t play that kind of stream.'),
        key('App', 'A fault in Lablo itself.'),
        p(`“${n.connection}” in Settings tells you which one it is. “Error codes”, the last topic in Help, explains each code.`),
      ],
    },
    features: {
      title: 'What Lablo can do',
      hint: 'And where to find each thing',
      blocks: [
        p('In Settings:'),
        key(n.follows, 'Programmes to come that match a team, a show or any words, with reminders.'),
        key(n.prayer, 'For your city, with alerts, the Hijri date and Ramadan countdowns.'),
        key(n.profiles, 'Favourites for each person, and a kids profile.'),
        key(n.channels, 'Rename, renumber or hide channels.'),
        key(n.appearance, 'Themes, larger text, a compact list and a grid of channels.'),
        key(n.player, 'Audio and subtitle languages, the picture and a sleep timer.'),
        key(n.backup, 'If you turned it on, brings your favourites and settings back after a reinstall.'),
        p('Above the channel list, and in the TV guide:'),
        key(n.home, 'What you were watching and what is coming up. From Movies, Series or Search opened there, Back returns to Home.'),
        key(n.search, 'Channels, movies and series together, in Arabic or Latin letters.'),
        key(n.remind, `On a programme to come, in the guide. “${n.reminders}” in Settings lists yours.`),
      ],
    },
    phone: {
      title: 'Use your phone with the TV',
      hint: 'As a remote, a keyboard or a helper',
      blocks: [
        p(`Open “${n.remote}” in Settings, or press Yellow on the channel list. Scan the code on the screen with your phone’s camera.`),
        p('Your phone then works as a remote, and as a keyboard where the TV asks for text.'),
        p('A phone can also ask to stay as a helper, from the same page. If you allow it on the TV, it can add a source and change favourites, groups, channels and some settings from anywhere while Lablo is open, never parental control. The TV asks before it adds a source from a helper.'),
        p(`“${n.phones}” in Settings lists the helpers. Press OK on one to remove it.`),
      ],
    },
    family: {
      title: 'Profiles, kids and the PIN',
      hint: 'Favourites for each person, and what kids can see',
      blocks: [
        p(`Open “${n.profiles}” in Settings to add a profile. Each one has its own favourites, lists and places.`),
        p('Set a profile as kids, then choose the lists and groups it can watch. Kids see nothing else.'),
        p(`“${n.watching}” in Settings switches to another profile.`),
        p(`“${n.parental}” in Settings sets a PIN. Locked groups stay out of sight until you enter it. If you forget the PIN, set a new one there with one of your sources’ logins.`),
      ],
    },
    prayer: {
      title: 'Prayer times on the TV',
      hint: 'Your city, the alerts, the Hijri date and Ramadan',
      blocks: [
        p(`Open “${n.prayer}” in Settings and choose your city. The next prayer then shows beside the clock.`),
        p('Press OK on a prayer to match its time to your local mosque, and to choose its alert: a notice, a pause or a mute.'),
        p('The Hijri date can show beside the clock too. Move it by a day if your country starts the month earlier or later. In Ramadan, the time left to Iftar or Suhoor shows there.'),
      ],
    },
    licence: {
      title: 'Your licence',
      hint: 'The free trial, One or Home, and your other TVs',
      blocks: [
        p('The free trial has everything in Lablo, and the days left show on the screen. When it ends, Lablo locks until the TV has a licence. Your sources, favourites and settings stay on the TV.'),
        p('A One licence covers one TV. A Home licence covers all your TVs, up to 5. You pay once, and each works for as long as we offer Lablo for your TV. The TV needs the internet at least once every 60 days.'),
        p(`To add a TV to a Home licence, choose “I already have a licence” on the new TV. Then, on a TV that has the licence, open “${n.licence}” in Settings, choose “Add a TV” and type the link code the new TV shows.`),
        p('To move a licence to another TV, remove the old TV in “Your TVs” first, on the same page. A One then goes to the TV that has been on your Lablo code longest without a licence.'),
        p(`If you change your mind, Egypt gives you 14 days to ask for your money back, Qatar 3 if the licence wasn’t used, and Saudi Arabia 7 for a purchase from 26 May 2027. While they run, “${n.licence}” in Settings has “Ask for your money back”, on the TV that bought it. For anything else, write to support: “Contact support” in Help has the address.`),
      ],
    },
    keys: {
      title: 'The remote’s keys',
      hint: 'Colour keys, channel keys and the rest',
      blocks: [
        key('OK', 'Choose. On a channel: show the info bar.'),
        key('Back', 'One screen back. On a channel: hide the info bar, then close it.'),
        key('Up, Down, CH+, CH−', 'On a channel: the next and the previous channel.'),
        key('0–9', 'Type a channel number, then OK.'),
        key('Info', 'Show or hide the info bar.'),
        key('Play/Pause', 'On a channel: pause, then play on. On Replay channels, OK on the timeline too.'),
        key('Left', 'On a channel marked Replay: one minute back.'),
        key('Yellow, Prev', 'On a channel: back to the last channel.'),
        key('Yellow', 'On the channel list: Phone remote.'),
        key('Red', 'The favourites of the channel.'),
        key('Green, Guide', 'The TV guide.'),
        key('Blue', 'Search, on the channel list.'),
        key('Audio, Subtitles', 'The sound and subtitle choices.'),
      ],
    },
    support: {
      title: 'Contact support',
      hint: 'The address and your support code',
      blocks: [
        p('Tell us what happens, on which channel, and what the screen says.'),
        { kind: 'mail', text: 'Write to' },
        p(`Choose “${n.report}” first. It sends your TV’s model and settings, the app’s state, recent plays and errors, never your links or logins, and shows a support code. Give us that code with your question.`),
        { kind: 'code', text: 'Your support code', none: 'No code yet.' },
      ],
    },
    codes: {
      title: 'Error codes',
      hint: 'PRV-AUTH, NET-OFFLINE and the others',
      blocks: [
        code('PRV-AUTH', 'The provider refused the login. Check the username and the password.'),
        code('PRV-EXPIRED', 'The subscription has ended. Ask your provider.'),
        code('PRV-BLOCKED', 'The provider has blocked the account.'),
        code('PRV-MAX-CONNECTIONS', 'The account is already in use on as many screens as it allows.'),
        code('PRV-HTTP', 'The server answered with an error. A number after the code is its answer: 404, the channel is gone; 5xx, the server is in trouble.'),
        code('PRV-UNREACHABLE', 'The provider’s server didn’t answer.'),
        code('PRV-TIMEOUT', 'The server took too long to answer.'),
        code('PRV-STALLED', 'The picture stopped and didn’t come back.'),
        code('PRV-BAD-STREAM', 'The stream is damaged, or isn’t a video.'),
        code('NET-OFFLINE', 'The TV has no internet connection.'),
        code('TV-UNSUPPORTED', 'This TV can’t play that format.'),
        code('APP-ERROR', 'A fault in Lablo. Send a report to support.'),
        code('CFG-BLOCKLIST', 'This link is on a list of addresses Lablo doesn’t open.'),
      ],
    },
  };
}
