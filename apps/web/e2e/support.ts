import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { APIRequestContext, Page } from '@playwright/test';
import { test as base, expect } from '@playwright/test';
import type * as Pg from 'pg';
import { newBoxKeyPair, openHouseholdLink, openPairPayload, sha256, toBase64Url, utf8 } from '@lablo/crypto';
import type { PairPayload, PairPurpose, PairStatus, Platform } from '@lablo/protocol';
import { pairCreateResponseSchema, pairFileUrlResponseSchema, pairPayloadSchema, pairPollResponseSchema } from '@lablo/protocol';
import { E2E_DATABASE, E2E_PAYMENTWALL_ENV, serverUrl, WEB, withDatabase } from '../test/web-db';
import { buildR2Origin, phoneCsp } from '../next.config';

/**
 * The pages' policy as the build under test made it (RELAY step 65b): CI builds with made-up
 * production env names, `R2_ACCOUNT_ID` among them, and gives the same ID to the specs as
 * `LABLO_E2E_R2_ACCOUNT_ID`; a local build without one has `connect-src 'self'` alone.
 */
export const BUILT_CSP = phoneCsp(buildR2Origin({ R2_ACCOUNT_ID: process.env.LABLO_E2E_R2_ACCOUNT_ID }));

/**
 * What the phone page's specs share (RELAY step 31b): a scripted TV over the API, an address per
 * test (the routes' rate limits key on `x-forwarded-for`, which Next's own server keeps when a
 * client sends it), every request the page makes checked against its origin, and the database.
 */

const pg = createRequire(path.join(WEB, 'package.json'))('pg') as typeof Pg;

/** A TV: its key pair stays here; it registers, polls and reports over HTTP. */
export class Tv {
  readonly keys = newBoxKeyPair();
  sid = '';
  code = '';
  pollToken = '';

  constructor(
    private readonly request: APIRequestContext,
    private readonly address: string,
    /** Why the TV shows its code (RELAY step 38c4): a check's (or step 73b2a's link's) QR link and session say so. */
    readonly purpose: PairPurpose = 'add',
  ) {}

  get tvPk(): string {
    return toBase64Url(this.keys.publicKey);
  }

  /** The QR link's path and fragment (a check's ends `&p=check`, a link's `&p=link`, as the TV's do). */
  get qrPath(): string {
    return `/p#c=${this.code}&k=${this.tvPk}${this.purpose === 'add' ? '' : `&p=${this.purpose}`}`;
  }

  private headers(token = false): Record<string, string> {
    return { 'x-forwarded-for': this.address, origin: 'null', ...(token ? { authorization: `Bearer ${this.pollToken}` } : {}) };
  }

  async register(): Promise<this> {
    const data = this.purpose === 'add' ? { tvPk: this.tvPk } : { tvPk: this.tvPk, purpose: this.purpose };
    const answer = await this.request.post('/v1/pair', { data, headers: this.headers() });
    expect(answer.status()).toBe(201);
    const made = pairCreateResponseSchema.parse(await answer.json());
    Object.assign(this, { sid: made.sid, code: made.code, pollToken: made.pollToken });
    return this;
  }

  /** One poll: `waiting`, or the payload opened with this TV's secret key and parsed. */
  async poll(): Promise<{ state: 'waiting' } | { state: 'ready'; payload: PairPayload }> {
    const answer = await this.request.get(`/v1/pair/s/${this.sid}`, { headers: this.headers(true) });
    expect(answer.status()).toBe(200);
    const polled = pairPollResponseSchema.parse(await answer.json());
    if (polled.state === 'waiting') return { state: 'waiting' };
    const plain = openPairPayload(polled.payload, this.keys.secretKey);
    expect(plain, 'the payload opens with the TV’s secret key').not.toBeNull();
    return { state: 'ready', payload: pairPayloadSchema.parse(JSON.parse(new TextDecoder().decode(plain!))) };
  }

  /** Polls until the phone's payload is there, then gives it opened. */
  async receive(): Promise<PairPayload> {
    let payload: PairPayload | null = null;
    await expect(async () => {
      const got = await this.poll();
      if (got.state === 'ready') payload = got.payload;
      expect(got.state).toBe('ready');
    }).toPass({ timeout: 10_000, intervals: [250] });
    return payload!;
  }

  /** A link's (RELAY step 73b2a): polls until the phone's payload is there, then gives the Lablo code it opens to (never JSON). */
  async receiveLink(): Promise<string> {
    let code: string | null = null;
    await expect(async () => {
      const answer = await this.request.get(`/v1/pair/s/${this.sid}`, { headers: this.headers(true) });
      expect(answer.status()).toBe(200);
      const polled = pairPollResponseSchema.parse(await answer.json());
      expect(polled.state).toBe('ready');
      if (polled.state === 'ready') code = openHouseholdLink(polled.payload, this.keys.secretKey);
    }).toPass({ timeout: 10_000, intervals: [250] });
    expect(code, 'the payload opens to a Lablo code with the TV’s secret key').not.toBeNull();
    return code!;
  }

  /** The TV's category, and its platform when given (RELAY step 83b: a TV before 1.1 names none). */
  async report(status: PairStatus, platform?: Platform): Promise<void> {
    const data = platform === undefined ? { status } : { status, platform };
    const answer = await this.request.post(`/v1/pair/s/${this.sid}/status`, { data, headers: this.headers(true) });
    expect(answer.status()).toBe(200);
  }

  /** The presigned GET of the session's file (RELAY step 31d1), as the API gives it to the TV. */
  async fileUrl(): Promise<string> {
    const answer = await this.request.get(`/v1/pair/s/${this.sid}/file`, { headers: this.headers(true) });
    expect(answer.status()).toBe(200);
    return pairFileUrlResponseSchema.parse(await answer.json()).url;
  }

  /** A GET of a presigned URL from the TV's origin (a relative one against the API's address): the status, its CORS header, the bytes. */
  async download(url: string): Promise<{ status: number; cors: string | undefined; bytes: Uint8Array }> {
    const answer = await this.request.get(url, { headers: { origin: 'null' } });
    return { status: answer.status(), cors: answer.headers()['access-control-allow-origin'], bytes: new Uint8Array(await answer.body()) };
  }
}

/** Runs `sql` against the e2e database. */
export async function sql(text: string, values: unknown[] = []): Promise<number> {
  const client = new pg.Client({ connectionString: withDatabase(serverUrl(), E2E_DATABASE) });
  await client.connect();
  try {
    return (await client.query(text, values)).rowCount ?? 0;
  } finally {
    await client.end();
  }
}

/** Ends a code now, as ten minutes would (its row's `expiresAt` in the past). */
export async function endCode(code: string): Promise<void> {
  const rows = await sql(`UPDATE "PairSession" SET "expiresAt" = now() - interval '1 second' WHERE "codeHash" = $1`, [toBase64Url(sha256(utf8(code)))]);
  expect(rows).toBe(1);
}

let addresses = 0;

interface Fixtures {
  /** This test's caller address (`x-forwarded-for`) for the page. */
  address: string;
  /** A new registered TV, calling from its own address; `check` for the PIN's login check (step 38c4). */
  tv: (purpose?: PairPurpose) => Promise<Tv>;
  /** Every URL the page asked for. */
  requests: string[];
}

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  address: async ({}, use, testInfo) => {
    addresses += 1;
    await use(`10.${testInfo.workerIndex % 250}.${Math.floor(addresses / 250)}.${addresses % 250}`);
  },
  tv: async ({ request }, use, testInfo) => {
    let made = 0;
    await use(async (purpose?: PairPurpose) => {
      made += 1;
      return new Tv(request, `10.250.${testInfo.workerIndex % 250}.${made}`, purpose).register();
    });
  },
  requests: [
    async ({ page, address, baseURL }, use) => {
      await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': address, 'x-vercel-ip-country': 'US' });
      const urls: string[] = [];
      page.on('request', (request) => urls.push(request.url()));
      await use(urls);
      // The page never asks another host for anything (RELAY step 31b's "only its own origin").
      // (The typed-code test sees its key request here, so the listener works.)
      const origin = new URL(baseURL!).origin;
      expect(urls.filter((url) => new URL(url).origin !== origin)).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/**
 * Opens the TV's QR link as a phone's camera would: a new load of the page (a `goto` from `/p` to
 * `/p#…` would only change the fragment).
 */
export async function openQr(page: Page, tv: Tv): Promise<void> {
  await page.goto('about:blank');
  await page.goto(tv.qrPath);
}

/** The page's own messages (Next adds a `role="alert"` route announcer of its own). */
export function alert(page: Page) {
  return page.getByTestId('phone').getByRole('alert');
}

/** The phone page's root, whose `data-view` names the view. */
export function phone(page: Page) {
  return page.getByTestId('phone');
}

/**
 * The tap targets on show under 48 px either way (RELAY step 78h1, the CSS `/r` shares), each as
 * `testid-or-class w×h`: the buttons and fields, and for a radio, a checkbox or the file's input
 * (drawn small, or hidden), the label that holds or names it.
 */
export function smallTaps(page: Page): Promise<string[]> {
  return phone(page)
    .locator('button, input:not([type=radio]):not([type=checkbox]):not([type=file]), label.phone__choice, label.phone__check, label.phone__file-button')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        const box = element.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) return [];
        if (box.width >= 47.5 && box.height >= 47.5) return [];
        return [`${element.getAttribute('data-testid') ?? element.className} ${Math.round(box.width)}x${Math.round(box.height)}`];
      }),
    );
}

/** Saves a screenshot to artifacts/screenshots for a person to look at, once every tap target on show is 48 px or more. */
export async function shot(page: Page, name: string): Promise<void> {
  expect(await smallTaps(page), name).toEqual([]);
  await page.screenshot({ path: path.join('artifacts', 'screenshots', `${name}.png`), fullPage: true });
}

/** Text without the isolates `catalog.ts` puts around a placeholder's value. */
export function plain(text: string): string {
  return text.replace(/[\u2066-\u2069]/g, '');
}

/**
 * A pingback for a website order (step 78w2), signed as Paymentwall signs version 3 with the e2e
 * server's made-up secret: type 0 pays it (`REVENUE_PAYMENT` the product's default price in US
 * dollars, above its floor), type 2 refunds it. `ref` is Paymentwall's reference for the payment.
 * Decision 20 (step 90b1): a code is a One or a Home; only a TV's QR sells the upgrade (step 90c1).
 */
export function orderPingback(request: APIRequestContext, address: string, order: string, goodsid: 'LABLO_ONE' | 'LABLO_HOME' | 'LABLO_HOME_UPGRADE', type: '0' | '2', ref: string) {
  const paidUsd = { LABLO_ONE: '12.99', LABLO_HOME: '24.99', LABLO_HOME_UPGRADE: '12.00' }[goodsid];
  const values: Record<string, string> = { uid: order, goodsid, slength: '', speriod: '', type, ref, sign_version: '3', ...(type === '0' ? { REVENUE_PAYMENT: paidUsd } : { reason: '1' }) };
  const base = Object.keys(values)
    .sort()
    .map((name) => `${name}=${values[name]}`)
    .join('');
  const sig = createHash('sha256').update(base + E2E_PAYMENTWALL_ENV.PAYMENTWALL_SECRET_KEY, 'utf8').digest('hex');
  return request.get(`/v1/licence/paymentwall?${new URLSearchParams({ ...values, sig }).toString()}`, { headers: { 'x-forwarded-for': address } });
}
