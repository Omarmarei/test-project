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
        p(`Open Settings, then “${n.sources}”. Choose “${n.addPhone}”, open the page it shows on your phone and type your playlist link or your provider’s login there.`),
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
        p(`“${n.connection}” in Settings tells you which one it is.`),
      ],
    },
    account: {
      title: 'Codes: your account',
      hint: 'PRV-AUTH, PRV-EXPIRED and two more',
      blocks: [
        code('PRV-AUTH', 'The provider refused the login. Check the username and the password.'),
        code('PRV-EXPIRED', 'The subscription has ended. Ask your provider.'),
        code('PRV-BLOCKED', 'The provider has blocked the account.'),
        code('PRV-MAX-CONNECTIONS', 'The account is already in use on as many screens as it allows.'),
      ],
    },
    stream: {
      title: 'Codes: the stream',
      hint: 'PRV-HTTP, PRV-TIMEOUT and three more',
      blocks: [
        code('PRV-HTTP', 'The server answered with an error. A number after the code is its answer: 404, the channel is gone; 5xx, the server is in trouble.'),
        code('PRV-UNREACHABLE', 'The provider’s server didn’t answer.'),
        code('PRV-TIMEOUT', 'The server took too long to answer.'),
        code('PRV-STALLED', 'The picture stopped and didn’t come back.'),
        code('PRV-BAD-STREAM', 'The stream is damaged, or isn’t a video.'),
      ],
    },
    other: {
      title: 'Codes: the TV, the internet, the app',
      hint: 'NET-OFFLINE, TV-UNSUPPORTED, APP-ERROR',
      blocks: [
        code('NET-OFFLINE', 'The TV has no internet connection.'),
        code('TV-UNSUPPORTED', 'This TV can’t play that format.'),
        code('APP-ERROR', 'A fault in Lablo. Send a report to support.'),
        code('CFG-BLOCKLIST', 'This link is on a list of addresses Lablo doesn’t open.'),
      ],
    },
    keys: {
      title: 'The remote’s keys',
      hint: 'Colour keys, channel keys and the rest',
      blocks: [
        key('OK', 'Choose. On a channel: show the info bar.'),
        key('Back', 'One screen back. On a channel: hide the info bar, then close the channel.'),
        key('Up, Down, CH+, CH−', 'On a channel: the next and the previous channel.'),
        key('0–9', 'Type a channel number, then OK.'),
        key('Info', 'Show or hide the info bar.'),
        key('Play/Pause', 'On a channel: pause, then play on. On a channel marked Replay, OK on the info bar’s timeline does the same.'),
        key('Left', 'On a channel marked Replay: one minute back, with the info bar hidden or on its timeline.'),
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
        p(`Choose “${n.report}” in Settings first. It sends your TV’s model, the app’s state and recent errors, never your links or logins, and shows a support code. Give us that code with your question.`),
        { kind: 'code', text: 'Your support code', none: 'No code yet.' },
      ],
    },
  };
}
