import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A licence is never said to last "for ever" or to have "no end date" (legal Task 10): it works for
 * as long as we offer Lablo for the TV, and the texts say so. This scans every text a buyer reads,
 * in the four languages: the TV's catalogs and help, the website's catalogs and the words its
 * server writes (the sale, the code mail), the legal texts, and the store's own copy.
 */

const ROOT = path.resolve(import.meta.dirname, '..');

/** Each language's ways of saying it (a code span, such as a test account named `forever`, is no text). */
const REFUSED: readonly (readonly [string, RegExp])[] = [
  ['en', /\bfor ever\b|\bforever\b(?!`)|\bfor good\b|\bno end date\b|\bhas an end date\b|\bnever ends\b/i],
  ['fr', /pour toujours|à jamais|pas de date de fin|a de date de fin|sans fin\b|ne prend jamais fin/i],
  ['es', /para siempre|fecha de vencimiento|fecha de fin\b(?! si)|ninguna tiene fecha|nunca termina|nunca vence/i],
  ['ar', /الأبد|الابد|لا تاريخ لانتها|بلا تاريخ انتهاء|لا ينتهي أبدًا/],
];

/** The folders whose every text file is read, and single files elsewhere. */
const FOLDERS = ['apps/tv/src/i18n', 'apps/web/src/phone', 'docs/store'];
const FILES = ['apps/web/src/server/sale.ts', 'apps/web/src/server/buyer-mail.ts'];

function scanned(): string[] {
  const out: string[] = [];
  for (const folder of FOLDERS) {
    for (const name of readdirSync(path.join(ROOT, folder))) {
      if (/\.(ts|tsx|md)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(folder + '/' + name);
    }
  }
  for (const name of readdirSync(path.join(ROOT, 'packages/protocol/src'))) {
    if (/^legal-.*\.ts$/.test(name) && !name.endsWith('.test.ts')) out.push('packages/protocol/src/' + name);
  }
  return [...out, ...FILES].sort();
}

describe('no "for ever" and no "no end date" (legal Task 10)', () => {
  it('reads the texts it means to: the four languages’ catalogs and help, the website’s, the legal texts, the store’s copy', () => {
    const files = scanned();
    for (const expected of ['apps/tv/src/i18n/en-licence.ts', 'apps/tv/src/i18n/ar.ts', 'apps/tv/src/i18n/help-fr.ts', 'apps/tv/src/i18n/es.ts', 'apps/web/src/phone/catalog.ts', 'apps/web/src/phone/catalog-es.ts', 'packages/protocol/src/legal-ar.ts', 'docs/store/beta.md', 'apps/web/src/server/sale.ts']) {
      expect(files, expected).toContain(expected);
    }
    expect(files.filter((f) => f.endsWith('.test.ts'))).toEqual([]);
  });

  it('finds each language’s ways of saying it', () => {
    const said: readonly (readonly [string, string])[] = [
      ['en', 'Yours for ever.'],
      ['en', 'It covers this TV and has no end date.'],
      ['en', 'You keep Lablo for good.'],
      ['fr', "Elle n'a pas de date de fin."],
      ['fr', 'À vous pour toujours.'],
      ['es', 'No tiene fecha de vencimiento.'],
      ['es', 'Suya para siempre.'],
      ['ar', 'يبقى لابلو لك إلى الأبد.'],
      ['ar', 'يغطي هذا التلفاز، ولا تاريخ لانتهائه.'],
    ];
    for (const [lang, text] of said) expect(REFUSED.some(([, refused]) => refused.test(text)), `${lang}: ${text}`).toBe(true);
    // What the texts say instead, and a code span, pass.
    for (const text of ['It covers this TV, for as long as we offer Lablo for it.', 'a test account (`forever`-style)', 'su fecha de fin si la tiene']) {
      expect(REFUSED.some(([, refused]) => refused.test(text)), text).toBe(false);
    }
  });

  it('holds in every text a buyer reads', () => {
    const found: string[] = [];
    for (const file of scanned()) {
      const lines = readFileSync(path.join(ROOT, file), 'utf8').split('\n');
      lines.forEach((line, i) => {
        // (A code comment is no text a buyer reads.)
        if (/^\s*(\/\/|\/?\*)/.test(line)) return;
        for (const [lang, refused] of REFUSED) if (refused.test(line)) found.push(`${file}:${i + 1} (${lang}): ${line.trim().slice(0, 120)}`);
      });
    }
    expect(found).toEqual([]);
  });
});
