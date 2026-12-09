import { HELP } from '../i18n/loaded';

/**
 * Settings › "Help" (RELAY step 40c): its topics, the shape of their words, and the look-up. The
 * words themselves are NOT in the catalogs (every key of main's catalog ships in main.js, and the
 * help is long), and since step 84e1 not in settings.js either: each language's help rides its
 * language's file, as its catalog does (apps/tv/src/i18n/help-<language>.ts: English with
 * en-settings.js, Arabic, French and Spanish with ar.js, fr.js and es.js), and `HELP`
 * (../i18n/loaded.ts) keeps them once in. The row's name and line ("Help") are catalog keys.
 *
 * The names of the app's own rows and buttons come in from the catalogs (`HelpNames`), so a help
 * line says what the screen says, in every language. A topic is a title, a line for the topics'
 * list and its blocks; the page draws them in order. `pseudo` (en-XA) goes through
 * `pseudoLocalize` in the page, as the catalogs do.
 *
 * Main-safe code, as the settings are: no regex, no `.split(`, no spread. It imports only
 * ../i18n/loaded.ts, which imports only the catalogs (the e2e spec reads the address and the topics
 * from here, and an import reaching `@lablo/ui` breaks root tsc).
 */

/** The support address, public on purpose (Omar, step 40; info@lablo.net since step 34, decision 18). */
export const SUPPORT_EMAIL = 'info@lablo.net';

export type HelpTopic = 'add' | 'play' | 'account' | 'stream' | 'other' | 'keys' | 'support';

/** The topics in the order of the page. */
export const HELP_TOPICS: readonly HelpTopic[] = ['add', 'play', 'account', 'stream', 'other', 'keys', 'support'];

/** One block of a topic's page. */
export type HelpBlock =
  /** A paragraph. */
  | { readonly kind: 'p'; readonly text: string }
  /** A term and what it says: an error code (`ltr`, never translated) or a remote's key. */
  | { readonly kind: 'item'; readonly term: string; readonly text: string; readonly ltr: boolean }
  /** The support address, left to right in every language, after its label. */
  | { readonly kind: 'mail'; readonly text: string }
  /** The support code "Send a report to support" showed (its label), or `none` when it hasn't sent one. */
  | { readonly kind: 'code'; readonly text: string; readonly none: string };

export interface HelpTopicText {
  readonly title: string;
  /** The line under the topic's name in the list. */
  readonly hint: string;
  readonly blocks: readonly HelpBlock[];
}

/** Every topic's words in one language. */
export type HelpTopicTexts = Readonly<Record<HelpTopic, HelpTopicText>>;

/** The catalog names a help line quotes: the screen's own words. */
export interface HelpNames {
  readonly sources: string;
  readonly addPhone: string;
  readonly connection: string;
  readonly report: string;
}

/** One language's help, with the catalog's names put in (help-<language>.ts's export). */
export type HelpTexts = (names: HelpNames) => HelpTopicTexts;

/** The languages the help is written in: the app's (`HELP`'s keys). */
export type HelpLanguage = keyof typeof HELP;

/** What a topic shows with no help in at all (never on a TV: English comes with Settings' own words). */
const NO_TOPIC: HelpTopicText = { title: '', hint: '', blocks: [] };

/**
 * A topic's words in `language`, once its file is in; else in English, as the catalogs fall back
 * (a language whose file failed paints in English anyway: `appI18n`).
 */
export function helpTopic(language: HelpLanguage, names: HelpNames, topic: HelpTopic): HelpTopicText {
  const texts = HELP[language] ?? HELP.en;
  return texts === undefined ? NO_TOPIC : texts(names)[topic];
}
