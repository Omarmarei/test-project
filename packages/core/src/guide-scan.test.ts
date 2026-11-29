import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { EpgBucket, EpgProgramme } from './epg-guide';
import { buildEpgBucket, epgDay } from './epg-guide';
import type { GuideMatch } from './guide-scan';
import { GUIDE_SCAN_MAX, guideScanTerms, scanGuide } from './guide-scan';
import { normalizeName } from './normalize';
import { searchTerms } from './search';

/**
 * The guide scan (RELAY step 68c): titles matched by every word of each text, in one pass over a
 * guide's buckets, bounded per text. Fixture oracles first, then fast-check against a plain
 * matcher that keeps everything and sorts once.
 */

/** 2026-11-29 00:00 UTC, in epoch minutes. */
const T0 = Date.UTC(2026, 10, 29) / 60_000;

const prog = (start: number, title: string, length = 30): EpgProgramme => ({ start, end: start + length, title, sub: 'a sub with news', desc: 'news in the description', category: 'news', episode: '', flags: 0 });

/** One channel-day of `titles`, 30 minutes each from `start`. */
function bucket(channel: string, start: number, titles: string[]): EpgBucket {
  return buildEpgBucket(
    channel,
    epgDay(start),
    titles.map((t, i) => prog(start + i * 30, t)),
  );
}

function run(buckets: readonly EpgBucket[], texts: readonly string[], options: { from?: number; max?: number } = {}) {
  const visit = scanGuide(
    texts.map((t) => guideScanTerms(t)),
    options,
  );
  for (const b of buckets) visit.bucket(b);
  return visit.end();
}

/** `channel start-T0 title`, for short expectations. */
const shown = (matches: readonly GuideMatch[]): string[] => matches.map((m) => `${m.channel} ${m.start - T0}..${m.end - T0} ${m.title}`);

describe('guideScanTerms', () => {
  it('splits the normalized text as the search splits a query: distinct words, the longest first', () => {
    expect(guideScanTerms('  Evening NEWS  news, ')).toEqual(['evening', 'news']);
    expect(guideScanTerms('نشرة الأخبار')).toEqual(['الاخبار', 'نشره']);
    expect(guideScanTerms('Évening')).toEqual(['evening']);
    expect(guideScanTerms('')).toEqual([]);
    expect(guideScanTerms(' , - ')).toEqual([]);
  });
});

describe('scanGuide', () => {
  const GUIDE = [
    bucket('b.tv', T0 + 60, ['Evening News', 'Cartoons', 'NEWS at Ten']),
    bucket('a.tv', T0 + 60, ['World News Tonight', 'Évening Newsroom']),
    bucket('a.tv', T0 + 1440, ['نشرة الأخبار', 'أخبار المساء', 'Film']),
    bucket('c.tv', T0, ['Cartoon Hour']),
  ];

  it('finds every title holding all the words of each text, sorted by start then channel, in guide time', () => {
    const [news, evening, arabic, none] = run(GUIDE, ['news', 'NEWS evening', 'اخبار', 'zzz']);
    // Both channels' 01:00 programme: a.tv before b.tv.
    expect(shown(news!.matches)).toEqual(['a.tv 60..90 World News Tonight', 'b.tv 60..90 Evening News', 'a.tv 90..120 Évening Newsroom', 'b.tv 120..150 NEWS at Ten']);
    expect(news!.capped).toBe(false);
    // Every word, any order, accents folded.
    expect(shown(evening!.matches)).toEqual(['b.tv 60..90 Evening News', 'a.tv 90..120 Évening Newsroom']);
    // Arabic: the hamza forms of أخبار fold to اخبار (a word inside a word counts, as in the search).
    expect(shown(arabic!.matches)).toEqual(['a.tv 1440..1470 نشرة الأخبار', 'a.tv 1470..1500 أخبار المساء']);
    expect(none).toEqual({ matches: [], capped: false });
  });

  it('looks at titles only: a sub-title, description or category holding the words is no match', () => {
    expect(run(GUIDE, ['description'])[0]).toEqual({ matches: [], capped: false });
    expect(run(GUIDE, ['sub'])[0]).toEqual({ matches: [], capped: false });
    expect(run([bucket('x', T0, ['Film'])], ['news'])[0]!.matches).toEqual([]);
  });

  it('finds nothing for a text with no words, while the other texts of the pass still find theirs', () => {
    const [empty, cartoon] = run(GUIDE, [' , ', 'cartoon']);
    expect(empty).toEqual({ matches: [], capped: false });
    expect(shown(cartoon!.matches)).toEqual(['c.tv 0..30 Cartoon Hour', 'b.tv 90..120 Cartoons']);
    expect(run(GUIDE, [])).toEqual([]);
  });

  it('skips a programme that ended by `from`: one ending at it is past, one ending a minute after is kept', () => {
    // News at 01:00-01:30 (twice), 01:30-02:00, 02:00-02:30.
    expect(shown(run(GUIDE, ['news'], { from: T0 + 120 })[0]!.matches)).toEqual(['b.tv 120..150 NEWS at Ten']);
    expect(shown(run(GUIDE, ['news'], { from: T0 + 119 })[0]!.matches)).toEqual(['a.tv 90..120 Évening Newsroom', 'b.tv 120..150 NEWS at Ten']);
    expect(run(GUIDE, ['news'], { from: T0 + 89 })[0]!.matches).toHaveLength(4);
    // On air at `from` (started before it): kept.
    expect(shown(run(GUIDE, ['news'], { from: T0 + 121 })[0]!.matches)).toEqual(['b.tv 120..150 NEWS at Ten']);
  });

  it('skips a title the bucket lacks (a hole) without throwing', () => {
    const holed = bucket('h', T0, ['News one', 'News two']);
    delete holed.title[0];
    expect(shown(run([holed], ['news'])[0]!.matches)).toEqual(['h 30..60 News two']);
  });

  it('keeps the `max` soonest per text, whatever order the buckets come in, and says it was capped', () => {
    // Buckets in channel order, not time order: c's are the soonest.
    const guide = [bucket('a', T0 + 300, ['News 1', 'News 2', 'News 3']), bucket('b', T0 + 200, ['News 4', 'News 5']), bucket('c', T0, ['News 6', 'News 7', 'Film'])];
    const [few, all] = run(guide, ['news', 'news'], { max: 3 });
    expect(shown(few!.matches)).toEqual(['c 0..30 News 6', 'c 30..60 News 7', 'b 200..230 News 4']);
    expect(few!.capped).toBe(true);
    expect(all).toEqual(few);
    // Exactly `max` matches: all kept, not capped.
    const exact = run(guide, ['news'], { max: 7 })[0]!;
    expect(exact.matches).toHaveLength(7);
    expect(exact.capped).toBe(false);
    expect(run(guide, ['news'], { max: 6 })[0]!.capped).toBe(true);
  });

  it(`keeps ${GUIDE_SCAN_MAX} by default`, () => {
    const many: EpgBucket[] = [];
    for (let c = 0; c <= GUIDE_SCAN_MAX; c++) many.push(bucket(`ch${String(c).padStart(4, '0')}`, T0 + (GUIDE_SCAN_MAX - c), ['News']));
    const [found] = run(many, ['news']);
    expect(found!.matches).toHaveLength(GUIDE_SCAN_MAX);
    expect(found!.capped).toBe(true);
    // The soonest: the last channels' (one a minute earlier each).
    expect(found!.matches[0]!.channel).toBe(`ch${String(GUIDE_SCAN_MAX).padStart(4, '0')}`);
    expect(found!.matches[GUIDE_SCAN_MAX - 1]!.channel).toBe('ch0001');
    expect(run(many.slice(1), ['news'])[0]!.capped).toBe(false);
  });

  it('answers each match as plain data: its channel, times and title as stored', () => {
    const [found] = run([bucket('a.tv', T0, ['  Spaced  NEWS '])], ['news']);
    expect(found!.matches).toEqual([{ channel: 'a.tv', start: T0, end: T0 + 30, title: '  Spaced  NEWS ' }]);
    expect(Object.keys(found!.matches[0]!).sort()).toEqual(['channel', 'end', 'start', 'title']);
  });
});

// ---- Properties ------------------------------------------------------------------------------

/** Words the titles and texts are made of: Latin with case and accents, Arabic with hamza forms, digits. */
const WORDS = ['news', 'NEWS', 'Évening', 'evening', 'film', 'live', 'cup', 'cupcake', 'أخبار', 'اخبار', 'المساء', '7', '١٢', 'a'];

interface Generated {
  /** channel -> distinct starts and their titles. */
  buckets: EpgBucket[];
  texts: string[];
  from: number;
  max: number;
}

const generated: fc.Arbitrary<Generated> = fc
  .record({
    channels: fc.array(
      fc.record({
        name: fc.constantFrom('a', 'b', 'c', 'd'),
        programmes: fc.array(fc.record({ slot: fc.integer({ min: 0, max: 200 }), length: fc.integer({ min: 1, max: 300 }), title: fc.array(fc.constantFrom(...WORDS, ' ', '-'), { maxLength: 5 }).map((w) => w.join(' ')) }), { maxLength: 30 }),
      }),
      { maxLength: 6 },
    ),
    texts: fc.array(fc.array(fc.constantFrom(...WORDS, ' ', ','), { maxLength: 3 }).map((w) => w.join(' ')), { maxLength: 4 }),
    from: fc.integer({ min: -100, max: 3000 }),
    max: fc.integer({ min: 1, max: 12 }),
    order: fc.integer({ min: 0, max: 1_000_000 }),
  })
  .map(({ channels, texts, from, max, order }) => {
    // One programme per channel and start (a guide's buckets never hold two); starts 15 min apart.
    const rows = new Map<string, Map<number, EpgProgramme>>();
    for (const c of channels) {
      const byStart = rows.get(c.name) ?? new Map<number, EpgProgramme>();
      rows.set(c.name, byStart);
      for (const p of c.programmes) if (!byStart.has(p.slot)) byStart.set(p.slot, prog(T0 + p.slot * 15, p.title, p.length));
    }
    const buckets: EpgBucket[] = [];
    rows.forEach((byStart, channel) => {
      const days = new Map<number, EpgProgramme[]>();
      byStart.forEach((p) => days.set(epgDay(p.start), [...(days.get(epgDay(p.start)) ?? []), p]));
      // (buildEpgBucket cuts overlaps, as a stored guide has them.)
      days.forEach((list, day) => buckets.push(buildEpgBucket(channel, day, list)));
    });
    // Any order: the scan must not rely on the walk's.
    const shuffled = buckets.map((b, i) => ({ b, k: (i * 7919 + order) % 1_000_003 })).sort((x, y) => x.k - y.k);
    return { buckets: shuffled.map((x) => x.b), texts, from: T0 + from, max };
  });

/** The plain matcher: every programme, every text, all kept, sorted once, then cut. */
function oracle(g: Generated): { matches: GuideMatch[]; capped: boolean }[] {
  return g.texts.map((text) => {
    const terms = searchTerms(normalizeName(text));
    const all: GuideMatch[] = [];
    for (const b of g.buckets) {
      for (let i = 0; i < b.start.length; i++) {
        const name = normalizeName(b.title[i]!);
        if (terms.length > 0 && terms.every((t) => name.includes(t)) && b.end[i]! > g.from) all.push({ channel: b.channel, start: b.start[i]!, end: b.end[i]!, title: b.title[i]! });
      }
    }
    all.sort((x, y) => x.start - y.start || (x.channel < y.channel ? -1 : x.channel > y.channel ? 1 : 0));
    return { matches: all.slice(0, g.max), capped: all.length > g.max };
  });
}

describe('scanGuide, properties', () => {
  it('finds what the plain matcher finds, for any buckets, texts, `from` and `max`', () => {
    fc.assert(
      fc.property(generated, (g) => {
        expect(run(g.buckets, g.texts, { from: g.from, max: g.max })).toEqual(oracle(g));
      }),
      { numRuns: 400 },
    );
  });

  it('answers each text of a pass as a pass of that text alone', () => {
    fc.assert(
      fc.property(generated, (g) => {
        const together = run(g.buckets, g.texts, { from: g.from, max: g.max });
        g.texts.forEach((text, i) => expect(together[i]).toEqual(run(g.buckets, [text], { from: g.from, max: g.max })[0]));
      }),
      { numRuns: 200 },
    );
  });
});
