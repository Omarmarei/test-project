import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { LicenceSetupError } from '../src/server/licence-setup';
import { ServiceError } from '../src/server/service-request';
import type { SamsungDpiSetup } from '../src/server/stores/samsung-dpi';
import {
  checkValue,
  resetSamsungCheckout,
  SAMSUNG_DPI_ORIGINS,
  SAMSUNG_DPI_TIMEOUT_MS,
  SAMSUNG_ENV,
  SAMSUNG_LIST_PAGES_MAX,
  SamsungDpiClient,
  samsungCheckout,
  samsungSetupFrom,
} from '../src/server/stores/samsung-dpi';
import { productOfStoreId, STORE_PRODUCT_IDS, storeRefHash } from '../src/server/stores/products';

/**
 * Samsung Checkout's DPI calls from the server (RELAY step 71c1, Lablo-docs/research/04-store-server-apis.md
 * Part 1): `invoice/list` keyed with `CheckValue`, `invoice/verify` and `invoice/apply`, at the two
 * hosts Samsung's sample names, and the env that sets them. `fetch` is a script here: nothing
 * leaves the machine.
 */

const KEY = 'test-dpi-key-0123';
const APP_ID = '3201911019876';
const HOUSEHOLD = 'H'.repeat(43);
const SETUP: SamsungDpiSetup = { key: KEY, appId: APP_ID, zone: 'PRD' };

interface Sent {
  readonly url: string;
  readonly method: string | undefined;
  readonly headers: Record<string, string>;
  readonly body: unknown;
  readonly redirect: RequestRedirect | undefined;
  readonly cache: RequestCache | undefined;
  readonly signal: boolean;
}

/** A `fetch` that answers from `answers` in turn and records each request. */
function script(...answers: Array<Response | Error | (() => Response)>): { send: typeof fetch; sent: Sent[] } {
  const sent: Sent[] = [];
  const send = ((input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({
      url: String(input),
      method: init?.method,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
      redirect: init?.redirect,
      cache: init?.cache,
      signal: init?.signal instanceof AbortSignal,
    });
    const next = answers.shift();
    if (next === undefined) return Promise.reject(new Error('no more answers'));
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve(typeof next === 'function' ? next() : next);
  }) as typeof fetch;
  return { send, sent };
}

const dpi = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json;charset=UTF-8' } });
const invoice = (id: string, changes: Record<string, unknown> = {}) => ({
  Seq: 1,
  InvoiceID: id,
  // Step 90b1 (decision 20): a One, a Non-consumable as all three products are in Samsung's portal (Q5).
  ItemID: 'LABLO_ONE',
  ItemTitle: 'Lablo One',
  ItemType: 2,
  OrderTime: '20270110093000',
  Price: 12.99,
  OrderCurrencyID: 'USD',
  CancelStatus: false,
  AppliedStatus: false,
  ...changes,
});
const page = (result: string, invoices: unknown[]) => dpi({ CPStatus: '100000', CPResult: result, TotalCount: invoices.length, CheckValue: 'ignored', InvoiceDetails: invoices });

async function failure(promise: Promise<unknown>): Promise<string> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ServiceError);
  return (error as ServiceError).code;
}

describe('the CheckValue', () => {
  it('is Base64 of HMAC-SHA256 under the key’s text, over the fields joined with nothing between', () => {
    // Samsung's own example of the joining ("12345"+"123"+"US"+"2"+"1"), signed by Python's hmac.
    expect(checkValue(KEY, ['12345', '123', 'US', '2', 1])).toBe('R4dBBjAxbWOuFba0Yya4dSg1VBCby9XHeoff8NtaEuA=');
    expect(checkValue('another-key', ['12345', '123', 'US', '2', 1])).toBe('Xfv9u4NXOVF/vKw0FxqIqSS1+ob0j65lAK0f5gmrUGg=');
    expect(checkValue(KEY, [APP_ID, HOUSEHOLD, 'AE', '2', 1])).toBe('riswxvjPhbANXCBL/RXAYkN9UW+87dOzJ3knfoHGIG4=');
  });
});

describe('the hosts', () => {
  it('are Samsung’s two, by zone', () => {
    expect(SAMSUNG_DPI_ORIGINS).toStrictEqual({ PRD: 'https://checkoutapi.samsungcheckout.com', DEV: 'https://sbox-checkoutapi.samsungcheckout.com' });
    expect(SAMSUNG_DPI_TIMEOUT_MS).toBe(5000);
    expect(SAMSUNG_LIST_PAGES_MAX).toBe(20);
  });
});

describe('the purchase list', () => {
  it('asks for every item of the household, page 1, with its CheckValue, and finds the invoice', async () => {
    const { send, sent } = script(page('EOF', [invoice('INV-1'), invoice('INV-2', { ItemID: 'LABLO_HOME', ItemTitle: 'Lablo Home', Price: 24.99, AppliedStatus: true })]));
    const client = new SamsungDpiClient(SETUP, { fetch: send });
    expect(await client.findInvoice(HOUSEHOLD, 'AE', 'INV-2')).toStrictEqual({ invoiceId: 'INV-2', itemId: 'LABLO_HOME', cancelled: false, applied: true, price: { amount: '24.99', currency: 'USD' } });
    expect(sent).toStrictEqual([
      {
        url: 'https://checkoutapi.samsungcheckout.com/openapi/invoice/list',
        method: 'POST',
        headers: { 'content-type': 'application/json;charset=UTF-8', accept: 'application/json;charset=UTF-8' },
        body: { AppID: APP_ID, CustomID: HOUSEHOLD, CountryCode: 'AE', ItemType: '2', PageNumber: 1, CheckValue: 'riswxvjPhbANXCBL/RXAYkN9UW+87dOzJ3knfoHGIG4=' },
        redirect: 'error',
        cache: 'no-store',
        signal: true,
      },
    ]);
  });

  it('goes to the staging host in the DEV zone', async () => {
    const { send, sent } = script(page('EOF', []));
    await new SamsungDpiClient({ ...SETUP, zone: 'DEV' }, { fetch: send }).findInvoice(HOUSEHOLD, 'US', 'INV-1');
    expect(sent.map((s) => s.url)).toStrictEqual(['https://sbox-checkoutapi.samsungcheckout.com/openapi/invoice/list']);
  });

  it('reads the next page while Samsung says there is one, and stops at the invoice', async () => {
    const { send, sent } = script(page('hasNext:TRUE', [invoice('INV-1')]), page('hasNext:TRUE', [invoice('INV-2')]), page('hasNext:TRUE', [invoice('INV-3', { CancelStatus: true })]));
    const found = await new SamsungDpiClient(SETUP, { fetch: send }).findInvoice(HOUSEHOLD, 'AE', 'INV-3');
    expect(found).toStrictEqual({ invoiceId: 'INV-3', itemId: 'LABLO_ONE', cancelled: true, applied: false, price: { amount: '12.99', currency: 'USD' } });
    expect(sent.map((s) => (s.body as { PageNumber: number }).PageNumber)).toStrictEqual([1, 2, 3]);
    expect(sent.map((s) => (s.body as { CheckValue: string }).CheckValue)).toStrictEqual([1, 2, 3].map((n) => checkValue(KEY, [APP_ID, HOUSEHOLD, 'AE', '2', n])));
  });

  it('answers none at the last page, and for Samsung’s "Your Invoice Not Found" with no details', async () => {
    const last = script(page('hasNext:TRUE', [invoice('INV-1')]), page('EOF', [invoice('INV-2')]));
    expect(await new SamsungDpiClient(SETUP, { fetch: last.send }).findInvoice(HOUSEHOLD, 'AE', 'INV-9')).toBeNull();
    expect(last.sent).toHaveLength(2);
    const none = script(dpi({ CPStatus: '100000', CPResult: 'Your Invoice Not Found' }));
    expect(await new SamsungDpiClient(SETUP, { fetch: none.send }).findInvoice(HOUSEHOLD, 'AE', 'INV-1')).toBeNull();
    expect(none.sent).toHaveLength(1);
  });

  it('matches the invoice id exactly', async () => {
    const { send } = script(page('EOF', [invoice('INV-10'), invoice('inv-1'), invoice('INV-1 ')]));
    expect(await new SamsungDpiClient(SETUP, { fetch: send }).findInvoice(HOUSEHOLD, 'AE', 'INV-1')).toBeNull();
  });

  it('takes Samsung’s booleans as JSON or as text, and a numeric invoice id', async () => {
    const { send } = script(page('EOF', [invoice('5', { InvoiceID: 5, CancelStatus: 'true', AppliedStatus: 'false' })]));
    expect(await new SamsungDpiClient(SETUP, { fetch: send }).findInvoice(HOUSEHOLD, 'AE', '5')).toStrictEqual({ invoiceId: '5', itemId: 'LABLO_ONE', cancelled: true, applied: false, price: { amount: '12.99', currency: 'USD' } });
  });

  it('reads the price (step 94e4) as a number or as text, and keeps none for a price or currency it can’t read, never failing', async () => {
    const odd: [Record<string, unknown>, unknown][] = [
      [{ Price: '49.99', OrderCurrencyID: 'SAR' }, { amount: '49.99', currency: 'SAR' }],
      [{ Price: 299, OrderCurrencyID: 'EGP' }, { amount: '299.00', currency: 'EGP' }],
      [{ Price: '4.5' }, { amount: '4.50', currency: 'USD' }],
      [{ Price: 12.999 }, null],
      [{ Price: '12,99' }, null],
      [{ Price: -1 }, null],
      [{ Price: 1234567 }, null],
      [{ Price: null }, null],
      [{ Price: undefined }, null],
      [{ OrderCurrencyID: 'usd' }, null],
      [{ OrderCurrencyID: 840 }, null],
      [{ OrderCurrencyID: undefined }, null],
    ];
    for (const [changes, price] of odd) {
      const { send } = script(page('EOF', [invoice('INV-7', changes)]));
      expect(await new SamsungDpiClient(SETUP, { fetch: send }).findInvoice(HOUSEHOLD, 'AE', 'INV-7'), JSON.stringify(changes)).toMatchObject({ invoiceId: 'INV-7', price });
    }
  });

  it(`stops after ${SAMSUNG_LIST_PAGES_MAX} pages: a list that long is refused`, async () => {
    const { send, sent } = script(...Array.from({ length: SAMSUNG_LIST_PAGES_MAX + 1 }, (_, i) => page('hasNext:TRUE', [invoice(`INV-${i}`)])));
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: send }).findInvoice(HOUSEHOLD, 'AE', 'INV-99'))).toBe('SAMSUNG_LIST_TOO_LONG');
    expect(sent).toHaveLength(SAMSUNG_LIST_PAGES_MAX);
  });

  it('gives every invoice of every page to the daily re-read (step 94f6c), the same request each page', async () => {
    const { send, sent } = script(page('hasNext:TRUE', [invoice('INV-1'), invoice('INV-2', { CancelStatus: true })]), page('EOF', [invoice('INV-3', { CancelStatus: 'true' })]));
    const all = await new SamsungDpiClient(SETUP, { fetch: send }).allInvoices(HOUSEHOLD, 'AE');
    expect(all.map((each) => [each.invoiceId, each.cancelled])).toStrictEqual([
      ['INV-1', false],
      ['INV-2', true],
      ['INV-3', true],
    ]);
    expect(sent.map((s) => s.url)).toStrictEqual(['https://checkoutapi.samsungcheckout.com/openapi/invoice/list', 'https://checkoutapi.samsungcheckout.com/openapi/invoice/list']);
    expect(sent.map((s) => s.body)).toStrictEqual([1, 2].map((n) => ({ AppID: APP_ID, CustomID: HOUSEHOLD, CountryCode: 'AE', ItemType: '2', PageNumber: n, CheckValue: checkValue(KEY, [APP_ID, HOUSEHOLD, 'AE', '2', n]) })));
    const none = script(dpi({ CPStatus: '100000', CPResult: 'Your Invoice Not Found' }));
    expect(await new SamsungDpiClient(SETUP, { fetch: none.send }).allInvoices(HOUSEHOLD, 'AE')).toStrictEqual([]);
    const long = script(...Array.from({ length: SAMSUNG_LIST_PAGES_MAX + 1 }, (_, i) => page('hasNext:TRUE', [invoice(`INV-${i}`)])));
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: long.send }).allInvoices(HOUSEHOLD, 'AE'))).toBe('SAMSUNG_LIST_TOO_LONG');
    expect(long.sent).toHaveLength(SAMSUNG_LIST_PAGES_MAX);
    const odd = script(page('EOF', [invoice('INV-1'), { InvoiceID: 'INV-2', ItemID: 'LABLO_ONE', CancelStatus: 'maybe', AppliedStatus: false }]));
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: odd.send }).allInvoices(HOUSEHOLD, 'AE'))).toBe('SAMSUNG_BAD_ANSWER');
  });

  it('refuses a status other than success, naming only its code', async () => {
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: script(dpi({ CPStatus: '400111', CPResult: 'AppID not correct' })).send }).findInvoice(HOUSEHOLD, 'AE', 'I'))).toBe('SAMSUNG_DPI_400111');
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: script(dpi({ CPStatus: 'oops <b>', CPResult: 'x' })).send }).findInvoice(HOUSEHOLD, 'AE', 'I'))).toBe('SAMSUNG_DPI_STATUS');
  });

  it.each([
    ['not JSON', () => new Response('<html>busy</html>', { status: 200 })],
    ['no status', () => dpi({ CPResult: 'EOF', InvoiceDetails: [] })],
    ['details not a list', () => dpi({ CPStatus: '100000', CPResult: 'EOF', InvoiceDetails: { InvoiceID: 'I' } })],
    ['an invoice with no id', () => page('EOF', [{ ItemID: 'LABLO_ONE', CancelStatus: false, AppliedStatus: false }])],
    ['an invoice id that is empty', () => page('EOF', [invoice('')])],
    ['an invoice id that is a fraction', () => page('EOF', [invoice('I', { InvoiceID: 1.5 })])],
    ['an invoice with no item', () => page('EOF', [invoice('I', { ItemID: undefined })])],
    ['a cancel status that is neither', () => page('EOF', [invoice('I', { CancelStatus: 'maybe' })])],
    ['an applied status missing', () => page('EOF', [invoice('I', { AppliedStatus: undefined })])],
    ['an answer that is a list', () => dpi([])],
    ['an answer that is null', () => dpi(null)],
  ])('refuses an answer it can’t read: %s', async (_, answer) => {
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: script(answer).send }).findInvoice(HOUSEHOLD, 'AE', 'I'))).toBe('SAMSUNG_BAD_ANSWER');
  });

  it('refuses an HTTP error, a network failure and a timeout', async () => {
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: script(dpi({}, 503)).send }).findInvoice(HOUSEHOLD, 'AE', 'I'))).toBe('SAMSUNG_HTTP_503');
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: script(new TypeError('fetch failed')).send }).findInvoice(HOUSEHOLD, 'AE', 'I'))).toBe('SAMSUNG_NETWORK');
    const timedOut = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: script(timedOut).send }).findInvoice(HOUSEHOLD, 'AE', 'I'))).toBe('SAMSUNG_TIMEOUT');
  });

  it('waits at most its time limit', async () => {
    const send = ((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'TimeoutError' })));
      })) as typeof fetch;
    const started = Date.now();
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: send, timeoutMs: 50 }).findInvoice(HOUSEHOLD, 'AE', 'I'))).toBe('SAMSUNG_TIMEOUT');
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('verify and apply', () => {
  it.each([
    ['verify', 'https://checkoutapi.samsungcheckout.com/openapi/invoice/verify'],
    ['apply', 'https://checkoutapi.samsungcheckout.com/openapi/invoice/apply'],
  ] as const)('%s posts the four fields, no CheckValue, and takes success', async (call, url) => {
    const { send, sent } = script(dpi({ CPStatus: '100000', CPResult: 'SUCCESS', AppID: APP_ID, InvoiceID: 'INV-1', AppliedTime: '20270110093100' }));
    await new SamsungDpiClient(SETUP, { fetch: send })[call](HOUSEHOLD, 'SA', 'INV-1');
    expect(sent).toStrictEqual([
      {
        url,
        method: 'POST',
        headers: { 'content-type': 'application/json;charset=UTF-8', accept: 'application/json;charset=UTF-8' },
        body: { AppID: APP_ID, InvoiceID: 'INV-1', CustomID: HOUSEHOLD, CountryCode: 'SA' },
        redirect: 'error',
        cache: 'no-store',
        signal: true,
      },
    ]);
  });

  it.each(['verify', 'apply'] as const)('%s refuses anything but success', async (call) => {
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: script(dpi({ CPStatus: '400111', CPResult: 'AppID not correct' })).send })[call](HOUSEHOLD, 'AE', 'I'))).toBe('SAMSUNG_DPI_400111');
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: script(dpi({ CPResult: 'SUCCESS' })).send })[call](HOUSEHOLD, 'AE', 'I'))).toBe('SAMSUNG_BAD_ANSWER');
    expect(await failure(new SamsungDpiClient(SETUP, { fetch: script(dpi({}, 500)).send })[call](HOUSEHOLD, 'AE', 'I'))).toBe('SAMSUNG_HTTP_500');
  });
});

describe('the lists the TV reads itself (step 76a1)', () => {
  // Each CheckValue as Python's hmac makes it: Base64 of HMAC-SHA256 under the key's text.
  it('gives the product list’s CheckValue over the app id and the country, with the zone', () => {
    expect(new SamsungDpiClient(SETUP).productsKey('AE')).toStrictEqual({ appId: APP_ID, zone: 'PRD', checkValue: 'EKJ4LX+kt8WAESj6fycDMV0fVeuOet6S1fVco+/O5sY=' });
    expect(new SamsungDpiClient({ ...SETUP, zone: 'DEV' }).productsKey('US')).toStrictEqual({ appId: APP_ID, zone: 'DEV', checkValue: 'j2aXRFr/GiSLDJ/6t+80bOj+Ttcc0yhwsIYg/5MSGPE=' });
  });

  it('gives the purchase list’s over the app id, the household, the country, every item and the page, as the server’s own list does', () => {
    expect(new SamsungDpiClient(SETUP).purchasesKey(HOUSEHOLD, 'US', 3)).toStrictEqual({ appId: APP_ID, zone: 'PRD', checkValue: 'g5UsaaJkxfggkxMVzB1LCo7Dd5DU7jPL8k3YwNx1SPM=' });
    expect(new SamsungDpiClient(SETUP).purchasesKey(HOUSEHOLD, 'AE', 1).checkValue).toBe('riswxvjPhbANXCBL/RXAYkN9UW+87dOzJ3knfoHGIG4=');
  });

  it('calls nothing: the key only signs here', () => {
    const { send, sent } = script();
    const client = new SamsungDpiClient(SETUP, { fetch: send });
    client.productsKey('AE');
    client.purchasesKey(HOUSEHOLD, 'AE', 1);
    expect(sent).toStrictEqual([]);
  });
});

describe('the env', () => {
  afterEach(() => resetSamsungCheckout());

  const env = { SAMSUNG_DPI_KEY: KEY, SAMSUNG_APP_ID: APP_ID, SAMSUNG_DPI_ZONE: 'PRD' };
  const refusal = (values: Record<string, string | undefined>): string => {
    try {
      samsungSetupFrom(values);
    } catch (error) {
      expect(error).toBeInstanceOf(LicenceSetupError);
      return (error as Error).message;
    }
    throw new Error('not refused');
  };

  it('names the three', () => {
    expect(SAMSUNG_ENV).toStrictEqual(['SAMSUNG_DPI_KEY', 'SAMSUNG_APP_ID', 'SAMSUNG_DPI_ZONE']);
  });

  it('gives the setup when all three are set, in either zone', () => {
    expect(samsungSetupFrom(env)).toStrictEqual(SETUP);
    expect(samsungSetupFrom({ ...env, SAMSUNG_DPI_ZONE: 'DEV' })).toStrictEqual({ ...SETUP, zone: 'DEV' });
    expect(samsungSetupFrom({ ...env, VERCEL: '1', VERCEL_ENV: 'preview', SAMSUNG_DPI_ZONE: 'DEV' })).toStrictEqual({ ...SETUP, zone: 'DEV' });
    expect(samsungSetupFrom({ ...env, VERCEL: '1', VERCEL_ENV: 'production' })).toStrictEqual(SETUP);
  });

  it('is refused unset, naming the variables and step 34', () => {
    expect(refusal({})).toBe('Samsung Checkout needs SAMSUNG_DPI_KEY, SAMSUNG_APP_ID and SAMSUNG_DPI_ZONE (RELAY step 34)');
    expect(refusal({ SAMSUNG_DPI_KEY: '', SAMSUNG_APP_ID: '', SAMSUNG_DPI_ZONE: '' })).toBe('Samsung Checkout needs SAMSUNG_DPI_KEY, SAMSUNG_APP_ID and SAMSUNG_DPI_ZONE (RELAY step 34)');
  });

  it('is refused when some are set, naming the rest', () => {
    expect(refusal({ ...env, SAMSUNG_APP_ID: undefined })).toBe('Samsung Checkout needs SAMSUNG_APP_ID too');
    expect(refusal({ SAMSUNG_DPI_ZONE: 'PRD' })).toBe('Samsung Checkout needs SAMSUNG_DPI_KEY and SAMSUNG_APP_ID too');
  });

  it.each([
    [{ SAMSUNG_DPI_ZONE: 'prd' }, 'SAMSUNG_DPI_ZONE is neither PRD nor DEV'],
    [{ SAMSUNG_DPI_ZONE: 'DUMMY' }, 'SAMSUNG_DPI_ZONE is neither PRD nor DEV'],
    [{ SAMSUNG_DPI_KEY: 'short' }, 'SAMSUNG_DPI_KEY is not a key (8 to 256 printable characters, no spaces)'],
    [{ SAMSUNG_DPI_KEY: 'has a space in it' }, 'SAMSUNG_DPI_KEY is not a key (8 to 256 printable characters, no spaces)'],
    [{ SAMSUNG_DPI_KEY: 'k'.repeat(257) }, 'SAMSUNG_DPI_KEY is not a key (8 to 256 printable characters, no spaces)'],
    [{ SAMSUNG_APP_ID: 'app/../x' }, 'SAMSUNG_APP_ID is not an app id (1 to 64 letters, digits, dots, dashes or underscores)'],
    [{ SAMSUNG_APP_ID: 'a'.repeat(65) }, 'SAMSUNG_APP_ID is not an app id (1 to 64 letters, digits, dots, dashes or underscores)'],
    [{ VERCEL: '1', VERCEL_ENV: 'production', SAMSUNG_DPI_ZONE: 'DEV' }, 'SAMSUNG_DPI_ZONE is DEV on Vercel’s production'],
  ])('refuses a malformed value, naming the variable and never the value: %o', (change, message) => {
    const got = refusal({ ...env, ...change });
    expect(got).toBe(message);
    for (const [name, value] of Object.entries(change)) if (name.startsWith('SAMSUNG_') && value.length > 3) expect(got).not.toContain(value);
  });

  it('accepts the longest key and app id, and trims nothing', () => {
    expect(samsungSetupFrom({ ...env, SAMSUNG_DPI_KEY: 'k'.repeat(256), SAMSUNG_APP_ID: 'a'.repeat(64) })).toStrictEqual({ key: 'k'.repeat(256), appId: 'a'.repeat(64), zone: 'PRD' });
    expect(samsungSetupFrom({ ...env, SAMSUNG_DPI_KEY: '12345678' }).key).toBe('12345678');
  });

  it('gives the process one client, made on first use', () => {
    expect(() => samsungCheckout({})).toThrow(LicenceSetupError);
    const client = samsungCheckout(env);
    expect(client).toBeInstanceOf(SamsungDpiClient);
    expect(samsungCheckout({})).toBe(client);
    resetSamsungCheckout();
    expect(() => samsungCheckout({})).toThrow(LicenceSetupError);
  });
});

describe('the products', () => {
  it('are the same ids at both stores', () => {
    // Step 90b1 (decision 20): the One, the Home and the upgrade; the old pass's and lifetime's ids name nothing now.
    expect(STORE_PRODUCT_IDS).toStrictEqual({ one: 'LABLO_ONE', home: 'LABLO_HOME', upgrade: 'LABLO_HOME_UPGRADE' });
    expect(productOfStoreId('LABLO_ONE')).toBe('one');
    expect(productOfStoreId('LABLO_HOME')).toBe('home');
    expect(productOfStoreId('LABLO_HOME_UPGRADE')).toBe('upgrade');
    for (const other of ['LABLO_PASS_1Y', 'LABLO_LIFETIME', 'lablo_one', 'one', 'home', 'upgrade', 'pass', 'LABLO_HOME_', 'LABLO_UPGRADE', '', 'toString', '__proto__', 'constructor']) expect(productOfStoreId(other)).toBeNull();
  });

  it('keep a store’s reference only as b64url SHA-256 of its text', () => {
    // node:crypto's digest, a second implementation beside @lablo/crypto's.
    expect(storeRefHash('INV-1')).toBe(createHash('sha256').update('INV-1', 'utf8').digest('base64url'));
    expect(storeRefHash('INV-1')).toHaveLength(43);
    expect(storeRefHash('INV-1')).not.toBe(storeRefHash('INV-2'));
  });
});
