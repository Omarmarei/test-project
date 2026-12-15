import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** When `/buy` reads the household of a TV's QR (RELAY step 98d1). */
const seen = vi.hoisted(() => ({ kind: 'open', reads: 0, allowed: true, upgrades: [] as boolean[] }));

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers({ 'x-forwarded-for': '203.0.113.1' })) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('../src/server/price-book', () => ({ priceBook: () => Promise.resolve(null) }));
vi.mock('../src/server/site-notice', () => ({ siteNotice: () => Promise.resolve(null) }));
vi.mock('../src/server/sale', () => ({
  qrReadAllowed: () => Promise.resolve(seen.allowed),
  qrUpgradable: () => Promise.resolve(++seen.reads > 0),
  saleModel: (_prices: unknown, _country: unknown, _route: unknown, upgrade: boolean) => {
    seen.upgrades.push(upgrade);
    return Promise.resolve({ kind: seen.kind, offers: [], lockedTo: null });
  },
}));

const { default: Page } = await import('../src/app/buy/page');
const page = (query: Record<string, string>): Promise<ReactElement> => Page({ searchParams: Promise.resolve(query) }) as Promise<ReactElement>;
const QR = { h: 'A'.repeat(43) };

beforeEach(() => Object.assign(seen, { kind: 'open', reads: 0, allowed: true, upgrades: [] }));

describe('the buy page and its database', () => {
  it('reads the household for a QR while the sale is open, and shows its offers', async () => {
    await page(QR);
    expect([seen.reads, seen.upgrades]).toStrictEqual([1, [false, true]]);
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
    expect([seen.reads, seen.upgrades]).toStrictEqual([0, [false, false, false, false]]);
  });
});
