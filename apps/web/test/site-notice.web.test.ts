import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import { readSiteNotice } from '../src/server/site-notice';

const url = inject('databaseUrl');
let client: PrismaClient;
const T0 = Date.UTC(2031, 2, 1, 12);
const HOUR = 3_600_000;
let n = 0;

async function notice(from: number, until: number | null, texts: { en: string; ar?: string; fr?: string; es?: string } = { en: `notice ${n + 1}` }): Promise<void> {
  n += 1;
  await client.siteNotice.create({ data: { id: `n${n.toString(16).padStart(32, '0')}`, ...texts, startsAt: new Date(from), endsAt: until === null ? null : new Date(until) } });
}

beforeAll(() => {
  client = createDb(url);
});

beforeEach(async () => {
  await client.siteNotice.deleteMany();
});

afterAll(async () => {
  await client.siteNotice.deleteMany();
  await client.$disconnect();
});

describe('readSiteNotice on Postgres (RELAY step 94h3)', () => {
  it('reads the notice live at the moment: started, not ended; with its texts and window', async () => {
    await notice(T0 - 2 * HOUR, T0 - HOUR, { en: 'ended' });
    await notice(T0 - HOUR, T0 - HOUR, { en: 'cancelled' });
    await notice(T0, T0 + HOUR, { en: 'live', ar: 'مباشر', es: 'en vivo' });
    await notice(T0 + HOUR, null, { en: 'scheduled' });
    expect(await readSiteNotice(client, T0)).toStrictEqual({ texts: { en: 'live', ar: 'مباشر', es: 'en vivo' }, startsAt: T0, endsAt: T0 + HOUR });
    expect(await readSiteNotice(client, T0 - 1)).toBeNull();
    // At the end the next one starts: `[)` windows.
    expect((await readSiteNotice(client, T0 + HOUR))?.texts.en).toBe('scheduled');
    expect((await readSiteNotice(client, T0 + 1000 * HOUR))?.endsAt).toBeNull();
    expect(await readSiteNotice(client, T0 - HOUR)).toBeNull();
    expect((await readSiteNotice(client, T0 - HOUR - 1))?.texts.en).toBe('ended');
  });

  it('reads none from an empty table', async () => {
    expect(await readSiteNotice(client, T0)).toBeNull();
  });
});
