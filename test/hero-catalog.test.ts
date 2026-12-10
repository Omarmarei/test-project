import { describe, expect, it } from 'vitest';
import { HERO_LANGS, HERO_NAME_STARTS, heroCatalog, heroGroups, heroRows, heroTime, heroXmltv } from '../e2e/hero-catalog';

/**
 * The website hero's demo panel (RELAY step 89c, e2e/hero-catalog.ts): every channel is named for
 * what it shows ("Your news channel"), never a brand, in every language; each is on air at 8:47 PM
 * with a next programme right after; and the guide the mock serves says the same.
 */
const AT = heroTime(Date.UTC(2026, 11, 10, 9, 30));

describe('the hero demo catalog', () => {
  it('captures at 8:47 PM UTC on the day given', () => {
    expect(new Date(AT).toISOString()).toBe('2026-12-10T20:47:00.000Z');
    expect(heroTime(Date.UTC(2026, 11, 10, 23, 59))).toBe(AT);
  });

  for (const lang of HERO_LANGS) {
    it(`names every channel "Your …" in ${lang}, each name once, in five groups`, () => {
      const rows = heroRows(lang);
      expect(rows).toHaveLength(12);
      for (const row of rows) expect(HERO_NAME_STARTS[lang].some((start) => row.name.startsWith(start)), row.name).toBe(true);
      expect(new Set(rows.map((r) => r.name)).size).toBe(12);
      expect(heroGroups(lang)).toHaveLength(5);
      const catalog = heroCatalog(lang);
      expect(catalog.liveCategories.map((c) => c.name)).toEqual(heroGroups(lang));
      expect(catalog.live.every((ch) => !ch.adult && !ch.radio && !ch.logo)).toBe(true);
      // "All channels" lists the groups' channels in the groups' order.
      expect(rows.map((r) => r.name)).toEqual(catalog.liveCategories.flatMap((c) => catalog.live.filter((ch) => ch.categoryId === c.id).map((ch) => ch.name)));
      expect(rows.filter((r) => r.catchup).length).toBe(3);
    });

    it(`puts each channel's now on air at 8:47 PM and its next right after, in the guide (${lang})`, () => {
      const guide = heroXmltv(lang, AT);
      const programmes = [...guide.matchAll(/<programme start="(\d{14}) \+0000" stop="(\d{14}) \+0000" channel="([^"]+)"><title lang="(\w+)">([^<]*)<\/title>/g)];
      expect(programmes).toHaveLength(48);
      const toMs = (s: string): number => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12));
      const unxml = (s: string): string => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      const catalog = heroCatalog(lang);
      for (const row of heroRows(lang)) {
        const id = catalog.live.find((ch) => ch.num === row.num)!.epgId;
        const mine = programmes.filter((p) => p[3] === id).map((p) => ({ start: toMs(p[1]!), stop: toMs(p[2]!), title: unxml(p[5]!), lang: p[4] }));
        expect(mine.every((p) => p.lang === lang)).toBe(true);
        // No gap and no overlap through the evening.
        for (let i = 1; i < mine.length; i += 1) expect(mine[i]!.start, row.name).toBe(mine[i - 1]!.stop);
        const now = mine.find((p) => p.start <= AT && AT < p.stop)!;
        expect(now.title, row.name).toBe(row.now);
        expect(mine.find((p) => p.start === now.stop)!.title, row.name).toBe(row.next);
      }
    });
  }
});
