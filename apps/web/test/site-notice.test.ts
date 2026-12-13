import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '../src/generated/prisma/client';
import type { SiteNoticeDeps, SiteNoticeRead } from '../src/server/site-notice';
import { noticeIn, resetSiteNotice, SITE_NOTICE_CACHE_MS, siteNotice } from '../src/server/site-notice';
import { SiteHeader } from '../src/ui/SiteHeader';

const T0 = Date.UTC(2026, 11, 20, 10);
const ROW = { en: 'The store pages are being updated tonight.', ar: 'صفحات المتجر قيد التحديث الليلة.', fr: null, es: 'Las páginas de la tienda se actualizan esta noche.', startsAt: new Date(T0 - 60_000), endsAt: new Date(T0 + 3_600_000) };

type Row = typeof ROW;

/** A client whose `siteNotice.findFirst` answers `rows()` and counts its calls. */
function setup(rows: () => Row | null | Error): { deps: SiteNoticeDeps; clock: { now: number }; reads: () => number } {
  let reads = 0;
  const client = {
    siteNotice: {
      findFirst: () => {
        reads += 1;
        const row = rows();
        return row instanceof Error ? Promise.reject(row) : Promise.resolve(row);
      },
    },
  } as unknown as PrismaClient;
  const clock = { now: T0 };
  return { deps: { db: () => client, now: () => clock.now }, clock, reads: () => reads };
}

afterEach(() => {
  resetSiteNotice();
  vi.restoreAllMocks();
});

describe('noticeIn (RELAY step 94h3)', () => {
  const read: SiteNoticeRead = { texts: { en: 'Hello', ar: 'مرحبا', es: 'Hola' }, startsAt: T0, endsAt: T0 + 1000 };

  it('shows the page’s language with its direction, else the English left to right', () => {
    expect(noticeIn(read, 'en', T0)).toStrictEqual({ text: 'Hello', lang: 'en', dir: 'ltr' });
    expect(noticeIn(read, 'ar', T0)).toStrictEqual({ text: 'مرحبا', lang: 'ar', dir: 'rtl' });
    expect(noticeIn(read, 'es', T0)).toStrictEqual({ text: 'Hola', lang: 'es', dir: 'ltr' });
    expect(noticeIn(read, 'fr', T0)).toStrictEqual({ text: 'Hello', lang: 'en', dir: 'ltr' });
    expect(noticeIn({ ...read, texts: { en: 'Hello' } }, 'ar', T0)).toStrictEqual({ text: 'Hello', lang: 'en', dir: 'ltr' });
  });

  it('shows nothing outside its window: from its start, until its end (excluded); none without an end', () => {
    expect(noticeIn(read, 'en', T0 - 1)).toBeNull();
    expect(noticeIn(read, 'en', T0 + 999)).not.toBeNull();
    expect(noticeIn(read, 'en', T0 + 1000)).toBeNull();
    expect(noticeIn({ ...read, endsAt: null }, 'en', T0 + 10 ** 12)).not.toBeNull();
    expect(noticeIn(null, 'en', T0)).toBeNull();
  });
});

describe('siteNotice (RELAY step 94h3)', () => {
  it('reads once a minute per process, and checks the end again on each page', async () => {
    const { deps, clock, reads } = setup(() => ROW);
    expect(await siteNotice('ar', deps)).toStrictEqual({ text: ROW.ar, lang: 'ar', dir: 'rtl' });
    expect(await siteNotice('fr', deps)).toStrictEqual({ text: ROW.en, lang: 'en', dir: 'ltr' });
    expect(await siteNotice('es', deps)).toStrictEqual({ text: ROW.es, lang: 'es', dir: 'ltr' });
    expect(reads()).toBe(1);
    clock.now = T0 + SITE_NOTICE_CACHE_MS - 1;
    await siteNotice('en', deps);
    expect(reads()).toBe(1);
    clock.now = T0 + SITE_NOTICE_CACHE_MS;
    await siteNotice('en', deps);
    expect(reads()).toBe(2);
    // The kept read ends at its own time, between two reads.
    const short = setup(() => ({ ...ROW, endsAt: new Date(T0 + 10_000) }));
    resetSiteNotice();
    expect(await siteNotice('en', short.deps)).not.toBeNull();
    short.clock.now = T0 + 10_000;
    expect(await siteNotice('en', short.deps)).toBeNull();
    expect(short.reads()).toBe(1);
  });

  it('shows none while no notice is live, and a clock that went back reads again', async () => {
    let row: Row | null = null;
    const { deps, clock, reads } = setup(() => row);
    expect(await siteNotice('en', deps)).toBeNull();
    row = ROW;
    // Within the minute the kept read (none) stands; a clock that went back reads again.
    clock.now = T0 + 1;
    expect(await siteNotice('en', deps)).toBeNull();
    clock.now = T0 - 1;
    expect(await siteNotice('en', deps)).toStrictEqual({ text: ROW.en, lang: 'en', dir: 'ltr' });
    expect(reads()).toBe(2);
  });

  it('keeps the last good read at any age when a read fails, else shows none; never throws; logs the error’s name only', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let answer: Row | Error = new TypeError('connect ECONNREFUSED 192.0.2.1:5432');
    const { deps, clock, reads } = setup(() => answer);
    expect(await siteNotice('en', deps)).toBeNull();
    expect(log).toHaveBeenLastCalledWith('site notice: no notice shown (TypeError)');
    answer = { ...ROW, endsAt: null } as unknown as Row;
    clock.now = T0 + 1;
    expect(await siteNotice('en', deps)).toStrictEqual({ text: ROW.en, lang: 'en', dir: 'ltr' });
    answer = new Error('boom');
    clock.now = T0 + 10 * SITE_NOTICE_CACHE_MS;
    expect(await siteNotice('ar', deps)).toStrictEqual({ text: ROW.ar, lang: 'ar', dir: 'rtl' });
    expect(log).toHaveBeenLastCalledWith('site notice: keeps the last read (Error)');
    // A failure isn't kept: the next page reads again.
    expect(reads()).toBe(3);
    await siteNotice('en', deps);
    expect(reads()).toBe(4);
    // A database that isn't set up (db() throws) is a failure like any other.
    resetSiteNotice();
    const broken: SiteNoticeDeps = {
      db: () => {
        throw new Error('DATABASE_URL is not set');
      },
      now: () => T0,
    };
    expect(await siteNotice('en', broken)).toBeNull();
  });
});

describe('the header’s notice (RELAY step 94h3)', () => {
  const header = (notice?: Parameters<typeof SiteHeader>[0]['notice']): string =>
    renderToStaticMarkup(createElement(SiteHeader, { lang: 'ar', switchTestId: 'x-switch', switchHref: (other) => `/?lang=${other}`, ...(notice === undefined ? {} : { notice }) }));

  it('draws the line above the header in its own language and direction, and nothing without one', () => {
    const html = header({ text: 'Back <soon> & well', lang: 'en', dir: 'ltr' });
    expect(html).toMatch(/^<p class="site-notice" role="note" lang="en" dir="ltr" data-testid="site-notice">Back &lt;soon&gt; &amp; well<\/p><header /);
    expect(header({ text: 'مرحبا', lang: 'ar', dir: 'rtl' })).toContain('<p class="site-notice" role="note" lang="ar" dir="rtl" data-testid="site-notice">مرحبا</p>');
    expect(header()).toMatch(/^<header /);
    expect(header(null)).toMatch(/^<header /);
  });
});
