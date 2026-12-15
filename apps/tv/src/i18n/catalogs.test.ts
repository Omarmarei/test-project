import { PLURAL_CATEGORIES, stripIsolates } from '@lablo/core';
import { messageArguments, parseMessage, pluralBranches, pseudoLocalize, resolveLocale } from '@lablo/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { AR } from './ar';
import type { MessageKey } from './en';
import { ENGLISH as EN } from './english';
import { CATALOG_DRAFT as ES_DRAFT, ES } from './es';
import { CATALOG_DRAFT, FR } from './fr';
import { LANGUAGES } from '../onboarding/onboarding-state';
import { CHOOSE_LANGUAGE, LANGUAGE_NAMES, appI18n, languageTag, stepLanguage } from './index';
import { LOADED } from './loaded';

const KEYS = Object.keys(EN) as MessageKey[];
const ARABIC_LETTER = /[\u0621-\u064a]/;
const LATIN_LETTER = /[A-Za-z]/;

/** Sample arguments: every name a message uses, as text or a number by its kind. */
function sampleArgs(key: MessageKey): Record<string, string | number> {
  const args: Record<string, string | number> = {};
  for (const entry of messageArguments(parseMessage(EN[key]))) {
    const [name = '', kind] = entry.split(':');
    args[name] = kind === 'argument' ? 'Lablo' : 7;
  }
  return args;
}

describe('the catalogs', () => {
  it('have the same keys in English and Arabic', () => {
    expect(Object.keys(AR).sort()).toEqual([...KEYS].sort());
    // (Arabic is in through test/vitest-setup.ts, as on a TV once ar.js has loaded; licence.js's
    // English words too, as once licence.js has, step 74a1.)
    expect(LOADED.en).toEqual(EN);
    expect(LOADED.ar).toBe(AR);
  });

  it.each(KEYS)('%s parses in both languages and in en-XA, with the same arguments', (key) => {
    const english = messageArguments(parseMessage(EN[key])).sort();
    expect(messageArguments(parseMessage(AR[key])).sort()).toEqual(english);
    expect(messageArguments(parseMessage(pseudoLocalize(EN[key]))).sort()).toEqual(english);
  });

  it.each(KEYS)('%s gives every plural category its language uses', (key) => {
    const categories = (language: 'en' | 'ar', source: string): string[] =>
      pluralBranches(parseMessage(source)).map((line) => {
        const [name = '', keys = ''] = line.split(': ');
        const branches = keys.split(' ');
        const missing = PLURAL_CATEGORIES[language].filter((c) => branches.indexOf(c) < 0);
        return `${name}: ${missing.length === 0 ? 'complete' : `missing ${missing.join(' ')}`}`;
      });
    const english = categories('en', EN[key]);
    expect(english.every((line) => line.endsWith('complete')), english.join('; ')).toBe(true);
    const arabic = categories('ar', AR[key]);
    expect(arabic.every((line) => line.endsWith('complete')), arabic.join('; ')).toBe(true);
    expect(arabic.length).toBe(english.length);
  });

  it.each(KEYS)('%s reads as Arabic in Arabic and has no Latin words of its own', (key) => {
    const text = stripIsolates(appI18n('ar-SA').t(key, sampleArgs(key))).replace(/Lablo/g, '');
    expect(ARABIC_LETTER.test(text), text).toBe(true);
    expect(LATIN_LETTER.test(text), text).toBe(false);
  });

  it.each(KEYS)('%s leaves no placeholder unfilled in any locale', (key) => {
    for (const locale of ['en-US', 'ar-SA', 'en-XA']) {
      const text = appI18n(locale).t(key, sampleArgs(key));
      expect(text, `${locale}: ${text}`).not.toMatch(/[{}#]/);
    }
  });

  it('keeps bidi controls out of the catalogs (the runtime adds the isolates)', () => {
    for (const key of KEYS) {
      expect(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(EN[key] + AR[key] + FR[key] + ES[key]), key).toBe(false);
    }
  });
});

describe('the words of the UX pass (RELAY step 96c)', () => {
  const CATALOGS = { en: EN, ar: AR, fr: FR, es: ES } as const;

  it('gives "from the beginning" one name in each language: the programme\u2019s, the movie\u2019s and the player\u2019s (V2)', () => {
    for (const [language, catalog] of Object.entries(CATALOGS)) {
      expect([catalog['details.archive'], catalog['movie.restart']], language).toEqual([catalog['player.startOver'], catalog['player.startOver']]);
    }
  });

  it('names the archive "Replay", and says so when a channel has none (V2)', () => {
    expect(EN['badge.catchUp']).toBe('Replay');
    expect(EN['player.liveAgain']).toBe('This channel has no replay: back to live');
    // The badge is short enough for a live row in Arabic too.
    expect(AR['badge.catchUp']).toBe('\u0625\u0639\u0627\u062f\u0629');
  });

  it('asks "Wrong guide?" on the programme\u2019s mapping button, and keeps the page\u2019s title (V3)', () => {
    expect([EN['details.mapping'], AR['details.mapping'], FR['details.mapping'], ES['details.mapping']]).toEqual(['Wrong guide?', '\u0627\u0644\u062f\u0644\u064a\u0644 \u063a\u064a\u0631 \u0635\u062d\u064a\u062d\u061f', 'Mauvais guide?', '\u00bfGu\u00eda incorrecta?']);
    expect(EN['mapping.title']).toBe('Guide channel');
  });

  it('says in Arabic "allow" as a verb on the consent button, and "off" as a state, not the verb-noun \u0625\u064a\u0642\u0627\u0641 (V6)', () => {
    expect(AR['onboarding.allow']).toBe('\u0627\u0633\u0645\u062d');
    expect([AR['tracks.off'], AR['appearance.logos.off']]).toEqual(['\u0645\u062a\u0648\u0642\u0641\u0629', '\u0645\u062a\u0648\u0642\u0641\u0629']);
    // A real "turn off" button keeps the verb-noun.
    expect(AR['backup.offConfirm']).toBe('\u0625\u064a\u0642\u0627\u0641');
  });

  it('gives the channels played last one name, and Search\u2019s channels one, in each language (V5, step 96z)', () => {
    for (const [language, catalog] of Object.entries(CATALOGS)) {
      // The live rail's entry and Home's shelf; Search's filter and the row it narrows to.
      expect(catalog['live.recent'], language).toBe(catalog['home.channels']);
      expect(catalog['search.filterLive'], language).toBe(catalog['search.rowLive']);
    }
    expect([EN['live.recent'], EN['search.filterLive']]).toEqual(['Recent channels', 'Channels']);
  });

  it('names the guides\u2019 page for what it lists, not as the header\u2019s guide: "Guide sources", in its row and its title (V5, step 96z)', () => {
    for (const [language, catalog] of Object.entries(CATALOGS)) expect(catalog['settings.guides'], language).toBe(catalog['guides.title']);
    expect([EN['guides.title'], AR['guides.title'], FR['guides.title'], ES['guides.title']]).toEqual(['Guide sources', '\u0645\u0635\u0627\u062f\u0631 \u0627\u0644\u062f\u0644\u064a\u0644', 'Sources du guide', 'Fuentes de la gu\u00eda']);
  });
});

describe('the end of setup (RELAY step 96g1)', () => {
  const CATALOGS = { en: EN, ar: AR, fr: FR, es: ES } as const;
  const SETUP = /^(onboarding|done|loading|pair|restore)\./;

  it('says "adult" on no setup screen, in any language (U10)', () => {
    const said: string[] = [];
    for (const [language, catalog] of Object.entries(CATALOGS)) {
      for (const [key, value] of Object.entries(catalog)) {
        if (SETUP.test(key) && /adult|adulte|adultos|\u0628\u0627\u0644\u063a/i.test(value)) said.push(`${language} ${key}`);
      }
    }
    expect(said).toEqual([]);
    // The test reads the setup's keys at all: each catalog has the done screen's note.
    for (const catalog of Object.values(CATALOGS)) expect(SETUP.test('done.pinNote') && typeof catalog['done.pinNote']).toBe('string');
  });

  it('names Settings and its Parental control row in the done note, and has no "Later" (U2)', () => {
    for (const [language, catalog] of Object.entries(CATALOGS)) {
      expect(messageArguments(parseMessage(catalog['done.pinNote'])).sort(), language).toEqual(['parental:argument', 'settings:argument']);
      expect(catalog['done.setPin'], language).not.toBe(catalog['parental.set']);
      expect(Object.keys(catalog), language).not.toContain('done.later');
    }
    expect(stripIsolates(appI18n('en-US').t('done.pinNote', { settings: EN['settings.title'], parental: EN['settings.parental'] }))).toBe('You can lock channels with a PIN in Settings \u203a Parental control.');
  });
});

describe('the French catalog (RELAY step 84c)', () => {
  const NBSP = String.fromCharCode(0x00a0);
  afterEach(() => {
    delete LOADED.fr;
  });

  it('has every key of the English, and carries the mark of a draft for its native reviewer (84h)', () => {
    expect(Object.keys(FR).sort()).toEqual([...KEYS].sort());
    // tools/build/src/catalog-gate.ts refuses a release while it is true.
    expect(CATALOG_DRAFT).toBe(true);
  });

  it.each(KEYS)('%s parses in French with the same arguments, each plural giving one, many and other', (key) => {
    const english = messageArguments(parseMessage(EN[key])).sort();
    expect(messageArguments(parseMessage(FR[key])).sort()).toEqual(english);
    const plurals = pluralBranches(parseMessage(FR[key]));
    expect(plurals.length).toBe(pluralBranches(parseMessage(EN[key])).length);
    for (const line of plurals) {
      const branches = (line.split(': ')[1] ?? '').split(' ');
      expect(PLURAL_CATEGORIES.fr.filter((c) => branches.indexOf(c) < 0), line).toEqual([]);
    }
  });

  it.each(KEYS)('%s fills every placeholder in fr-CA and has no Arabic letters', (key) => {
    LOADED.fr = FR;
    const text = appI18n('fr-CA').t(key, sampleArgs(key));
    expect(text, text).not.toMatch(/[{}#]/);
    expect(ARABIC_LETTER.test(text), text).toBe(false);
  });

  it('writes Quebec typography: \u00ab \u00bb with U+00A0 inside, U+00A0 before a colon and %, no space before ; ! ?, no ASCII quotes', () => {
    const wrong: string[] = [];
    for (const key of KEYS) {
      const text = FR[key];
      const opens = text.split('\u00ab').length - 1;
      if (opens !== text.split('\u00bb').length - 1) wrong.push(`${key}: \u00ab and \u00bb unpaired`);
      if (opens !== text.split(`\u00ab${NBSP}`).length - 1 || opens !== text.split(`${NBSP}\u00bb`).length - 1) wrong.push(`${key}: \u00ab \u00bb without U+00A0`);
      if (/ [:%]/.test(text)) wrong.push(`${key}: a plain space before : or %`);
      if (/\s[;!?]/.test(text)) wrong.push(`${key}: a space before ; ! or ?`);
      if (text.indexOf('"') !== -1) wrong.push(`${key}: an ASCII double quote`);
    }
    expect(wrong).toEqual([]);
  });

  it('says "vous" and Quebec\'s words: no "tu", no "e-mail", no "PIN"', () => {
    // Whole words only: "êtes" holds "tes" (a JS \b counts ê as a boundary).
    const word = /(^|[^\p{L}])(tu|toi|ton|ta|tes|e-?mail|PIN)(?![\p{L}])/iu;
    const wrong = KEYS.filter((key) => word.test(FR[key].replace(/\{[^{}]*\}/g, '')));
    expect(wrong.map((key) => `${key}: ${FR[key]}`)).toEqual([]);
  });

  it('counts in French: 0 and 1 singular, millions with "de", in fr-CA digits', () => {
    LOADED.fr = FR;
    const t = appI18n('fr-CA').t;
    const count = (n: number): string => stripIsolates(t('gallery.channelCount', { n }));
    expect(count(0)).toMatch(/^0 \S+$/);
    expect(count(1)).toBe(count(0).replace('0', '1'));
    expect(count(2)).not.toBe(count(1).replace('1', '2'));
    expect(count(1_000_000)).toBe(`1${NBSP}000${NBSP}000 de ${count(2).split(' ')[1]}`);
    expect(count(1_234)).toBe(`1${NBSP}234 ${count(2).split(' ')[1]}`);
  });
});

describe('the Spanish catalog (RELAY step 84d)', () => {
  afterEach(() => {
    delete LOADED.es;
  });

  it('has every key of the English, and carries the mark of a draft for its native reviewer (84h)', () => {
    expect(Object.keys(ES).sort()).toEqual([...KEYS].sort());
    // tools/build/src/catalog-gate.ts refuses a release while it is true.
    expect(ES_DRAFT).toBe(true);
  });

  it.each(KEYS)('%s parses in Spanish with the same arguments, each plural giving one, many and other', (key) => {
    const english = messageArguments(parseMessage(EN[key])).sort();
    expect(messageArguments(parseMessage(ES[key])).sort()).toEqual(english);
    const plurals = pluralBranches(parseMessage(ES[key]));
    expect(plurals.length).toBe(pluralBranches(parseMessage(EN[key])).length);
    for (const line of plurals) {
      const branches = (line.split(': ')[1] ?? '').split(' ');
      expect(PLURAL_CATEGORIES.es.filter((c) => branches.indexOf(c) < 0), line).toEqual([]);
    }
  });

  it.each(KEYS)('%s fills every placeholder in es-US and has no Arabic letters', (key) => {
    LOADED.es = ES;
    const text = appI18n('es-US').t(key, sampleArgs(key));
    expect(text, text).not.toMatch(/[{}#]/);
    expect(ARABIC_LETTER.test(text), text).toBe(false);
  });

  it('writes Spanish typography: ¿…? and ¡…! paired, no space before ? ! : ; or after ¿ ¡, “ ” for quotes, no U+00A0', () => {
    const nbsp = String.fromCharCode(0x00a0);
    const wrong: string[] = [];
    for (const key of KEYS) {
      const text = ES[key];
      const times = (mark: string): number => text.split(mark).length - 1;
      if (times('¿') !== times('?')) wrong.push(`${key}: ¿ and ? unpaired`);
      if (times('¡') !== times('!')) wrong.push(`${key}: ¡ and ! unpaired`);
      if (times('“') !== times('”')) wrong.push(`${key}: “ and ” unpaired`);
      if (/\s[?!:;]/.test(text)) wrong.push(`${key}: a space before ? ! : or ;`);
      if (/[¿¡]\s/.test(text)) wrong.push(`${key}: a space after ¿ or ¡`);
      if (text.indexOf('"') !== -1) wrong.push(`${key}: an ASCII double quote`);
      if (text.indexOf(nbsp) !== -1 || /[«»]/.test(text)) wrong.push(`${key}: U+00A0 or « »`);
    }
    expect(wrong).toEqual([]);
  });

  it('says "usted" and US Spanish\'s words: no tú forms, no "email" or "pulse", and the TV is "televisor"', () => {
    // Whole words only (a JS \b counts á as a boundary); the arguments' names are left out.
    const whole = (words: string) => new RegExp(`(^|[^\\p{L}])(${words})(?![\\p{L}])`, 'iu');
    const informal = whole('tú|tu|tus|te|ti|contigo|presiona|pulsa|elige|escribe|ingresa|agrega|vuelve|intenta|selecciona');
    const word = whole('e-?mail|pulse|pulsar|tele|televisión|la TV|el TV|esta TV|este TV|su TV');
    const wrong = KEYS.filter((key) => {
      const text = ES[key].replace(/\{[^{}]*\}/g, '');
      return informal.test(text) || word.test(text);
    });
    expect(wrong.map((key) => `${key}: ${ES[key]}`)).toEqual([]);
    expect(KEYS.filter((key) => /televisor/.test(ES[key])).length).toBeGreaterThan(90);
  });

  it('counts in Spanish: 0 plural, 1 singular, exact millions with "de", in es-US digits (comma groups)', () => {
    LOADED.es = ES;
    const t = appI18n('es-US').t;
    const count = (n: number): string => stripIsolates(t('gallery.channelCount', { n }));
    const many = count(2).split(' ')[1];
    expect(count(0)).toBe(`0 ${many}`);
    expect(count(1)).toMatch(/^1 \S+$/);
    expect(count(1)).not.toBe(`1 ${many}`);
    expect(count(1_234)).toBe(`1,234 ${many}`);
    expect(count(1_000_000)).toBe(`1,000,000 de ${many}`);
    expect(count(1_500_000)).toBe(`1,500,000 ${many}`);
  });
});

describe('the language switch', () => {
  it('names each language in its own script', () => {
    expect(LANGUAGE_NAMES.en).toBe('English');
    expect(LANGUAGE_NAMES.fr).toBe('Français');
    expect(LANGUAGE_NAMES.es).toBe('Español');
    expect(ARABIC_LETTER.test(LANGUAGE_NAMES.ar) && !LATIN_LETTER.test(LANGUAGE_NAMES.ar)).toBe(true);
  });

  it('says "Choose your language" in each language, out of the catalogs (RELAY step 84a2)', () => {
    expect(CHOOSE_LANGUAGE.en).toBe('Choose your language');
    expect(CHOOSE_LANGUAGE.fr).toBe('Choisissez votre langue');
    expect(CHOOSE_LANGUAGE.es).toBe('Elija su idioma');
    expect(ARABIC_LETTER.test(CHOOSE_LANGUAGE.ar) && !LATIN_LETTER.test(CHOOSE_LANGUAGE.ar)).toBe(true);
    // No catalog has the words: the first screen loads no language's file for them.
    expect(Object.keys(EN).filter((key) => key.indexOf('chooseLanguage') !== -1)).toEqual([]);
    expect(Object.keys(AR).filter((key) => key.indexOf('chooseLanguage') !== -1)).toEqual([]);
  });

  it.each([
    ['ar-SA', null, 'fr-SA'],
    ['en-SA', null, 'ar-SA'],
    ['en-US', null, 'ar-US'],
    ['ar', 'AE', 'fr-AE'],
    ['ar', null, 'fr'],
    ['en-XA', 'SA', 'ar'],
  ])("steps the gallery's %s (TV country %s) to %s, keeping the region (en, ar, fr, es since step 84d)", (tag, country, expected) => {
    const locale = appI18n(resolveLocale(tag, { country })).locale;
    expect(languageTag(stepLanguage(locale.language, 1, LANGUAGES), locale)).toBe(expected);
  });

  it("steps the gallery's French to Spanish and Spanish back to English (RELAY step 84d)", () => {
    expect(LANGUAGES).toEqual(['en', 'ar', 'fr', 'es']);
    expect(stepLanguage('fr', 1, LANGUAGES)).toBe('es');
    expect(stepLanguage('es', 1, LANGUAGES)).toBe('en');
  });

  it('steps round a list of any length, a language not in it counting as the first (RELAY step 84a2)', () => {
    const three = ['en', 'ar', 'fr'] as const;
    expect([0, 1, 2, 3, 4].map((steps) => stepLanguage('en', steps, three))).toEqual(['en', 'ar', 'fr', 'en', 'ar']);
    expect(stepLanguage('ar', 1, three)).toBe('fr');
    expect(stepLanguage('fr', 1, three)).toBe('en');
    expect(stepLanguage('fr', 2, three)).toBe('ar');
    expect(stepLanguage('es', 0, three)).toBe('en');
    expect(stepLanguage('es', 1, three)).toBe('ar');
    expect(stepLanguage('es', 1, ['es'])).toBe('es');
  });
});
