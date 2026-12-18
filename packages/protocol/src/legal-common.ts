/**
 * The legal text's shared part (RELAY steps 40d and 84e1): the types, the draft's flag and mark,
 * and the facts every language quotes (the contact address, the retention numbers, the licence's and
 * the relay's numbers since step 85a1, a buyer's email since step 87h). The words are
 * in ./legal-en.ts, ./legal-ar.ts, ./legal-fr.ts and ./legal-es.ts (step 84e3), one file per language, each a function of `LEGAL_FACTS` that
 * imports only types from here. ./legal.ts puts them together for the web app (`/terms`, `/privacy`,
 * the home and buy pages); the TV takes each language's text with its language's file (Settings ›
 * "About Lablo": English with en-settings.js, the others with ar.js, fr.js and es.js), so settings.js
 * holds only this file.
 *
 * THE TEXT IS A FACTUAL DRAFT FOR COUNSEL (Omar's answer, leg 153): it says what the app and the
 * servers do today (architecture.md §3: what is kept, for how long), in plain words, and every
 * page of it carries `LEGAL_DRAFT_MARK` while `LEGAL_DRAFT` is true. Counsel's text replaces it
 * before launch (the legal track, PLAN.md §7); that edit sets `LEGAL_DRAFT` to false. The release
 * check (`tools/build/src/legal-gate.ts`, `pnpm build:tv --release`) refuses a build while it is
 * true, and a unit test ties the privacy text to the retention numbers below.
 *
 * Plain data: this module imports only ./refunds.ts and ./legal-version.ts, plain data too (an e2e spec, the web app and
 * the TV read it; zod stays out of the TV's settings.js).
 */
import type { RefundRule } from './refunds';
import { REFUND_RULES } from './refunds';
import { TERMS_NOTICE_DAYS } from './legal-version';

export type LegalLang = 'en' | 'ar' | 'fr' | 'es';
export type LegalDocId = 'terms' | 'privacy';

/** True while the text is the draft. Counsel's final text sets it to false. */
export const LEGAL_DRAFT = true;

/** The mark every page of a draft carries, per language (tools/build/src/legal-gate.ts's `DRAFT_PHRASES` lists them too). */
export const LEGAL_DRAFT_MARK: Readonly<Record<LegalLang, string>> = { en: 'Draft for counsel', ar: 'مسودة للمراجعة القانونية', fr: 'Ébauche pour révision juridique', es: 'Borrador para revisión legal' };

/** The day this text was last written (ISO date), shown on the web pages. */
export const LEGAL_UPDATED = '2026-12-17';

/** Where to write about the terms, the privacy policy or an infringement notice (public on purpose). */
export const LEGAL_CONTACT = 'info@lablo.net';

/**
 * How long the servers keep what they keep, in days (architecture.md §3.2 "Retention"); the privacy text says the same numbers.
 * `sync` since step 85a1: a Lablo code's synced copies with no push for this long (./sync-limits.ts's `SYNC_KEEP_DAYS`).
 * `country` since step 94c6: a country a TV's licence checks came from, after the last check from it (apps/web's `TV_COUNTRY_KEEP_MS`).
 */
export const RETENTION_DAYS = { backup: 180, telemetry: 90, report: 30, sync: 180, country: 365 } as const;

/**
 * The shorter limits the next privacy text states (legal task 12), beside the ones above: until the
 * owner's yes to the daily job's deletes, `RETENTION_DAYS.country` still drives the check's own
 * delete and the live text, the unpaid order's address goes with its order (30 days), and the buy
 * page keeps a code 30 days (apps/web's `KEPT_FOR_MS`). The PR after that yes moves these into
 * `RETENTION_DAYS` and the texts together.
 */
export const RETENTION_NEXT = { country: 90, orderEmail: 7, browserCode: 7 } as const;

/**
 * The end dates of the records that had none (legal task 12), in days: the daily job's end sweeps
 * (apps/web's `record-ends.ts`) count what each would delete and delete nothing until the owner's
 * yes. A month is counted short (24 months = 730 days): a limit is the longest a record stays.
 * - `trial`: a TV's record and its agreements, after its last check (else its first);
 * - `vpnSeen`: the day its address was on the VPN list (the date is emptied, the row stays);
 * - `household`: a Lablo Code with no licence, after its last TV was seen;
 * - `paymentStart`, `paymentIssue`: a payment started and not finished, a note about one that went wrong;
 * - `voucherSeal`: the sealed copy of a code for one use, after that use;
 * - `subscriber`: an address for email updates, after it was confirmed;
 * - `consentProof`: the proof of that yes, after the updates stopped;
 * - `takedown`: the sender of a notice and their reference (built after the owner's yes).
 */
export const RECORD_END_DAYS = { trial: 730, vpnSeen: 90, household: 730, paymentStart: 30, paymentIssue: 365, voucherSeal: 90, subscriber: 730, consentProof: 1095, takedown: 1095 } as const;

/** How long an email address that was never confirmed is kept, in hours (RELAY step 83c; the server's `SUBSCRIBE_CONFIRM_MS`). */
export const EMAIL_CONFIRM_HOURS = 48;

/**
 * The usage reports' random number: the days before a TV makes a new one. A copy of
 * ./telemetry-buckets.ts's `TELEMETRY_ID_DAYS`, pinned in legal.test.ts.
 */
export const REPORTS_TERMS = { idDays: 30 } as const;

/**
 * The licence's numbers the terms quote (RELAY step 85a1): the TVs a One covers (decision 20; the
 * texts say "one TV" in words, so legal.test.ts asks for a rewording if it is ever more), the TVs
 * a Lablo code holds and a Home covers, the removals allowed in a window of days, the free trial's
 * days, and the days a TV with a licence may be without the internet. Copies: legal.test.ts pins `oneTvs`
 * and `tvs` to ./licence.ts's `LICENCE_KINDS` and `tvs` to its `LICENCE_SEATS_MAX`,
 * `removals` and `removalDays` to its `SEAT_REMOVALS_MAX` and `SEAT_REMOVALS_DAYS`, `trialDays` to
 * the committed config's `licence.trialDays` (production's is step 34's); `offlineDays` to ./rules.ts's `LICENCE_OFFLINE_DAYS`.
 */
export const LICENCE_TERMS = { oneTvs: 1, tvs: 5, removals: 5, removalDays: 30, trialDays: 42, offlineDays: 60 } as const;

/**
 * The phone remote's relay rooms (step 85a1): a room ends this many hours after it opened, or after
 * this many minutes with nobody connected. Copies of ./relay.ts's `RELAY_ROOM_TTL_MS` and
 * `RELAY_ROOM_IDLE_MS`, pinned in legal.test.ts.
 */
export const RELAY_ROOM_LIMITS = { hours: 12, idleMinutes: 10 } as const;

/** Who sells Lablo, as the law wants a buyer to read it: on the copy of each contract and in each mail. */
export interface Company {
  readonly name: string;
  /** Its legal form. */
  readonly form: string;
  readonly address: string;
  /** Its number in the commercial register, and its tax number; null where it has none. */
  readonly register: string | null;
  readonly tax: string | null;
  readonly phone: string;
}

/** The seller. Null: every line that would name it is left out, and nothing is sold (apps/web's company.ts). */
export const COMPANY: Company | null = null;

/** The most we pay under the terms, in US dollars, where the buyer paid less (the key points say it). */
export const LIABILITY_USD = 50;

/** A buyer's optional email, as the privacy text tells it (`BUYER_MAIL_FACTS`). */
export interface BuyerMailFacts {
  /** How long a "Lost your code?" link works, in hours. */
  readonly lostLinkHours: number;
  /** How long the code mail is tried after the payment, in days; then the code's sealed copy is erased unsent. */
  readonly codeRetryDays: number;
  /** How long an order's address is kept while no TV has used its code, in days after the payment. */
  readonly unusedKeptDays: number;
}

/**
 * A buyer's optional email (decision 16, RELAY step 87h): how long an address is kept, the
 * lost-code link's hours and the code mail's days of tries. Copies, since this module imports
 * nothing: apps/web/test/legal-page.test.ts pins them to the web server's `LOST_LINK_HOURS`
 * (lost/flow.ts), `CODE_MAIL_RETRY_MS` and `BUYER_UNUSED_KEPT_MS` (buyer-mail.ts). The pass
 * reminders' days and the address kept after a pass's end went with them (decision 20's Q6, steps
 * 90b4 and 90b5): an address now comes only with a website code.
 */
export const BUYER_MAIL_FACTS: BuyerMailFacts = { lostLinkHours: 24, codeRetryDays: 7, unusedKeptDays: 365 };

/** The facts the texts quote, which each language's text is written from (./legal-en.ts and the others). */
export interface LegalFacts {
  readonly contact: string;
  readonly retention: { readonly [K in keyof typeof RETENTION_DAYS]: number };
  readonly confirmHours: number;
  readonly reports: { readonly [K in keyof typeof REPORTS_TERMS]: number };
  readonly licence: { readonly [K in keyof typeof LICENCE_TERMS]: number };
  /** What is paid back, by country. */
  readonly refunds: { readonly [K in keyof typeof REFUND_RULES]: Pick<RefundRule, 'days' | 'moneyDays'> };
  readonly room: { readonly [K in keyof typeof RELAY_ROOM_LIMITS]: number };
  /** Since step 87h. */
  readonly buyerMail: BuyerMailFacts;
  readonly liabilityUsd: number;
  /** The days a TV without a licence may go on after a "no" to changed terms. */
  readonly noticeDays: number;
}

export const LEGAL_FACTS: LegalFacts = { contact: LEGAL_CONTACT, retention: RETENTION_DAYS, confirmHours: EMAIL_CONFIRM_HOURS, reports: REPORTS_TERMS, licence: LICENCE_TERMS, refunds: REFUND_RULES, room: RELAY_ROOM_LIMITS, buyerMail: BUYER_MAIL_FACTS, liabilityUsd: LIABILITY_USD, noticeDays: TERMS_NOTICE_DAYS };

export interface LegalSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
}

export interface LegalDoc {
  readonly title: string;
  readonly sections: readonly LegalSection[];
}

/** The words around the documents on the TV (the page's buttons and counter) and on the web. */
export interface LegalChrome {
  /** The "About Lablo" page's title. */
  readonly about: string;
  readonly aboutLine: string;
  readonly disclaimer: readonly string[];
  /** Others' data the app ships, as their licences ask (step 69c2: GeoNames' cities, CC BY 4.0). */
  readonly credits: readonly string[];
  readonly version: string;
  readonly terms: string;
  readonly termsHint: string;
  readonly privacy: string;
  readonly privacyHint: string;
  readonly previous: string;
  readonly next: string;
  readonly close: string;
  /** "Page 2 of 6". */
  readonly pageOf: (n: number, total: number) => string;
  readonly updated: string;
  readonly contact: string;
  /** What follows a label on the web ("Last updated", "Contact"): ':' but French's no-break space and ':' (step 84e3). */
  readonly colon: string;
}

/** One language's legal text: its two documents and the words around them. */
export interface LegalText {
  /** The language it is written in. */
  readonly lang: LegalLang;
  readonly docs: Readonly<Record<LegalDocId, LegalDoc>>;
  readonly chrome: LegalChrome;
  /** The terms until the last change, for as long as a TV may go on under them (docs/runbooks/licence.md, "When the terms change"). */
  readonly before?: LegalDoc;
}

/** A language's legal text, written from the facts (./legal-en.ts's `englishLegal`, ./legal-ar.ts's `arabicLegal`, ./legal-fr.ts's `frenchLegal`, ./legal-es.ts's `spanishLegal`). */
export type LegalTexts = (facts: LegalFacts) => LegalText;

/** One language's ten key points (./legal-key-en.ts and the others), before they are cut to a country (`keyPoints`). */
export interface LegalKeys {
  /** Points 1 to 10 in order. The sixth (a change of mind) is followed by lines of `refunds`; the ninth is empty: `law` has its sentences. */
  readonly points: readonly string[];
  /** The sixth point's lines: each country with a refund of its own, then every other. */
  readonly refunds: { readonly [K in keyof typeof REFUND_RULES]: string } & { readonly none: string };
  /** The ninth point's sentences. */
  readonly law: { readonly egypt: string; readonly saudi: string; readonly saudiAlone: string; readonly california: string };
  /** What the last change changed, and why: shown over the points where a TV agreed to older terms, or saw an older privacy policy. */
  readonly changed?: { readonly terms?: readonly string[]; readonly policy?: readonly string[] };
}

/** One language's key points, written from the facts (./legal-key-en.ts's `englishKeys`, and the others). */
export type LegalKeyTexts = (facts: LegalFacts) => LegalKeys;

/** A key point as drawn: its sentences, then its lines if it has any. */
export interface KeyPoint {
  readonly text: string;
  readonly lines: readonly string[];
}

/** The key points that say something else in some countries (from 0). */
const REFUND_POINT = 5;
const LAW_POINT = 8;

/**
 * The ten key points for a TV whose store is in `country`: its own refund line and its own law. With
 * no country (the website's page, a TV whose store doesn't say) every line. Saudi Arabia reads two
 * refund lines: its own has a first day, and the other says what holds before it.
 */
export function keyPoints(keys: LegalKeys, country: string | null): KeyPoint[] {
  const { refunds, law } = keys;
  return keys.points.map((text, n): KeyPoint => {
    if (n === REFUND_POINT) {
      if (country === null) return { text, lines: [refunds.EG, refunds.QA, refunds.SA, refunds.none] };
      if (country === 'SA') return { text, lines: [refunds.SA, refunds.none] };
      return { text, lines: [country === 'EG' ? refunds.EG : country === 'QA' ? refunds.QA : refunds.none] };
    }
    if (n !== LAW_POINT) return { text, lines: [] };
    if (country === 'SA') return { text: law.saudiAlone, lines: [] };
    return { text: law.egypt + (country === null ? ' ' + law.saudi : '') + (country === null || country === 'US' ? ' ' + law.california : ''), lines: [] };
  });
}
