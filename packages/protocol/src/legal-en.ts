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
        heading: 'The free trial',
        paragraphs: [
          `Each TV gets the whole app free for ${k.licence.trialDays} days from its first start, with a countdown from the first day. After that, watching needs a licence; Settings, diagnostics, support and backup stay open.`,
          `Where payments are not yet switched on for your TV's store and country, there is no countdown and no lock. If they are switched on later, each TV there gets ${k.licence.trialDays} days from that day. A TV that refused the use of its device ID at first start has no free trial.`,
        ],
      },
      {
        heading: 'Buying a licence',
        paragraphs: [
          'A licence is a one-time purchase: One, for one TV, or Home, for all the TVs on your Lablo code. Where it is offered, a One can be upgraded to Home. The store shows its price for your country before you pay. Nothing renews by itself.',
          "You buy it in your TV's store (Samsung Checkout on Samsung, Paymentwall on LG) or, where it is offered, on our website through Paymentwall. A voucher we give to beta testers unlocks a Home licence.",
          'On our website an email is optional: it gets your code, and "Lost your code?" can send it again.',
        ],
      },
      {
        heading: "A country's price on our website",
        paragraphs: [
          "Where our website sells at a country's own price, the page says so before you pay: a code bought at that price works only on TVs in that country.",
        ],
      },
      {
        heading: 'Your TVs and moving a licence',
        paragraphs: [
          `A licence belongs to a Lablo code, which holds up to ${k.licence.tvs} TVs. Home covers them all. One covers the TV that bought it or typed its code; if that TV leaves the code, the earliest-added TV that no licence covers takes it. The other TVs keep their own free trial.`,
          `Any TV on the code can remove another. To move a licence to a new TV, remove one and add the new TV with the code. At most ${k.licence.removals} TVs can be removed in any ${k.licence.removalDays} days.`,
          'Whoever has your Lablo code can use your licence and remove your TVs, so keep it private.',
        ],
      },
      {
        heading: 'Refunds',
        paragraphs: [
          `You can ask for a refund within ${k.licence.refundDays} days of a purchase: ask the store you bought from, or write to ${k.contact}. Once a purchase is refunded, its licence no longer counts on your TVs. An upgrade counts only while the One it upgraded does, so refunding that One ends the upgrade too.`,
        ],
      },
      {
        heading: 'What you must not do',
        paragraphs: [
          'Do not use Lablo to watch, copy or share content you have no right to use, or to get around a protection on it.',
          'Do not use Lablo to attack, overload or probe our servers, and do not resell it or its backup and pairing services.',
          'We can block a TV, or freeze a Lablo code and so all its TVs, when they are used against these terms, such as a code shared far beyond its own TVs. A blocked TV locks, with Settings and support still open; write to us if you think it is a mistake.',
        ],
      },
      {
        heading: 'Our servers',
        paragraphs: [
          'Backup, sync between your TVs, pairing a phone, the phone remote, usage reports and the support report are optional services. We may change, limit or stop them.',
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
          'Lablo is provided as it is and as available, without any promise that it works with your provider or never fails. To the extent the law allows, we are not liable for loss from its use, or from what you watch with it.',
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
          'A few optional things leave your TV: an encrypted backup, sync between your TVs, a phone pairing or remote, and anonymous usage reports. A trial or a licence also has a record on our licence server, with no name or card, and an email only if you give one. This page says what each sends and how long it is kept.',
        ],
      },
      {
        heading: 'Your sources',
        paragraphs: [
          'The links and logins you add are kept on your TV. Lablo contacts your provider from the TV itself; our servers never fetch your provider and never see your streams.',
          'A link or a login leaves the TV only inside a backup, a sync between your TVs or a phone pairing, and only encrypted (see below).',
        ],
      },
      {
        heading: "The TV's ID and your backup",
        paragraphs: [
          "With your consent at first start, Lablo uses this TV's device ID to find and encrypt a backup of your sources and favourites, so they come back after an update or a reset, and to make the TV's licence ID. The ID itself never leaves your TV.",
          `The backup is encrypted on the TV before it is sent, so we cannot read it. It is kept under an ID that cannot be traced to you, and deleted after ${k.retention.backup} days without an update. You can turn it off, or leave out your logins, in Settings.`,
        ],
      },
      {
        heading: 'Sync between your TVs',
        paragraphs: [
          'Only TVs that share a Lablo code sync. Your favourites, lineups, what you watched, settings, parental settings, sources (logins included) and viewers are encrypted on the TV with a key from the Lablo code, so we cannot read them.',
          `Each TV's own choices, such as its language, reports and player, never sync. A code's copies with no update for ${k.retention.sync} days are deleted.`,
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
        heading: 'The phone remote',
        paragraphs: [
          `What passes between your phone and your TV is encrypted end to end. Our relay passes it on and stores nothing: a session lives only in memory and ends after ${k.room.hours} hours, or after ${k.room.idleMinutes} minutes with nobody connected.`,
          'Your phone keeps the key for your TV in its own browser.',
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
        heading: 'Setup steps in the reports',
        paragraphs: [
          'With the reports on, Lablo also notes a few steps, each once per install and with the random install number only: the first start, the first source, the first play, a return a week later, the start of the trial, and the lock when it ends.',
          `They are kept ${k.retention.telemetry} days like the other reports, and stop when you turn the reports off.`,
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
        heading: 'Your licence record',
        paragraphs: [
          'For each TV, our licence server keeps a hash of its licence ID and of a secret, which cannot be linked to its backup or its device ID, with the kind of TV, the day it was first seen, and the day its trial started and its country.',
          "For each Lablo code: a hashed ID, each TV's brand and model sealed so that only the code's TVs can read them, and when TVs were removed.",
        ],
      },
      {
        heading: 'What each licence check notes',
        paragraphs: [
          'The TV ID shown in Settings is the start of the hash your licence record is kept under: quote it to support.',
          "Each check notes its date and app version, the TV's country by its internet address and by its store, and whether that address is on a list of VPN and data-centre networks. Only the latest of each is kept, never the address.",
          `Each country a TV checked from is kept ${k.retention.country} days after its last check there, to spot a licence used across countries. Blocks, freezes and codes tried in vain are kept as dates and counts only.`,
        ],
      },
      {
        heading: 'Your purchases',
        paragraphs: [
          'For each licence we keep its kind, the TV it covers if it is a One, any end date, the store, a hash of the receipt or order, any country a code bought on our website is locked to, and the date of any refund. The store handles the payment: we keep no name, card or postal address, and an email only if you give one (below).',
          'These records are kept while Lablo runs the licence service, so a trial cannot start again. Write to us to ask about yours.',
        ],
      },
      {
        heading: 'What a purchase cost',
        paragraphs: [
          'When the store tells us, we also keep what each purchase cost: the amount and its currency, its value in US dollars, and the country it was bought from, worked out from the internet address (never the address itself). We use them only for our accounts and tax returns, and keep them with the licence record above.',
        ],
      },
      {
        heading: 'Daily totals',
        paragraphs: [
          'Each day our server also counts totals from the reports and the licence records: how many TVs of each kind, version and country started a trial, sent reports or had playback fail, and how many purchases and refunds there were by product, store, country and currency. A total holds no install number, TV, code, email or address, so it is kept after the reports are deleted and after a record is erased.',
        ],
      },
      {
        heading: 'Emails about your purchase',
        paragraphs: [
          'If you give an email when buying a code on our website, we keep it with its language. We mail it only about that code: the code itself, and again when you ask with "Lost your code?".',
          'The address also goes to Paymentwall, for its own receipt. The copy of your code kept for this mail is encrypted, and deleted once the mail has gone. Every code we make is also kept encrypted, so that only our support team can show it to you again.',
        ],
      },
      {
        heading: 'How long we keep an email',
        paragraphs: [
          `Until the code is in use and its mail has gone (we try for ${k.buyerMail.codeRetryDays} days). With a code no TV has used, at most ${k.buyerMail.unusedKeptDays} days after payment.`,
          'A refund deletes the address of its order at once, and the stop link in every mail deletes the address everywhere we keep it.',
          `A "Lost your code?" link works once, for ${k.buyerMail.lostLinkMinutes} minutes.`,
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
          'You can delete your backup from Settings, turn off reports at any time, and delete an email address with the stop link in our mails. We hold no account for you, so most requests need nothing from us. If you want to ask about your data, write to ' + k.contact + '.',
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
  colon: ':',
};

export function englishLegal(k: LegalFacts): LegalText {
  return { lang: 'en', docs: { terms: terms(k), privacy: privacy(k) }, chrome: CHROME };
}
