import type { TipId } from '@lablo/protocol/telemetry-buckets';
import type { AlertWords } from '../alerts/alert-host';
import type { CitiesFile } from '../cities/cities';
import type { CityChoice } from '../cities/city-picker';
import type { AppI18n } from '../i18n';
import type { TipsKey } from '../i18n/en-tips';
import { EN_TIPS } from '../i18n/en-tips';
import { addEnglish } from '../i18n/loaded';
import type { PlayerSettingsRow } from '../settings/player-settings';
import type { SettingsItem } from '../settings/settings-items';
import { mainCity } from './main-city';
import { prayerMarket } from './prayer-market';
import type { StripProps } from './TipStrip';
import { TipStrip } from './TipStrip';
import type { WhatsNewEntry } from './whats-new';

export type { StripProps } from './TipStrip';

/**
 * tips.js (RELAY steps 96i2, 96i3; docs/design/ux-pass.md L2): the one-time tips' cards and their
 * English words, a lazy file the build writes from this module (tools/build/src/lazy-files.ts's
 * `APP_LAZY`). Main keeps the start's budget (./tip-budget.ts) and the host that offers a tip,
 * loads this file quietly and shows the card (apps/tv/src/lazy/tips-file.ts).
 */

/** A tip card's "Show me": the Settings row whose page it opens (`Settings.openItem`). */
export type TipTarget = SettingsItem;
/** The row "Player"'s page opens on (`Settings.openItem`'s `row`). */
export type TipRow = PlayerSettingsRow;

/** A tip's card on the alert host: "Show me" and "Not now" (BACK answers "Not now"); "What's new"'s, "Show me" and OK, or OK alone. */
export interface TipCard {
  /** "Show me"'s page (none: the card has no "Show me"). */
  readonly target?: TipTarget;
  /** With `target` "player": the row its page opens on. */
  readonly row?: TipRow;
  /** Its words in the UI's language (the host's `AlertSpec.text`). */
  readonly text: (i18n: AppI18n) => AlertWords;
  /** Its buttons' ids (default main's `TIP_ACTIONS`, "Show me" and "Not now"); `show` opens `target`. */
  readonly actions?: readonly string[];
  /** The card its `next` answer shows (the welcome tour's chain, step 96j5): the tip then answers once, at the chain's end. */
  readonly next?: TipCard;
}

/** What the prayer offer reads from cities.js (main loads it quietly and passes it: tips.js can't import it). */
export type OfferCities = Pick<CitiesFile, 'book' | 'line' | 'choice'>;

/** The prayer offer: its card, and what its first button stores (null: no city button). */
export interface PrayerOffer {
  readonly card: TipCard;
  readonly choice: CityChoice | null;
}

export interface TipsFile {
  /** Tip `id`'s card, or null for an id with none. */
  card(id: string): TipCard | null;
  /** "What's new"'s card for `entry` (step 96i5, ./whats-new.ts): main passes the entry, so its list stays in main. */
  whatsNew(entry: WhatsNewEntry): TipCard;
  /**
   * The prayer offer (step 96j3, ux-pass L5) on a TV in `country`: its main city (./main-city.ts) as
   * the first button (`show`), "Another city" (`other`), "Not now" (`later`, BACK too); with no city
   * for the country (an Arabic TV elsewhere, or a TV that can't say), "Choose your city" and "Not now".
   */
  prayerOffer(cities: OfferCities, country: string | null): PrayerOffer;
  /**
   * The offer's Ramadan card (step 96j4, ux-pass L5) on a start in Ramadan: Iftar and Suhoor beside
   * the clock, "Choose your city" (`other`: the city picker) and "Not now" (`later`, BACK too).
   */
  prayerRamadan(): TipCard;
  /** "Prayer times are on" for `choice`, OK alone (step 96j3): after the offer stored a city. */
  prayerDone(choice: CityChoice): TipCard;
  /** The welcome tour's three cards (step 96j5, `welcomeCards`) for a TV in `language` and `country`. */
  welcome(language: string, country: string | null): readonly WelcomeCard[];
  /** The key strip (step 96i4): main's root paints it while main's host shows one (apps/tv/src/lazy/tip-strip.tsx). */
  readonly Strip: typeof TipStrip;
  /** Tip `id`'s key strip (step 96o2b), or null for an id with none. */
  strip(id: string): TipStripSpec | null;
}

/** A tip's key strip (step 96o2b): its words, and the element it sits above (`StripProps`). */
export interface TipStripSpec {
  readonly text: StripProps['text'];
  readonly above?: string;
}

/** A card's words: its title and its line, then "Show me" and "Not now". */
const words =
  (title: TipsKey, body: TipsKey) =>
  (i18n: AppI18n): AlertWords => ({ title: i18n.t(title), message: i18n.t(body), labels: [i18n.t('tips.showMe'), i18n.t('tips.later')] });

/**
 * A card's id: the usage report's tip ids but "What's new"'s (step 96i6, `@lablo/protocol`'s
 * `TIP_IDS`), so a card the report can't name doesn't build, and neither does a listed id with no card.
 * The prayer offer's cards are their own (`prayerOffer`, made per TV; `prayerRamadan`), and so are
 * the welcome tour's (`welcomeCards`); a key strip's tip has no card (`STRIPS`).
 */
type CardId = Exclude<TipId, 'whats-new' | 'prayer-offer' | 'prayer-ramadan' | 'welcome' | StripId>;

/** A key strip's tip id (steps 96o2b, 96o3): the usage report's too. */
type StripId = Extract<TipId, 'catchup-keys' | 'colour-keys'>;

const CARDS: { readonly [id in CardId]: TipCard } = {
  // After the first reminder set: follow a team, and Lablo lists its programmes to come.
  'follow-after-reminder': { target: 'follows', text: words('tips.follow.title', 'tips.follow.body') },
  // The start's second opening of the TV's own keyboard (once it closed): type on the phone instead (step 96i3).
  'keyboard-phone': { target: 'remote', text: words('tips.keyboard.title', 'tips.keyboard.body') },
  // The TV's first PIN kept (once its pad closed): a kids profile (step 96i3).
  'kids-after-pin': { target: 'viewerList', text: words('tips.kids.title', 'tips.kids.body') },
  // The first "Still watching?" (once the player closed): the sleep timer, on its row (step 96i3).
  'sleep-after-still': { target: 'player', row: 'sleep', text: words('tips.sleep.title', 'tips.sleep.body') },
  // The first phone taken (once its screen closed): a phone can help from anywhere (step 96i3).
  'helper-after-remote': { target: 'helpers', text: words('tips.helper.title', 'tips.helper.body') },
};

/**
 * The key strips (step 96o2b). `catchup-keys` (ux-pass W1): the first time the info bar opens onto a
 * live channel's timeline (player-state's `liveSeekOpened`), "◀ Rewind · OK Pause" just above the
 * bar: what Left and OK do there. `colour-keys` (step 96o3, ux-pass W2): the first time the focus rests
 * on a bar's button with a colour key's mark (player-state's `colourKeyFocused`), one line just above
 * the bar: a coloured mark is the remote's key of that colour.
 */
const STRIPS: { readonly [id in StripId]: TipStripSpec } = {
  'catchup-keys': {
    text: (i18n) => [
      { key: 'left', word: i18n.t('tips.liveRewind.left'), name: i18n.t('tips.key.left') },
      { key: 'ok', word: i18n.t('tips.liveRewind.ok'), name: i18n.t('tips.key.ok') },
    ],
    above: '.player__bar',
  },
  'colour-keys': { text: (i18n) => i18n.t('tips.colourKeys'), above: '.player__bar' },
};

/**
 * "What's new"'s card (step 96i5): "New in Lablo <version>", its lines as one paragraph (as the store
 * listing quotes them), then "Show me" and OK when it names a row, else OK alone.
 */
function whatsNewCard(entry: WhatsNewEntry): TipCard {
  const { show } = entry;
  const text = (i18n: AppI18n): AlertWords => ({
    title: i18n.t('whatsNew.title', { version: entry.version }),
    message: entry.lines.map((key) => i18n.t(key)).join(' '),
    labels: show === undefined ? [i18n.t('whatsNew.ok')] : [i18n.t('tips.showMe'), i18n.t('whatsNew.ok')],
  });
  return show === undefined ? { text, actions: ['ok'] } : { target: show, text, actions: ['show', 'ok'] };
}

/** The language a city's words are in: Arabic for an Arabic page, else English (cities.js has no other). */
const cityLanguage = (i18n: AppI18n): 'en' | 'ar' => (i18n.locale.language === 'ar' ? 'ar' : 'en');

/**
 * The prayer offer (step 96j3): the city's own name on its button, in the page's language (the
 * picker's row words, without the country); its pick as the picker would store it.
 */
function prayerOfferOf(cities: OfferCities, country: string | null): PrayerOffer {
  const city = mainCity(cities.book, country);
  const title = (i18n: AppI18n): Pick<AlertWords, 'title' | 'message'> => ({ title: i18n.t('prayerOffer.title'), message: i18n.t('prayerOffer.body') });
  if (city === null)
    return {
      card: { text: (i18n) => ({ ...title(i18n), labels: [i18n.t('prayerOffer.choose'), i18n.t('tips.later')] }), actions: ['other', 'later'] },
      choice: null,
    };
  return {
    card: {
      text: (i18n) => ({ ...title(i18n), labels: [cities.line(city, cityLanguage(i18n)).name, i18n.t('prayerOffer.other'), i18n.t('tips.later')] }),
      actions: ['show', 'other', 'later'],
    },
    choice: cities.choice(city),
  };
}

/** The Ramadan card (step 96j4): no city button (the picker only), "Choose your city" as on the offer with no city. */
const RAMADAN_CARD: TipCard = {
  text: (i18n) => ({ title: i18n.t('prayerRamadan.title'), message: i18n.t('prayerRamadan.body'), labels: [i18n.t('prayerOffer.choose'), i18n.t('tips.later')] }),
  actions: ['other', 'later'],
};

/** "Prayer times are on" (step 96j3): the city as stored, in the page's language, and OK ("What's new"'s word). */
function prayerDoneCard(choice: CityChoice): TipCard {
  return {
    text: (i18n) => ({
      title: i18n.t('prayerOffer.done'),
      message: i18n.t('prayerOffer.doneBody', { city: choice.city.label[cityLanguage(i18n)] }),
      labels: [i18n.t('whatsNew.ok')],
    }),
    actions: ['ok'],
  };
}

/**
 * A welcome card's feature (step 96j5, ux-pass U1): what its "Show me" opens, which main does (the
 * phone remote, the prayer offer, "My teams", "Profiles"): no card of the tour names a Settings row.
 */
export type WelcomeStep = 'phone' | 'prayer' | 'follow' | 'viewers';

/** A card of the welcome tour: "Show me", "Next" and "Skip" (BACK too); the last one "Show me" and "Done" (BACK too). */
export interface WelcomeCard extends TipCard {
  readonly step: WelcomeStep;
  readonly actions: readonly string[];
  /** The tour's following card ("Next"), none on the last. */
  readonly next?: WelcomeCard;
}

/**
 * The tour's buttons, by the answers the usage report counts for the tour's one `welcome` event
 * (`TIP_ANSWERS`): "Show me" `show`, "Skip" `later`, the last card's "Done" `ok`. "Next" (`next`)
 * shows the next card and is no answer of the tour.
 */
export const WELCOME_ACTIONS: readonly string[] = ['show', 'next', 'later'];
export const WELCOME_LAST_ACTIONS: readonly string[] = ['show', 'ok'];

/** Each feature's line (literal keys: ../i18n/en-licence.test.ts finds each file's keys by its source). */
const WELCOME_LINES: { readonly [step in WelcomeStep]: TipsKey } = {
  phone: 'welcome.phone',
  prayer: 'welcome.prayer',
  follow: 'welcome.follow',
  viewers: 'welcome.viewers',
};

/**
 * The welcome tour's features in order (step 96j5): the phone remote; prayer times on a prayer
 * market (an Arabic TV or a Gulf one: ./prayer-market.ts), else "My teams"; then the profiles.
 */
export function welcomeSteps(language: string, country: string | null): readonly WelcomeStep[] {
  return ['phone', prayerMarket(language, country) ? 'prayer' : 'follow', 'viewers'];
}

/**
 * The welcome tour's cards (step 96j5, docs/design/ux-pass.md U1), pure: "Welcome to Lablo (n of 3)"
 * over the feature's line, its buttons by `WELCOME_ACTIONS`, the last by `WELCOME_LAST_ACTIONS`;
 * each card's `next` is the one after it (main shows the first: the host follows the chain).
 */
export function welcomeCards(language: string, country: string | null): readonly WelcomeCard[] {
  const steps = welcomeSteps(language, country);
  const cards: WelcomeCard[] = [];
  let next: WelcomeCard | undefined;
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    const step = steps[index]!;
    const last = next === undefined;
    const card: WelcomeCard = {
      step,
      actions: last ? WELCOME_LAST_ACTIONS : WELCOME_ACTIONS,
      text: (i18n) => ({
        title: i18n.t('welcome.title', { n: index + 1, count: steps.length }),
        message: i18n.t(WELCOME_LINES[step]),
        labels: last ? [i18n.t('tips.showMe'), i18n.t('tips.done')] : [i18n.t('tips.showMe'), i18n.t('tips.next'), i18n.t('tips.skip')],
      }),
      ...(next === undefined ? {} : { next }),
    };
    cards.unshift(card);
    next = card;
  }
  return cards;
}

/** tips.js's entry: its English words join the app's, its cards and the key strip. */
export function openTips(): TipsFile {
  addEnglish(EN_TIPS);
  return {
    card: (id) => (Object.prototype.hasOwnProperty.call(CARDS, id) ? CARDS[id as CardId] : null),
    whatsNew: whatsNewCard,
    prayerOffer: prayerOfferOf,
    prayerRamadan: () => RAMADAN_CARD,
    prayerDone: prayerDoneCard,
    welcome: welcomeCards,
    Strip: TipStrip,
    strip: (id) => (Object.prototype.hasOwnProperty.call(STRIPS, id) ? STRIPS[id as StripId] : null),
  };
}
