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

export type HelpTopic = 'add' | 'play' | 'features' | 'phone' | 'family' | 'prayer' | 'licence' | 'keys' | 'support' | 'codes';

/** The topics in the order of the page: "how do I…" first, the error codes on one page at the end (step 96r1, L3). */
export const HELP_TOPICS: readonly HelpTopic[] = ['add', 'play', 'features', 'phone', 'family', 'prayer', 'licence', 'keys', 'support', 'codes'];

/** The topics about a settings row that can hide ("Licence" where the lock is off, "Prayer times" without its page): listed while `listed` says their row is. */
export function helpTopics(listed: (row: 'prayer' | 'licence') => boolean): HelpTopic[] {
  return HELP_TOPICS.filter((topic) => (topic !== 'prayer' && topic !== 'licence') || listed(topic));
}

/** What a topic's page can do itself, with its first button (step 96r2, L4): open "Sources", "Check the connection", or send the report to support. */
export type HelpAction = 'sources' | 'connection' | 'report';

/** The topics whose page does its step. */
export const HELP_ACTIONS: { readonly [T in HelpTopic]?: HelpAction } = { add: 'sources', play: 'connection', support: 'report' };

/** One block of a topic's page. */
export type HelpBlock =
  /** A paragraph. */
  | { readonly kind: 'p'; readonly text: string }
  /** A term and what it says: an error code (`ltr`, never translated) or a remote's key. */
  | { readonly kind: 'item'; readonly term: string; readonly text: string; readonly ltr: boolean }
  /** The support address, left to right in every language, after its label. */
  | { readonly kind: 'mail'; readonly text: string }
  /** The support code a sent report gave (its label), or `none` when none was sent. */
  | { readonly kind: 'code'; readonly text: string; readonly none: string };

export interface HelpTopicText {
  readonly title: string;
  /** The line under the topic's name in the list. */
  readonly hint: string;
  readonly blocks: readonly HelpBlock[];
}

/** Every topic's words in one language. */
export type HelpTopicTexts = Readonly<Record<HelpTopic, HelpTopicText>>;

/** The catalog names a help line quotes, the screen's own words, by their keys (the licence's buttons are typed: their words come with licence.js, and help-page.test.ts pins them). */
export const HELP_NAMES = {
  sources: 'settings.sources',
  addPhone: 'sources.addPhone',
  add: 'pair.add',
  connection: 'settings.connection',
  report: 'help.sendReport',
  home: 'home.title',
  search: 'search.title',
  remind: 'details.remind',
  follows: 'settings.follows',
  reminders: 'settings.reminders',
  prayer: 'settings.prayer',
  profiles: 'settings.viewerList',
  watching: 'viewers.switch',
  parental: 'settings.parental',
  channels: 'settings.channels',
  appearance: 'settings.appearance',
  player: 'settings.player',
  backup: 'settings.backup',
  remote: 'settings.remote',
  phones: 'settings.helpers',
  licence: 'settings.licence',
} as const;

export type HelpNames = Readonly<Record<keyof typeof HELP_NAMES, string>>;

/** Every name as `of` says it: the catalog's word for its key (the page), or a mark (the tests). */
export function helpNamesBy(of: (key: (typeof HELP_NAMES)[keyof HelpNames], name: keyof HelpNames) => string): HelpNames {
  const names = {} as Record<keyof HelpNames, string>;
  for (const name of Object.keys(HELP_NAMES) as (keyof HelpNames)[]) names[name] = of(HELP_NAMES[name], name);
  return names;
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
