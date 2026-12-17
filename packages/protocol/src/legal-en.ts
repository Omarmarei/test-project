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
          'You accept these terms by pressing "I agree" when you set up Lablo. If you do not accept them, please do not use the app.',
        ],
      },
      {
        heading: 'Your sources',
        paragraphs: [
          'To watch anything you add a playlist (M3U) or a login (Xtream) from a provider. Lablo never supplies one and never suggests one.',
          'You are responsible for what you add, for what a phone you allow as a helper adds, and for having the right to watch it where you live.',
        ],
      },
      {
        heading: 'The free trial',
        paragraphs: [
          `Each TV gets the whole app free once, for ${k.licence.trialDays} days from its first contact with our server, with a countdown. After that, watching needs a licence; Settings, diagnostics, support and backup stay open.`,
          `Where payments are not yet switched on for your TV's store and country, there is no countdown, but Lablo locks after ${k.licence.trialDays} days without reaching our server. If they are switched on later, each TV there gets ${k.licence.trialDays} days from that day. A TV that refused the use of its device ID has no free trial until you allow it on the TV.`,
        ],
      },
      {
        heading: 'Buying a licence',
        paragraphs: [
          'A licence is a one-time purchase: One, for one TV, or Home, for all the TVs on your Lablo code. Where it is offered, a One can be upgraded to Home. The store shows its price for your country before you pay. Nothing renews by itself.',
          "You buy it in your TV's store (Samsung Checkout on Samsung, where one account can buy One once; Paymentwall on LG) or, where it is offered, on our website through Paymentwall. A voucher from us gives what it says: One, Home, or the app for a time; some have a last day.",
          'On our website an email is optional: it gets your code, and "Lost your code?" can send it again.',
        ],
      },
      {
        heading: 'Where Lablo is offered',
        paragraphs: [
          'Lablo is offered only in the countries we have opened. In another country a new TV cannot be set up and nothing is sold; a TV set up before goes on without backup, sync or usage reports.',
          'Our website sells at the price of your country, and a code bought there works only on TVs in that country.',
        ],
      },
      {
        heading: 'Your TVs and moving a licence',
        paragraphs: [
          `A licence belongs to a Lablo code, which holds up to ${k.licence.tvs} TVs. Home covers them all. One covers the TV that bought it or typed its code; if that TV leaves the code, the earliest-added TV that no licence covers takes it. The other TVs keep their own free trial.`,
          `Any TV on the code can remove another. To cover a new TV, remove one and add the new TV with the code; a One goes as said above. At most ${k.licence.removals} TVs can be removed in any ${k.licence.removalDays} days.`,
          'Whoever has your Lablo code can use your licence, see the sources and logins your TVs share, and remove your TVs: keep it private.',
        ],
      },
      {
        heading: 'Refunds',
        paragraphs: [
          `If you change your mind, the refund depends on the country you bought in. Egypt: within ${k.refunds.EG.days} days, used or not, the money back within ${k.refunds.EG.moneyDays}. Qatar: within ${k.refunds.QA.days} days, if the licence has not been used. Saudi Arabia, for a purchase from 26 May 2027: within ${k.refunds.SA.days} days, used or not, the money back within ${k.refunds.SA.moneyDays}. In other countries we offer none.`,
          'If Lablo is faulty, the warranty of the law stands in every country.',
          `Ask the store you bought from, or write to ${k.contact}. A refunded licence no longer counts on your TVs, and refunding a One also ends the upgrade bought for it.`,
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
          'To follow a court order or a valid notice, or to keep Lablo safe, we can switch off a feature, stop playback or close the app remotely, for everyone or for some countries, or block a source address for everyone.',
          `A TV with a licence locks only after ${k.licence.offlineDays} days without the internet, never because our server is down.`,
        ],
      },
      {
        heading: 'Infringement notices',
        paragraphs: [
          `If you believe something is being used with Lablo in a way that infringes your rights, write to ${k.contact} with what is infringed, where, and how to reach you.`,
        ],
      },
      {
        heading: 'No warranty, limits, contact',
        paragraphs: [
          'Lablo is provided as it is and as available, without any promise that it works with your provider or never fails. To the extent the law allows, we are not liable for loss from its use, or from what you watch with it.',
          `We may change these terms. Your TV shows a change and asks you again; with a licence you may keep the old terms, without one you have ${k.noticeDays} days. Questions: ${k.contact}.`,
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
          'Your playlists, logins, favourites and viewing are kept on your TV. There is no account to make and no advertising, and we never learn which channels or films you watch.',
          "A few optional things leave your TV: an encrypted backup, sync between your TVs, a phone pairing or remote, and usage reports. Each TV also asks our server for its licence and the app's settings, and has a record there with no name or card, and an email only if you give one. This page says what each sends and how long it is kept.",
        ],
      },
      {
        heading: 'Your sources',
        paragraphs: [
          'The links and logins you add are kept on your TV. Lablo contacts your provider from the TV itself; our servers never fetch your provider and never see your streams.',
          "Your TV sends a login to its own provider the way the provider's address asks: without encryption when it starts with http. To us, a link or a login goes only inside a backup, a sync between your TVs or a phone pairing, and only encrypted (see below).",
        ],
      },
      {
        heading: "The TV's ID and your backup",
        paragraphs: [
          "Lablo asks before each use of this TV's device ID: to look for its backup, to start its free trial and to make the TV's licence ID, and to keep its backup. Only numbers made from the ID are sent. The ID itself never leaves your TV.",
          `The backup holds your sources, favourites, history, settings (with your city for prayer times), Lablo code and helpers' keys. It is encrypted on the TV, so we cannot read it, and kept under a number we cannot trace to you, until ${k.retention.backup} days without an update. You can turn it off, or leave out your logins, in Settings.`,
        ],
      },
      {
        heading: 'Sync between your TVs',
        paragraphs: [
          'Only TVs that share a Lablo code sync, each only after you choose Share on it. Your favourites, lineups, what you watched, settings, parental settings, sources (logins included) and viewers are encrypted on the TV with a key from the Lablo code, so we cannot read them.',
          `Each TV's own choices, such as its language, reports and player, never sync. A code's copies with no update for ${k.retention.sync} days are deleted.`,
        ],
      },
      {
        heading: 'Pairing your phone',
        paragraphs: [
          "When you add a source from your phone, the TV shows a short code and a link. What you type on the phone is encrypted for your TV only, so the server passes on a message it cannot read. If you type the short code instead of scanning, our server also passes on the TV's key. The TV names the source's server or file, and opens it only after you choose Add. A helper phone needs no code, and the TV asks the same way.",
          'A pairing is deleted after one hour, and a file you send from the phone after 24 hours; either can take up to a day more.',
        ],
      },
      {
        heading: 'The phone remote',
        paragraphs: [
          `What passes between your phone and your TV is encrypted end to end. Our relay passes it on and keeps none of it. It notes when a session ends (after ${k.room.hours} hours, or ${k.room.idleMinutes} minutes with nobody connected), hashes of its keys, and the day's use by each internet address, under a keyed hash.`,
          'Your phone keeps the key for your TV in its own browser. A phone you allow as a helper can add a source and change favourites, groups, channels and some settings from anywhere while Lablo is open.',
        ],
      },
      {
        heading: 'Usage and crash reports',
        paragraphs: [
          `Lablo can send usage and crash reports: which app version and kind of TV, how often playback starts, stalls or fails (as rough counts), and the kind of error. They never hold your links, logins or channel names, and go under a random number that changes every ${k.reports.idDays} days and after a wipe.`,
          `They are off until you turn them on, at setup or in Settings, and you can turn them off in Settings at any time. Nothing is noted or sent while a kids profile is in use. Reports already sent are kept ${k.retention.telemetry} days.`,
        ],
      },
      {
        heading: 'Setup steps in the reports',
        paragraphs: [
          'With the reports on, Lablo also notes a few steps, each once and with the same random number only: the first start, the first source, the first play, a return a week later, the start of the trial, and the lock when it ends.',
          `They are kept ${k.retention.telemetry} days like the other reports, and stop when you turn the reports off.`,
        ],
      },
      {
        heading: 'The report to support',
        paragraphs: [
          "Only when you choose \"Send a report to support\", Lablo sends your TV's model, language and time zone, the app's state, how many sources you have and their size, recent plays and errors, with no ID, no links and no logins. You get a support code to quote when you write to us.",
          `The report is kept ${k.retention.report} days. To limit abuse we keep a keyed hash of your internet address for up to a day, never the address.`,
        ],
      },
      {
        heading: 'Your licence record',
        paragraphs: [
          'For each TV, our licence server keeps a hash of its licence ID and of a secret, which cannot be linked to its backup or its device ID, with the kind of TV, the day it was first seen, and the day its trial started and its country. With it: your agreement to the terms, with its version, language, time and country.',
          "For each Lablo code: a hashed ID, each TV's brand and model sealed so that only the code's TVs can read them, when TVs joined, were last seen and were removed, refused joins, a freeze, and the last payment started.",
        ],
      },
      {
        heading: 'What each licence check notes',
        paragraphs: [
          'The TV number shown in Settings is the start of the hash your licence record is kept under: quote it to support.',
          "Each check notes its date and app version, the TV's country by its internet address and by its store, and whether that address is on a list of VPN and data-centre networks. Only the latest of each is kept, never the address.",
          `Each country a TV checked from is kept ${k.retention.country} days after its last check there, to spot a licence used across countries. A block or a freeze is kept with our reason, a payment it stopped with a hash of its receipt, and codes tried in vain as dates and counts.`,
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
          'We also keep what each purchase cost: the amount and its currency, its value in US dollars, and the country, by the internet address (never the address itself) or, on Samsung, by the store. We use them for our accounts and tax returns, to check that a payment is whole, in the daily totals and in an alert to ourselves, and keep them with the licence record above.',
        ],
      },
      {
        heading: 'Daily totals',
        paragraphs: [
          'Each day our server also counts totals from the reports and the licence records: new TVs, TVs that sent reports, plays that failed, crashes, TV features, guide matches and setup steps, by kind of TV, version or country, and purchases, gifts and refunds by product, store, country and currency. A total holds no install number, TV, code, email or address, so it is kept after the reports are deleted and after a record is erased.',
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
          'A refund deletes the address of its order at once, and the stop link in a mail about a purchase deletes it from all your purchases. Email updates are a list of their own, with their own stop link.',
          `A "Lost your code?" link works once, for ${k.buyerMail.lostLinkHours} hours.`,
        ],
      },
      {
        heading: 'Email updates',
        paragraphs: [
          `Only if you sign up for them on our website, we keep the email address you give, its language and the dates you signed up and confirmed: it is not linked to any TV, backup, pairing or purchase. Nothing is sent until you confirm it from the mail we send, and an address that is not confirmed is deleted after ${k.confirmHours} hours.`,
          'Every mail has a link to stop. Using it deletes your address at once.',
        ],
      },
      {
        heading: 'Your rights, contact',
        paragraphs: [
          `You can delete your backup from Settings, turn off reports at any time, and delete an email address with the stop link in our mails. To ask about your data, or about the record of your TV, write to ${k.contact} and quote the TV number shown in Settings.`,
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
