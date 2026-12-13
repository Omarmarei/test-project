import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fromBase64Url, licenceKeys, utf8, verifySignature } from '@lablo/crypto';
import type { LicenceTokenDoc } from '@lablo/protocol';
import { configResponseSchema, licenceTokenDocSchema, licenceTokenResponseSchema } from '@lablo/protocol';
import { LICENCE_TERMS } from '@lablo/protocol/legal-common';
import type { APIRequestContext } from '@playwright/test';
import type * as Pg from 'pg';
import { committedConfig, CONFIG_DEV_PUBLIC_KEY } from '../test/config-release';
import { E2E_BOOK_DATABASE, E2E_BOOK_PORT, E2E_LOCKED_COUNTRY, serverUrl, WEB, withDatabase } from '../test/web-db';
import { expect, test } from './support';

/**
 * The live config in the built server (RELAY step 94f1, review line 11): apps/web/e2e/global-setup.ts
 * seeds one signed release in the third server's database (`lablo_e2e_book`) that locks
 * `E2E_LOCKED_COUNTRY`. That server's `/v1/config` serves the release's exact text and signature,
 * and its licence check decides by it: a new TV there is in its trial, one elsewhere exempt. The
 * first server's database holds no release, so it serves the bundled file. The checks, the cache and
 * the fallback are unit-tested (apps/web/test/live-config.test.ts, live-config.web.test.ts).
 */

// The root has no `pg`: load apps/web's.
const pg = createRequire(path.join(WEB, 'package.json'))('pg') as typeof Pg;

const BOOK = `http://127.0.0.1:${E2E_BOOK_PORT}`;
const DAY = 86_400_000;

async function seededRelease(): Promise<{ id: string; doc: string; sig: string }[]> {
  const client = new pg.Client({ connectionString: withDatabase(serverUrl(), E2E_BOOK_DATABASE) });
  await client.connect();
  try {
    return (await client.query<{ id: string; doc: string; sig: string }>('SELECT "id", "doc", "sig" FROM "ConfigRelease"')).rows;
  } finally {
    await client.end();
  }
}

async function served(request: APIRequestContext, url: string): Promise<{ doc: string; sig: string }> {
  const response = await request.get(url);
  expect(response.status()).toBe(200);
  const body = configResponseSchema.parse(await response.json());
  return { doc: body.doc, sig: body.sig };
}

/** A new TV's check on the third server, from `country`. */
async function check(request: APIRequestContext, address: string, country: string): Promise<LicenceTokenDoc> {
  const tv = licenceKeys(new Uint8Array(randomBytes(32)));
  const response = await request.post(`${BOOK}/v1/licence/check`, {
    headers: { 'x-forwarded-for': address, origin: 'null', 'x-vercel-ip-country': country },
    data: { tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0' },
  });
  expect(response.status()).toBe(200);
  return licenceTokenDocSchema.parse(JSON.parse(licenceTokenResponseSchema.parse(await response.json()).doc));
}

test('a config release in the database (step 94f1): /v1/config serves it and the licence check decides by it; with none the bundled file', async ({ request, address }) => {
  const rows = await seededRelease();
  expect(rows).toHaveLength(1);
  const [release] = rows;
  expect(release?.doc).not.toBe(committedConfig.doc);
  expect(release?.doc).toContain(`"countries":["${E2E_LOCKED_COUNTRY}"]`);

  // The release's exact text and signature, which the TVs verify with keys.json's dev key (the e2e servers aren't on Vercel).
  const answer = await served(request, `${BOOK}/v1/config`);
  expect(answer).toStrictEqual({ doc: release?.doc, sig: release?.sig });
  expect(verifySignature(utf8(answer.doc), fromBase64Url(answer.sig)!, [fromBase64Url(CONFIG_DEV_PUBLIC_KEY)!])).toBe(true);

  // The bundled file has no lock rule (every TV exempt); the release locks one country from a day ago.
  const locked = await check(request, address, E2E_LOCKED_COUNTRY);
  expect(locked.state).toBe('trial');
  expect(locked.state === 'trial' && Math.abs(locked.trialEnds - (locked.serverNow + LICENCE_TERMS.trialDays * DAY))).toBeLessThan(60_000);
  expect((await check(request, address, 'US')).state).toBe('exempt');

  // The first server's database has no release: the bundled file, byte for byte.
  expect(await served(request, '/v1/config')).toStrictEqual({ doc: committedConfig.doc, sig: committedConfig.sig });
});
