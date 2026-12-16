import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LICENCE_KEY_ENV } from '../src/server/licence-setup';
import { MAIL_ENV } from '../src/server/mail';
import { SALE_PRICES_ENV } from '../src/server/sale';
import { R2_ENV, UPSTASH_ENV } from '../src/server/services';
import { envPresent, SITE_ENV } from '../src/server/site-env';
import { STORE_ENV } from '../src/server/store-pages';
import { PAYMENTWALL_ENV, PAYMENTWALL_TEST_ENV } from '../src/server/stores/paymentwall';
import { SAMSUNG_ENV } from '../src/server/stores/samsung-dpi';

/** The names in the first column of docs/runbooks/web.md's "Vercel's environment" table, in order. */
function runbookNames(): string[] {
  const text = readFileSync(new URL('../../../docs/runbooks/web.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const start = text.indexOf("### Vercel's environment\n");
  expect(start).toBeGreaterThan(-1);
  const end = text.indexOf('\n### ', start + 1);
  const rows = text.slice(start, end).split('\n').filter((line) => line.startsWith('| `'));
  return rows.flatMap((row) => [...(row.split('|')[1] ?? '').matchAll(/`([A-Z][A-Z0-9_]*)`/g)].map((m) => m[1] ?? ''));
}

describe('the site’s env names (step 94h5a)', () => {
  it('are the runbook’s table, in its order', () => {
    const names = runbookNames();
    expect(names.length).toBeGreaterThan(20);
    expect([...SITE_ENV]).toStrictEqual(names);
  });

  it('hold every name the site’s modules list', () => {
    const listed = [...R2_ENV, ...UPSTASH_ENV, 'LABLO_RATE_SECRET', LICENCE_KEY_ENV, ...SAMSUNG_ENV, ...PAYMENTWALL_ENV, PAYMENTWALL_TEST_ENV, SALE_PRICES_ENV, STORE_ENV.tizen, STORE_ENV.webos, ...MAIL_ENV, 'CRON_SECRET'];
    for (const name of listed) expect(SITE_ENV, name).toContain(name);
    expect(new Set(SITE_ENV).size).toBe(SITE_ENV.length);
  });

  it('are each set or not, an empty value unset; other names and every value are left out', () => {
    const got = envPresent({ DATABASE_URL: 'postgres://x', LABLO_WEB_PRICES: '', CRON_SECRET: ' ', OTHER: 'y' });
    expect(Object.keys(got)).toStrictEqual([...SITE_ENV]);
    expect(got.DATABASE_URL).toBe(true);
    expect(got.CRON_SECRET).toBe(true);
    expect(got.LABLO_WEB_PRICES).toBe(false);
    expect(got.RESEND_API_KEY).toBe(false);
    expect(Object.values(got).filter(Boolean)).toHaveLength(2);
    expect(JSON.stringify(got)).not.toMatch(/postgres|OTHER/);
  });
});
