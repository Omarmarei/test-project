import type { Catalog } from '@lablo/ui';
import { resolveLocale } from '@lablo/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { LOAD_LIMIT_MS } from '../lazy/lazy-file';
import { AR } from './ar';
import type { MessageKey } from './en';
import { ENGLISH } from './english';
import { appI18n, createLanguages, englishTag, hasLanguage, loadLanguage } from './index';
import { LOADED } from './loaded';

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

  it("names English in the locale's region", () => {
    expect(englishTag(resolveLocale('ar-SA'))).toBe('en-SA');
    expect(englishTag(resolveLocale('ar', { country: 'ae' }))).toBe('en-AE');
    expect(englishTag(resolveLocale('ar'))).toBe('en');
  });
});

describe("the app's catalogs (RELAY step 61d)", () => {
  const kept = LOADED.ar;
  afterEach(() => {
    LOADED.ar = kept;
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

  it('paints Arabic once its catalog is in', () => {
    LOADED.ar = AR;
    expect(hasLanguage('ar')).toBe(true);
    const i18n = appI18n('ar-SA');
    expect(i18n.locale).toMatchObject({ tag: 'ar-SA', language: 'ar', dir: 'rtl' });
    expect(i18n.t('exit.stay')).toBe(AR['exit.stay']);
  });

  it("loads the app's own Arabic file (ar.ts, the build's ar.js)", async () => {
    delete LOADED.ar;
    await expect(loadLanguage('ar')).resolves.toBe('ar');
    expect(LOADED.ar).toBe(AR);
    await expect(loadLanguage('en')).resolves.toBe('en');
  });
});
