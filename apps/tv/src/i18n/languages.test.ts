import type { Catalog } from '@lablo/ui';
import { resolveLocale } from '@lablo/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { LOAD_LIMIT_MS } from '../lazy/lazy-file';
import { AR, arabicHelp, arabicLegal } from './ar';
import type { MessageKey } from './en';
import { ENGLISH } from './english';
import { ES, spanishHelp, spanishLegal } from './es';
import { FR, frenchHelp, frenchLegal } from './fr';
import { appI18n, createLanguages, englishTag, hasLanguage, languageTag, loadLanguage, pickedLocale } from './index';
import { LANGUAGE_FILES as LAB_FILES } from './language-files.lab';
import { HELP, LEGAL, LOADED } from './loaded';

/** A file the test answers by hand, and how often it was asked for. */
function fakeFile() {
  const asked: Array<{ resolve(catalog: Catalog<MessageKey>): void; reject(error: Error): void }> = [];
  const file = () =>
    new Promise<Catalog<MessageKey>>((resolve, reject) => {
      asked.push({ resolve, reject });
    });
  return { file, asked };
}

/** Timers run by hand. */
function fakeTimers() {
  let now = 0;
  const pending = new Map<number, { at: number; run: () => void }>();
  let next = 0;
  return {
    set(run: () => void, ms: number): unknown {
      next += 1;
      pending.set(next, { at: now + ms, run });
      return next;
    },
    clear(handle: unknown): void {
      pending.delete(handle as number);
    },
    advance(ms: number): void {
      now += ms;
      for (const [id, timer] of [...pending]) {
        if (timer.at <= now) {
          pending.delete(id);
          timer.run();
        }
      }
    },
    count: () => pending.size,
  };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('languages loaded on demand (RELAY step 61d)', () => {
  it('has English at once, with no file, and Arabic once its file is in', async () => {
    const { file, asked } = fakeFile();
    const loaded: { en: Catalog<MessageKey>; ar?: Catalog<MessageKey> } = { en: ENGLISH };
    const languages = createLanguages({ ar: file }, loaded, fakeTimers());
    expect(languages.has('en')).toBe(true);
    await expect(languages.load('en')).resolves.toBe('en');
    expect(asked).toHaveLength(0);
    expect(languages.has('ar')).toBe(false);
    const answer = languages.load('ar');
    expect(asked).toHaveLength(1);
    asked[0]!.resolve(AR);
    await expect(answer).resolves.toBe('ar');
    expect(languages.has('ar')).toBe(true);
    expect(loaded.ar).toBe(AR);
    // In now: no second file.
    await expect(languages.load('ar')).resolves.toBe('ar');
    expect(asked).toHaveLength(1);
  });

  it('asks for a file once while it loads: every caller waits for the same one', async () => {
    const { file, asked } = fakeFile();
    const timers = fakeTimers();
    const languages = createLanguages({ ar: file }, { en: ENGLISH }, timers);
    const first = languages.load('ar');
    const second = languages.load('ar');
    expect(asked).toHaveLength(1);
    asked[0]!.resolve(AR);
    await expect(Promise.all([first, second])).resolves.toEqual(['ar', 'ar']);
    // The time limit went with the load.
    expect(timers.count()).toBe(0);
  });

  it('answers English when the file fails, and asks for it again the next time', async () => {
    const { file, asked } = fakeFile();
    const languages = createLanguages({ ar: file }, { en: ENGLISH }, fakeTimers());
    const failed = languages.load('ar');
    asked[0]!.reject(new Error('ar.js did not load'));
    await expect(failed).resolves.toBe('en');
    expect(languages.has('ar')).toBe(false);
    const again = languages.load('ar');
    expect(asked).toHaveLength(2);
    asked[1]!.resolve(AR);
    await expect(again).resolves.toBe('ar');
    expect(languages.has('ar')).toBe(true);
  });

  it('answers English when asking for the file throws', async () => {
    const languages = createLanguages(
      {
        ar: () => {
          throw new Error('no import()');
        },
      },
      { en: ENGLISH },
      fakeTimers(),
    );
    await expect(languages.load('ar')).resolves.toBe('en');
    expect(languages.has('ar')).toBe(false);
  });

  it("answers English once the file has taken the lazy files' limit, and keeps a file that comes later", async () => {
    const { file, asked } = fakeFile();
    const timers = fakeTimers();
    const languages = createLanguages({ ar: file }, { en: ENGLISH }, timers);
    let shown: string | null = null;
    void languages.load('ar').then((language) => {
      shown = language;
    });
    timers.advance(LOAD_LIMIT_MS - 1);
    await settle();
    expect(shown).toBeNull();
    timers.advance(1);
    await settle();
    expect(shown).toBe('en');
    expect(languages.has('ar')).toBe(false);
    // The file comes after all: it is kept for the next screen, with no second request.
    asked[0]!.resolve(AR);
    await settle();
    expect(languages.has('ar')).toBe(true);
    await expect(languages.load('ar')).resolves.toBe('ar');
    expect(asked).toHaveLength(1);
  });

  it('ignores a late answer from a load past its limit: the next load, on its way, still counts', async () => {
    const { file, asked } = fakeFile();
    const timers = fakeTimers();
    const languages = createLanguages({ ar: file }, { en: ENGLISH }, timers);
    const first = languages.load('ar');
    timers.advance(LOAD_LIMIT_MS);
    await expect(first).resolves.toBe('en');
    // Asked again: a second file on its way. The first one fails late; a third caller still waits for the second.
    const second = languages.load('ar');
    expect(asked).toHaveLength(2);
    asked[0]!.reject(new Error('late'));
    await settle();
    const third = languages.load('ar');
    expect(asked).toHaveLength(2);
    asked[1]!.resolve(AR);
    await expect(Promise.all([second, third])).resolves.toEqual(['ar', 'ar']);
  });

  it("answers English at once for a language with no file, asking for nothing (the lab's, with Arabic alone)", async () => {
    const { file, asked } = fakeFile();
    const timers = fakeTimers();
    const languages = createLanguages({ ar: file }, { en: ENGLISH }, timers);
    await expect(languages.load('fr')).resolves.toBe('en');
    await expect(languages.load('es')).resolves.toBe('en');
    expect(asked).toHaveLength(0);
    expect(timers.count()).toBe(0);
    expect(languages.has('fr')).toBe(false);
  });

  it('loads any language that has a file, each from its own', async () => {
    const ar = fakeFile();
    const fr = fakeFile();
    const loaded: { en: Catalog<MessageKey>; fr?: Catalog<MessageKey> } = { en: ENGLISH };
    const languages = createLanguages({ ar: ar.file, fr: fr.file }, loaded, fakeTimers());
    const answer = languages.load('fr');
    expect(fr.asked).toHaveLength(1);
    expect(ar.asked).toHaveLength(0);
    const french = { ...ENGLISH, 'exit.stay': 'Rester' };
    fr.asked[0]!.resolve(french);
    await expect(answer).resolves.toBe('fr');
    expect(loaded.fr).toBe(french);
    expect(languages.has('fr')).toBe(true);
    expect(languages.has('ar')).toBe(false);
  });

  it('puts a language in the locale’s region', () => {
    expect(languageTag('fr', resolveLocale('ar-SA'))).toBe('fr-SA');
    expect(languageTag('es', resolveLocale('en', { country: 'us' }))).toBe('es-US');
    expect(languageTag('ar', resolveLocale('en-XA'))).toBe('ar');
  });

  it('shows a picked language in the TV’s region, and the TV’s own locale when it is the TV’s language', () => {
    const frenchTv = resolveLocale('fr-CA');
    expect(pickedLocale(frenchTv, null, null)).toBe(frenchTv);
    // A French TV whose viewer picked English shows English, never the other of two languages.
    expect(pickedLocale(frenchTv, 'en', null)).toMatchObject({ tag: 'en-CA', language: 'en', region: 'CA' });
    expect(pickedLocale(frenchTv, 'ar', null)).toMatchObject({ tag: 'ar-CA', language: 'ar', dir: 'rtl' });
    const arabicTv = resolveLocale('ar-SA');
    expect(pickedLocale(arabicTv, 'ar', null)).toBe(arabicTv);
    expect(pickedLocale(arabicTv, 'es', null)).toMatchObject({ tag: 'es-SA', language: 'es', region: 'SA' });
    expect(pickedLocale(resolveLocale('en-US'), 'ar', null)).toMatchObject({ tag: 'ar-US', language: 'ar' });
    expect(pickedLocale(resolveLocale('ar', { country: 'AE' }), 'en', 'AE')).toMatchObject({ tag: 'en-AE', region: 'AE' });
    // The pseudo-locale has no region of its own: the picked language takes the TV's country.
    expect(pickedLocale(resolveLocale('en-XA', { country: 'SA' }), 'ar', 'SA')).toMatchObject({ tag: 'ar', region: 'SA', pseudo: false });
  });

  it("names English in the locale's region", () => {
    expect(englishTag(resolveLocale('ar-SA'))).toBe('en-SA');
    expect(englishTag(resolveLocale('ar', { country: 'ae' }))).toBe('en-AE');
    expect(englishTag(resolveLocale('ar'))).toBe('en');
  });
});

describe("the app's catalogs (RELAY step 61d)", () => {
  const kept = LOADED.ar;
  const keptHelp = HELP.ar;
  const keptLegal = LEGAL.ar;
  afterEach(() => {
    LOADED.ar = kept;
    delete LOADED.fr;
    delete LOADED.es;
    HELP.ar = keptHelp;
    delete HELP.fr;
    delete HELP.es;
    LEGAL.ar = keptLegal;
    delete LEGAL.fr;
    delete LEGAL.es;
  });

  it('never paints a language whose catalog is not in: English in the same region instead', () => {
    delete LOADED.ar;
    expect(hasLanguage('ar')).toBe(false);
    expect(hasLanguage('en')).toBe(true);
    for (const i18n of [appI18n('ar-SA'), appI18n(resolveLocale('ar-SA')), appI18n('ar', { country: 'SA' })]) {
      expect(i18n.locale).toMatchObject({ tag: 'en-SA', language: 'en', region: 'SA', dir: 'ltr' });
      expect(i18n.t('exit.stay')).toBe(ENGLISH['exit.stay']);
    }
    // English and en-XA never wait for a file.
    expect(appI18n('en-US').locale.tag).toBe('en-US');
    expect(appI18n('en-XA').locale.pseudo).toBe(true);
  });

  it('paints a French TV in English in its region until fr.js is in, then in French', () => {
    expect(appI18n('fr-CA').locale).toMatchObject({ tag: 'en-CA', language: 'en', region: 'CA' });
    LOADED.fr = { ...ENGLISH, 'exit.stay': 'Rester' };
    const i18n = appI18n('fr-CA');
    expect(i18n.locale).toMatchObject({ tag: 'fr-CA', language: 'fr', dir: 'ltr', hourCycle: 'h23' });
    expect(i18n.t('exit.stay')).toBe('Rester');
  });

  it("loads the app's own French file (fr.ts, the build's fr.js, step 84c)", async () => {
    expect(hasLanguage('fr')).toBe(false);
    expect(HELP.fr).toBeUndefined();
    expect(LEGAL.fr).toBeUndefined();
    await expect(loadLanguage('fr')).resolves.toBe('fr');
    expect(LOADED.fr).toBe(FR);
    // Its Settings › "Help" comes with it (step 84e1), and its terms and privacy policy (step 84e3).
    expect(HELP.fr).toBe(frenchHelp);
    expect(LEGAL.fr).toBe(frenchLegal);
    expect(appI18n('fr-CA').t('exit.stay')).toBe(FR['exit.stay']);
    expect(FR['exit.stay']).not.toBe(ENGLISH['exit.stay']);
  });

  it("loads the app's own Spanish file (es.ts, the build's es.js, step 84d)", async () => {
    expect(hasLanguage('es')).toBe(false);
    expect(appI18n('es-US').locale).toMatchObject({ tag: 'en-US', language: 'en', region: 'US' });
    expect(HELP.es).toBeUndefined();
    expect(LEGAL.es).toBeUndefined();
    await expect(loadLanguage('es')).resolves.toBe('es');
    expect(LOADED.es).toBe(ES);
    expect(HELP.es).toBe(spanishHelp);
    expect(LEGAL.es).toBe(spanishLegal);
    const i18n = appI18n('es-US');
    expect(i18n.locale).toMatchObject({ tag: 'es-US', language: 'es', dir: 'ltr' });
    expect(i18n.t('exit.stay')).toBe(ES['exit.stay']);
    expect(ES['exit.stay']).not.toBe(ENGLISH['exit.stay']);
  });

  it('paints Arabic once its catalog is in', () => {
    LOADED.ar = AR;
    expect(hasLanguage('ar')).toBe(true);
    const i18n = appI18n('ar-SA');
    expect(i18n.locale).toMatchObject({ tag: 'ar-SA', language: 'ar', dir: 'rtl' });
    expect(i18n.t('exit.stay')).toBe(AR['exit.stay']);
  });

  it("loads the app's own Arabic file (ar.ts, the build's ar.js)", async () => {
    delete LOADED.ar;
    delete HELP.ar;
    delete LEGAL.ar;
    await expect(loadLanguage('ar')).resolves.toBe('ar');
    expect(LOADED.ar).toBe(AR);
    expect(HELP.ar).toBe(arabicHelp);
    // And its terms and privacy policy (step 84e1).
    expect(LEGAL.ar).toBe(arabicLegal);
    await expect(loadLanguage('en')).resolves.toBe('en');
  });

  it("gives Lablo Lab Arabic's catalog alone: the lab has no Settings, so no help and no legal text (./language-files.lab.ts, step 84e1)", async () => {
    expect(Object.keys(LAB_FILES)).toEqual(['ar']);
    delete HELP.ar;
    delete LEGAL.ar;
    await expect(LAB_FILES.ar!()).resolves.toBe(AR);
    expect(HELP.ar).toBeUndefined();
    expect(LEGAL.ar).toBeUndefined();
  });
});
