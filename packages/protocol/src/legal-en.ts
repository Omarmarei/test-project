import type { LegalChrome, LegalDoc, LegalFacts, LegalText } from './legal-common';

/**
 * The terms of use and the privacy policy in English, with the words around them (RELAY step 40d;
 * a file of its own since step 84e1). ./legal.ts puts it together with the Arabic for the web app.
 * On the TV it rides en-settings.js: apps/tv/src/i18n/en-settings.ts re-exports it and main keeps
 * it in `LEGAL` before Settings paints, so settings.js holds none of it. The shape, the facts and
 * the draft's flag are ./legal-common.ts's; the Arabic has the same sections (legal.test.ts).
 *
 * Imports only types: a module that two of the TV's lazy files import would become a file of its
 * own. Plain words only, no markup.
 */

/**
 * GeoNames' credit (RELAY step 69c2): the city list for prayer times (cities.js) is GeoNames' data
 * under CC BY 4.0, whose §3(a)(1) asks for the source, the licence and its address, a note that it
 * was changed, and its disclaimer. On About's info page and in the terms' last section.
 */
const GEONAMES = 'City names and coordinates: GeoNames (geonames.org), CC BY 4.0 (creativecommons.org/licenses/by/4.0), filtered and changed by Lablo; provided as is.';

function terms(k: LegalFacts): LegalDoc {
  return {
    title: 'Terms of use',
    sections: [
      {
        heading: 'What Lablo is',
        paragraphs: [
          'Lablo is a media player for your TV. It provides no channels, films, series, music or other content, and it is not linked to any content provider, reseller or panel.',
          'By using Lablo you accept these terms. If you do not accept them, please do not use the app.',
        ],
      },
      {
        heading: 'Your sources',
        paragraphs: [
          'To watch anything you add a playlist (M3U) or a login (Xtream) from a provider. Lablo never supplies one and never suggests one.',
          'You are responsible for what you add, and for having the right to watch it where you live.',
        ],
      },
      {
        heading: 'What you must not do',
        paragraphs: [
          'Do not use Lablo to watch, copy or share content you have no right to use, or to get around a protection on it.',
          'Do not use Lablo to attack, overload or probe our servers, and do not resell it or its backup and pairing services.',
        ],
      },
      {
        heading: 'Our servers',
        paragraphs: [
          'Backup, pairing a phone, usage reports and the support report are optional services. We may change, limit or stop them.',
          'To follow a court order or a valid notice, we can switch off a feature or block a source address in Lablo remotely, for everyone or for one country.',
        ],
      },
      {
        heading: 'Infringement notices',
        paragraphs: [
          `If you believe something is being used with Lablo in a way that infringes your rights, write to ${k.contact} with what is infringed, where, and how to reach you.`,
          'The name of our designated agent for such notices will be added here before launch.',
        ],
      },
      {
        heading: 'No warranty, limits, contact',
        paragraphs: [
          'Lablo is provided as it is and as available, free of charge, without any promise that it works with your provider or never fails. To the extent the law allows, we are not liable for loss from its use, or from what you watch with it.',
          `We may update these terms; the date is on the web page. The governing law and the court will be named in the final text. Questions: ${k.contact}.`,
          GEONAMES,
        ],
      },
    ],
  };
}

function privacy(k: LegalFacts): LegalDoc {
  return {
    title: 'Privacy policy',
    sections: [
      {
        heading: 'In short',
        paragraphs: [
          'Your playlists, logins, favourites and viewing stay on your TV. We have no account for you, no advertising and no tracking of what you watch.',
          'Three optional things leave your TV: an encrypted backup, a phone pairing and anonymous usage reports. You can turn each off. This page says what each one sends and for how long it is kept.',
        ],
      },
      {
        heading: 'Your sources',
        paragraphs: [
          'The links and logins you add are kept on your TV. Lablo contacts your provider from the TV itself; our servers never fetch your provider and never see your streams.',
          'A link or a login leaves the TV only inside a backup or a phone pairing, and only encrypted (see below).',
        ],
      },
      {
        heading: "The TV's ID and your backup",
        paragraphs: [
          "With your consent at first start, Lablo uses this TV's device ID to find and encrypt a backup of your sources and favourites, so they come back after an update or a reset. The ID itself never leaves your TV.",
          `The backup is encrypted on the TV before it is sent, so we cannot read it. It is kept under an ID that cannot be traced to you, and deleted after ${k.retention.backup} days without an update. You can turn it off, or leave out your logins, in Settings.`,
        ],
      },
      {
        heading: 'Pairing your phone',
        paragraphs: [
          "When you add a source from your phone, the TV shows a short code and a link. What you type on the phone is encrypted for your TV only, so the server passes on a message it cannot read.",
          'A pairing is deleted after one hour, and a file you send from the phone after 24 hours.',
        ],
      },
      {
        heading: 'Usage and crash reports',
        paragraphs: [
          'Lablo can send anonymous reports: which app version and kind of TV, how often playback starts, stalls or fails (as rough counts), and the kind of error. They never hold your links, logins or channel names, and use a random install number that changes after a wipe.',
          `They are kept ${k.retention.telemetry} days. You can turn them off in Settings.`,
        ],
      },
      {
        heading: 'The report to support',
        paragraphs: [
          "Only when you choose \"Send a report to support\", Lablo sends your TV's model, the app's state and recent errors, with no ID, no links and no logins. You get a support code to quote when you write to us.",
          `The report is kept ${k.retention.report} days. Your internet address is used to limit abuse and is not stored.`,
        ],
      },
      {
        heading: 'Email updates',
        paragraphs: [
          'Only if you sign up for them on our website, we keep the email address you give and nothing else about you: it is not linked to any TV, backup, pairing or purchase. Nothing is sent until you confirm it from the mail we send, and an address that is not confirmed is deleted after ' + k.confirmHours + ' hours.',
          'Every mail has a link to stop. Using it deletes your address at once.',
        ],
      },
      {
        heading: 'Your rights, contact',
        paragraphs: [
          'You can delete your backup from Settings, and turn off reports at any time. Because we hold no account and no readable data about you, most requests need nothing from us. If you want to ask about your data, write to ' + k.contact + '.',
          'Counsel will add the legal bases and the rights under the laws of the countries where Lablo is offered before launch.',
        ],
      },
    ],
  };
}

const CHROME: LegalChrome = {
  about: 'About Lablo',
  aboutLine: 'The version, what Lablo is, the terms and the privacy policy',
  disclaimer: [
    'Lablo is a player. It provides no channels, films or other content, and it is not linked to any provider.',
    'To watch, add a playlist or a login from a provider you have the right to use. You are responsible for what you add.',
  ],
  credits: [GEONAMES],
  version: 'Version',
  terms: 'Terms of use',
  termsHint: 'What you may and may not do with Lablo',
  privacy: 'Privacy policy',
  privacyHint: 'What stays on your TV, what is sent, and for how long',
  previous: 'Previous',
  next: 'Next',
  close: 'Close',
  pageOf: (n, total) => `Page ${n} of ${total}`,
  updated: 'Last updated',
  contact: 'Contact',
  switchTo: 'العربية',
  switchLabel: 'Read this page in Arabic',
};

export function englishLegal(k: LegalFacts): LegalText {
  return { lang: 'en', docs: { terms: terms(k), privacy: privacy(k) }, chrome: CHROME };
}
