/**
 * The new home page's words (RELAY step 89b): the catalog keys each section of
 * docs/design/site-redesign.md's "The home page, top to bottom" draws, in order, and the numbers
 * they take. `HomePage.tsx` draws them in this order (step 89d).
 *
 * Every sentence is the store listing's (`docs/store/listing-<lang>.md`), the legal text's or
 * `home.meta.*`'s own, in its language, and test/home-words.test.ts fails one that isn't. The
 * numbers are placeholders filled from `HOME_PARAMS`, which reads `LICENCE_TERMS` and the site's
 * languages: never typed.
 *
 * `withPrices`: an item that speaks of the trial, the licence or sync (a Lablo code) shows only where
 * the licence section does, when `LABLO_WEB_PRICES` is set, as the listings carry the paid and sync
 * paragraphs only where the lock is on (listing-en.md, "The paid paragraph"). `false`: only without
 * prices, so each state keeps six tiles and six questions. Absent: always.
 */
import { LICENCE_TERMS } from '@lablo/protocol/legal';
import type { MessageKey } from '../phone/catalog';
import { LANGS } from '../phone/lang';

/** The values of the home keys' placeholders. */
export const HOME_PARAMS = {
  weeks: LICENCE_TERMS.trialDays / 7,
  tvs: LICENCE_TERMS.tvs,
  days: LICENCE_TERMS.refundDays,
  langs: LANGS.length,
} as const;

export interface HomeItem {
  readonly title: MessageKey;
  readonly text: MessageKey;
  readonly withPrices?: boolean;
}

/**
 * The hero: a chip, the `<h1>` (the listing's tagline), the paragraph (`home.meta.description`),
 * the note under the buttons, and the TV picture's `alt` (a label, step 89d).
 */
export const HOME_HERO = { chip: 'home.hero.chip', title: 'home.hero.title', text: 'home.meta.description', note: 'home.hero.note', alt: 'home.hero.alt' } as const satisfies Record<string, MessageKey>;

/** The env name that switches the sale on (`server/sale.ts`' `SALE_PRICES_ENV`; home-words.test.ts pins them equal). */
export const HOME_PRICES_ENV = 'LABLO_WEB_PRICES';

/**
 * Whether the page is in its "with prices" state: `LABLO_WEB_PRICES` set and not empty, as `/buy`
 * reads the sale's switch. Only the switch: the prices themselves are `/buy`'s, per visitor, so a
 * malformed value shows the licence section and leaves the error to `/buy`.
 */
export function homeHasPrices(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  const value = env[HOME_PRICES_ENV];
  return value !== undefined && value !== '';
}

/** The facts strip under the hero. */
export const HOME_FACTS: readonly HomeItem[] = [
  { title: 'home.fact.ads', text: 'home.fact.adsLine' },
  { title: 'home.fact.signup', text: 'home.fact.signupLine' },
  { title: 'home.fact.langs', text: 'home.fact.langsLine' },
  { title: 'home.fact.tvs', text: 'home.fact.tvsLine', withPrices: true },
];

/** "What it does": the two large tiles, then the six small ones. */
export const HOME_TILES_LARGE: readonly HomeItem[] = [
  { title: 'home.tile.guide', text: 'home.tile.guideText' },
  { title: 'home.tile.phone', text: 'home.tile.phoneText' },
];

export const HOME_TILES: readonly HomeItem[] = [
  { title: 'home.tile.langs', text: 'home.tile.langsText' },
  { title: 'home.tile.private', text: 'home.tile.privateText' },
  { title: 'home.tile.sync', text: 'home.tile.syncText', withPrices: true },
  { title: 'home.tile.watch', text: 'home.tile.watchText' },
  { title: 'home.tile.kids', text: 'home.tile.kidsText' },
  { title: 'home.tile.prayer', text: 'home.tile.prayerText' },
  { title: 'home.tile.access', text: 'home.tile.accessText', withPrices: false },
];

/** The licence section (only with prices): its heading, the trial, the TVs and the refund, then the link to `/buy`. */
export const HOME_LICENCE = {
  title: 'home.licence.title',
  lines: ['home.licence.trial', 'home.licence.tvs', 'home.licence.refund'],
  buy: 'home.licence.buy',
} as const satisfies { readonly title: MessageKey; readonly lines: readonly MessageKey[]; readonly buy: MessageKey };

/** The questions, each a `<details>`: the question, then its answer. */
export const HOME_QUESTIONS: readonly HomeItem[] = [
  { title: 'home.faq.channels', text: 'home.faq.channelsA' },
  { title: 'home.faq.tvs', text: 'home.faq.tvsA' },
  { title: 'home.faq.add', text: 'home.faq.addA' },
  { title: 'home.faq.after', text: 'home.faq.afterA', withPrices: true },
  { title: 'home.faq.more', text: 'home.faq.moreA', withPrices: true },
  { title: 'home.faq.help', text: 'home.faq.helpA', withPrices: false },
  { title: 'home.faq.safe', text: 'home.faq.safeA', withPrices: false },
  { title: 'home.faq.account', text: 'home.faq.accountA' },
];

/** The header's section links (the licence's only with prices), and the labels around the sections. */
export const HOME_NAV: readonly { readonly label: MessageKey; readonly section: string; readonly withPrices?: boolean }[] = [
  { label: 'home.nav.features', section: 'features' },
  { label: 'home.howTitle', section: 'how' },
  { label: 'home.nav.licence', section: 'licence', withPrices: true },
  { label: 'home.faq.title', section: 'questions' },
];

/** The items of a list that show in a state: with prices or without. */
export function homeItems<T extends { readonly withPrices?: boolean }>(items: readonly T[], prices: boolean): T[] {
  return items.filter((item) => item.withPrices === undefined || item.withPrices === prices);
}
