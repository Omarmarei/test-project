import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** When `/buy` reads the household of a TV's QR (RELAY step 98d1), and whose price it then shows (step 98c2). */
const seen = vi.hoisted(() => ({ kind: 'open', reads: 0, allowed: true, tvs: null as { country: string | null; upgrade: boolean } | null, shown: [] as string[] }));

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers({ 'x-forwarded-for': '203.0.113.1', 'x-vercel-ip-country': 'EG' })) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('../src/server/price-book', () => ({ priceBook: () => Promise.resolve(null) }));
vi.mock('../src/server/site-notice', () => ({ siteNotice: () => Promise.resolve(null) }));
vi.mock('../src/server/sale', () => ({
  qrReadAllowed: () => Promise.resolve(seen.allowed),
  qrHousehold: () => {
    seen.reads += 1;
    return Promise.resolve(seen.tvs);
  },
  saleModel: (_prices: unknown, country: string | null, route: string, upgrade: boolean) => {
    seen.shown.push(`${route} ${country ?? '*'}${upgrade ? ' upgrade' : ''}`);
    return Promise.resolve({ kind: seen.kind, offers: [], lockedTo: null, shown: seen.shown.length });
  },
}));

const { default: Page } = await import('../src/app/buy/page');
const page = (query: Record<string, string>): Promise<ReactElement> => Page({ searchParams: Promise.resolve(query) }) as Promise<ReactElement>;
const QR = { h: 'A'.repeat(43) };

/** What the page shows: which of the models asked for, counted from 1. */
const model = async (query: Record<string, string>): Promise<number> => ((await page(query)).props as { model: { shown: number } }).model.shown;

beforeEach(() => Object.assign(seen, { kind: 'open', reads: 0, allowed: true, tvs: { country: 'US', upgrade: true }, shown: [] }));

describe('the buy page and its database', () => {
  it('reads the household for a QR while the sale is open, and shows its offers in its TVs’ country, not the phone’s', async () => {
    expect(await model(QR)).toBe(2);
    expect([seen.reads, seen.shown]).toStrictEqual([1, ['household EG', 'household US upgrade']]);
    // A country that isn't known: no price of its own.
    Object.assign(seen, { tvs: { country: null, upgrade: false }, shown: [] });
    expect(await model(QR)).toBe(2);
    expect(seen.shown).toStrictEqual(['household EG', 'household *']);
    // A household that couldn't be read: the phone's.
    Object.assign(seen, { tvs: null, shown: [] });
    expect(await model(QR)).toBe(1);
    expect(seen.shown).toStrictEqual(['household EG']);
  });

  it('asks for a new QR where the household’s country isn’t known, and only there', async () => {
    const nowhere = async (query: Record<string, string>): Promise<unknown> => ((await page(query)).props as { nowhere?: unknown }).nowhere;
    expect([await nowhere(QR), await nowhere({})]).toStrictEqual([false, false]);
    Object.assign(seen, { tvs: { country: null, upgrade: false } });
    expect([await nowhere(QR), await nowhere({})]).toStrictEqual([true, false]);
    // Not read (the caller's limit, a failed read): the phone's country's offers.
    Object.assign(seen, { tvs: null });
    expect(await nowhere(QR)).toBe(false);
  });

  it('shows the refund of the country whose prices it shows: the QR’s TVs’, else the phone’s', async () => {
    const refund = async (query: Record<string, string>): Promise<unknown> => ((await page(query)).props as { refund?: unknown }).refund;
    expect(await refund({})).toBe('EG');
    expect(await refund(QR)).toBe('none');
    Object.assign(seen, { tvs: { country: 'QA', upgrade: false } });
    expect(await refund(QR)).toBe('QA');
    Object.assign(seen, { tvs: { country: null, upgrade: false } });
    expect(await refund(QR)).toBe('unknown');
  });

  it('reads nothing without a QR, past the caller’s limit, or while the sale is off or unavailable', async () => {
    await page({});
    seen.allowed = false;
    await page(QR);
    seen.allowed = true;
    seen.kind = 'unavailable';
    await page(QR);
    seen.kind = 'off';
    await expect(page(QR)).rejects.toThrow('NOT_FOUND');
    expect([seen.reads, seen.shown]).toStrictEqual([0, ['code EG', 'household EG', 'household EG', 'household EG']]);
  });
});
