import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DiagLocale, DiagReport } from '@lablo/protocol';
import { DIAG_LOCALES, diagReportSchema } from '@lablo/protocol';
import { describe, expect, it } from 'vitest';
import { CLOCK_OFF_MIN, REPLY_DIRECTION, replyFacts, replyLanguages, replyText } from '../src/ui/reply-templates';

/**
 * The support report's reply templates (RELAY step 94b3; src/ui/reply-templates.ts) in all four
 * languages: each says what the report shows and nothing it doesn't, names the TV's screens in the
 * TV's own words (read from apps/tv's catalogs), and the Arabic one holds no English.
 */

const RECEIVED = new Date(Date.UTC(2026, 11, 12, 12));
const MIN = 60_000;
const ROW = { code: 'R3PT7K', platform: 'webos', appVersion: '1.1.0', createdAt: RECEIVED };

/** A valid report (read by the schema the server reads with) that shows nothing wrong, with `changes` on top. */
function report(changes: Partial<DiagReport> = {}): DiagReport {
  return diagReportSchema.parse({
    v: 1,
    at: RECEIVED.getTime() + 30_000,
    zoneMin: 180,
    locale: 'ar',
    tier: 'full',
    model: 'OLED55A1PVA',
    firmware: '03.33.85',
    chromium: 79,
    probes: { hevc: true },
    telemetry: true,
    config: 'fresh',
    sources: [{ type: 'xtream', items: '10k+', checked: '<1h', needs: null }],
    guides: [{ programmes: '10k+', matched: '75-99', checked: '1h+', failure: null }],
    events: [
      { kind: 'app_start', at: RECEIVED.getTime() - 5 * MIN, tier: 'full', coldStartMs: 2400, catalog: '10k+' },
      { kind: 'play_result', at: RECEIVED.getTime() - 4 * MIN, engine: 'html5', container: 'hls', mode: 'live', ttffMs: 900, error: null },
      { kind: 'stall', at: RECEIVED.getTime() - 3 * MIN, recovered: true, attempts: 1 },
    ],
    ...changes,
  });
}

const play = (failed: boolean) => ({
  kind: 'play_result' as const,
  at: RECEIVED.getTime(),
  engine: 'avplay' as const,
  container: 'ts' as const,
  mode: 'live' as const,
  ttffMs: failed ? null : 700,
  error: failed ? { kind: 'http' as const, code: 'http', status: 404 } : null,
});

/** Everything wrong at once, each count its own number: 6 sources need a login, 4 of 5 plays failed, 2 streams lost, 3 crashes, the clock 17 min off. */
const WRONG = report({
  at: RECEIVED.getTime() + 17 * MIN,
  sources: [...Array.from({ length: 6 }, () => ({ type: 'xtream' as const, items: '1k+' as const, checked: null, needs: 'login' as const })), { type: 'm3u', items: '100+', checked: '7d+', needs: null }],
  guides: [
    { programmes: '0', matched: '0', checked: '1d+', failure: { code: 'http', status: 404 } },
    { programmes: '0', matched: '0', checked: '1d+', failure: { code: 'http', status: 404 } },
    { programmes: '0', matched: '0', checked: null, failure: { code: 'timeout', status: null } },
  ],
  events: [
    play(true),
    play(true),
    play(false),
    play(true),
    play(true),
    { kind: 'stall', at: RECEIVED.getTime(), recovered: false, attempts: 3 },
    { kind: 'stall', at: RECEIVED.getTime(), recovered: false, attempts: 3 },
    { kind: 'crash', at: RECEIVED.getTime(), where: 'main', stack: 'TypeError: a is undefined' },
    { kind: 'crash', at: RECEIVED.getTime(), where: 'worker', stack: 'RangeError' },
    { kind: 'crash', at: RECEIVED.getTime(), where: 'main', stack: 'Error' },
  ],
});

const paragraphs = (lang: DiagLocale, from: DiagReport) => replyText(lang, replyFacts(ROW, from)).split('\n\n');

const I18N = join(import.meta.dirname, '..', '..', 'tv', 'src', 'i18n');

/** A TV catalog's text for `key` in `lang` (English keeps its settings words in en-settings.ts). */
function tvWord(lang: DiagLocale, key: string): string {
  const files = lang === 'en' ? ['en.ts', 'en-settings.ts'] : [`${lang}.ts`];
  for (const file of files) {
    const line = readFileSync(join(I18N, file), 'utf8')
      .split('\n')
      .find((text) => text.trimStart().startsWith(`'${key}': `));
    const value = line === undefined ? undefined : /: (['"])(.*)\1,\s*$/.exec(line)?.[2];
    if (value !== undefined) return value.replace(/\\'/g, "'");
  }
  throw new Error(`${key} is in no ${lang} catalog`);
}

describe('the reply templates in each language (step 94b3)', () => {
  it.each(DIAG_LOCALES)('%s: a report with nothing wrong gets the greeting, its line, "nothing wrong", how to send another, the signature', (lang) => {
    const text = paragraphs(lang, report());
    expect(text).toHaveLength(5);
    expect(text[1]).toContain('R3PT7K');
    expect(text[1]).toContain('1.1.0');
    expect(text[1]).toContain('LG OLED55A1PVA');
    // How to send another names the TV's own Settings › Send a report row.
    expect(text[3]).toContain(`${tvWord(lang, 'settings.title')} › ${tvWord(lang, 'settings.report')}`);
    expect(text[4]).toContain('Lablo');
    // The "nothing wrong" paragraph is the one that differs from a report with findings.
    expect(paragraphs(lang, WRONG)).not.toContain(text[2]);
  });

  it.each(DIAG_LOCALES)('%s: each finding is its own paragraph, in order, with its own count', (lang) => {
    const text = paragraphs(lang, WRONG);
    const sources = `${tvWord(lang, 'settings.title')} › ${tvWord(lang, 'settings.sources')}`;
    expect(text).toHaveLength(10);
    const [needLogin, guide, plays, stalls, crashes, clock] = text.slice(2, 8);
    expect(needLogin).toContain('6');
    expect(needLogin).toContain(sources);
    // Each guide failure once, with its status.
    expect(guide?.split('http 404')).toHaveLength(2);
    expect(guide).toContain('timeout');
    expect(guide).not.toContain('null');
    expect(plays).toMatch(/\b4\b.*\b5\b/);
    expect(stalls).toMatch(/\b2\b/);
    expect(crashes).toMatch(/\b3\b/);
    expect(clock).toMatch(/\b17\b/);
    // Never the crash's stack in a reply.
    expect(text.join(' ')).not.toContain('TypeError');
  });

  it.each(DIAG_LOCALES)('%s: no source at all asks for one under the TV’s Settings › Sources, and says nothing of logins', (lang) => {
    const none = paragraphs(lang, report({ sources: [] }));
    const one = paragraphs(lang, report());
    expect(none).toHaveLength(5);
    expect(none[2]).toContain(`${tvWord(lang, 'settings.title')} › ${tvWord(lang, 'settings.sources')}`);
    expect(none[2]).not.toBe(one[2]);
    expect(none[2]).not.toBe(paragraphs(lang, WRONG)[2]);
  });

  it('the TV’s clock counts past 5 minutes either way', () => {
    // The clock's paragraph takes the place of "nothing wrong".
    const nothing = paragraphs('en', report())[2];
    const off = (ms: number) => paragraphs('en', report({ at: RECEIVED.getTime() + ms }))[2] !== nothing;
    expect(off(CLOCK_OFF_MIN * MIN)).toBe(false);
    expect(off(-CLOCK_OFF_MIN * MIN)).toBe(false);
    expect(off(CLOCK_OFF_MIN * MIN + 31_000)).toBe(true);
    expect(off(-(CLOCK_OFF_MIN + 1) * MIN)).toBe(true);
    expect(paragraphs('en', report({ at: RECEIVED.getTime() - 6 * MIN }))[2]).toMatch(/\b6 min\b/);
    expect(replyFacts(ROW, report({ at: RECEIVED.getTime() - 9 * MIN })).clockOffMin).toBe(9);
  });

  it('only failed plays, lost stalls and crashes count; a recovered stall and a played stream don’t', () => {
    const facts = replyFacts(ROW, WRONG);
    expect(facts).toMatchObject({ sources: 7, needLogin: 6, guideFailures: ['http 404', 'timeout'], plays: 5, failedPlays: 4, lostStalls: 2, crashes: 3, clockOffMin: 17 });
    expect(replyFacts(ROW, report())).toMatchObject({ needLogin: 0, guideFailures: [], plays: 1, failedPlays: 0, lostStalls: 0, crashes: 0, clockOffMin: 1 });
  });

  it('names the maker by the platform: Samsung for tizen, LG for webos, else the platform as sent', () => {
    expect(replyFacts({ ...ROW, platform: 'tizen' }, report()).tv).toBe('Samsung OLED55A1PVA');
    expect(replyFacts(ROW, report()).tv).toBe('LG OLED55A1PVA');
    expect(replyFacts({ ...ROW, platform: 'other' }, report()).tv).toBe('other OLED55A1PVA');
  });

  it('the Arabic reply holds no English: only the code, the version, the TV’s name and Lablo/Xtream are Latin', () => {
    for (const from of [report(), report({ sources: [] }), WRONG]) {
      const text = replyText('ar', replyFacts(ROW, from));
      const rest = text.replace(/R3PT7K|LG OLED55A1PVA|Lablo|Xtream|http 404|timeout/g, '');
      expect(rest).not.toMatch(/[A-Za-z]/);
      expect(rest).toMatch(/\p{Script=Arabic}/u);
    }
  });

  it('lists the TV’s language first, then the rest in the TV’s order; Arabic alone is right to left', () => {
    expect(replyLanguages('fr')).toStrictEqual(['fr', 'en', 'ar', 'es']);
    expect(replyLanguages('en')).toStrictEqual(['en', 'ar', 'fr', 'es']);
    expect(replyLanguages('ar')).toStrictEqual(['ar', 'en', 'fr', 'es']);
    expect(REPLY_DIRECTION).toStrictEqual({ en: 'ltr', ar: 'rtl', fr: 'ltr', es: 'ltr' });
  });
});
