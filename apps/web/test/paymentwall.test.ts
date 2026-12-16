import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { LicenceSetupError, requiredEnv } from '../src/server/licence-setup';
import {
  fromPaymentwall,
  paidAtLeast,
  PAYMENTWALL_ENV,
  PAYMENTWALL_FLOOR_USD,
  paymentwallSetup,
  paymentwallSetupFrom,
  PINGBACK_QUERY_MAX_CHARS,
  PAYMENTWALL_WEB_WIDGET,
  PAYMENTWALL_WIDGET_URL,
  paymentwallWidgetUrl,
  pingbackHouseholdId,
  pingbackOrderId,
  pingbackQuery,
  pingbackSignature,
  signedByPaymentwall,
  resetPaymentwallSetup,
  TEST_PAYMENTS_MAX_DAYS,
  testPaymentsOpen,
  widgetSignature,
} from '../src/server/stores/paymentwall';
import type { WidgetOrder } from '../src/server/stores/paymentwall';
import { productOfStoreId } from '../src/server/stores/products';
import { normalEmail } from '../src/subscribe/email';

/**
 * Paymentwall's pingback, the parts that need no database (RELAY step 71c2,
 * Lablo-docs/research/04-store-server-apis.md Part 2): the query it may carry, its source range, its
 * version 3 signature and the env. The signatures were computed by Python's hashlib from a
 * made-up secret (never the SDK's test secret).
 */

const SECRET = 'test-pingback-secret-71c2';
const OTHER = 'another-test-secret-0000';
const params = (fields: Record<string, string>): Map<string, string> => new Map(Object.entries(fields));

/** A pingback's URL with `fields` in order, as Paymentwall's query would carry them. */
const pingbackUrl = (fields: Record<string, string> | string): string =>
  `https://lablo.example/v1/licence/paymentwall?${typeof fields === 'string' ? fields : new URLSearchParams(fields).toString()}`;

const PURCHASE = { uid: 'u1', goodsid: 'LABLO_HOME', slength: '', speriod: '', type: '0', ref: 'b1493096790', sign_version: '3', sig: 'f'.repeat(64) };

describe('the signature (version 3)', () => {
  it('is SHA-256 hex over every parameter but sig, sorted, joined with nothing between, the secret appended', () => {
    // The signature page's own example, at version 3: "goodsid=no1234ref=b1491808025sign_version=3slength=speriod=type=0uid=userid".
    const doc = { uid: 'userid', goodsid: 'no1234', slength: '', speriod: '', type: '0', ref: 'b1491808025', sign_version: '3' };
    expect(pingbackSignature(params(doc), SECRET)).toBe('2f2456dd237f60ece9310304bb984e9e05a80ecaa8172554e917aa5f7e8d3fec');
    expect(pingbackSignature(params(doc), OTHER)).toBe('4bd19c8de392f1b7d60362668e4bd73a2079e168804c2a74a6bbc20beba7cb35');
    // sig is left out, wherever it stands.
    expect(pingbackSignature(params({ sig: 'x', ...doc }), SECRET)).toBe('2f2456dd237f60ece9310304bb984e9e05a80ecaa8172554e917aa5f7e8d3fec');
    expect(pingbackSignature(params({ ...doc, sig: 'y' }), SECRET)).toBe('2f2456dd237f60ece9310304bb984e9e05a80ecaa8172554e917aa5f7e8d3fec');
  });

  it('signs is_test, reason and a custom parameter too', () => {
    // Python's hashlib over the same sorted fields (step 90b1: the One's id).
    const refund = { uid: 'H'.repeat(43), goodsid: 'LABLO_ONE', slength: '', speriod: '', type: '2', ref: 'b123', is_test: '1', reason: '9', REVENUE: '9.99', sign_version: '3' };
    expect(pingbackSignature(params(refund), SECRET)).toBe('cb9c291fb7e61bcfa9a8fbd786a1f680fb5399897a937112a1c6266d9a48ee1e');
    expect(pingbackSignature(params(refund), OTHER)).toBe('c426cbda50552fc11f0f457dc8aafea4285325a0796f4f99308053c6315ca78c');
  });

  it('sorts by byte order (capitals, the underscore, small letters) and signs the values’ UTF-8', () => {
    const arabic = String.fromCharCode(0x644, 0x627, 0x628, 0x644, 0x648);
    const order = { a_b: '1', ab: '2', B: '3', a: 'x y+z', uid: arabic, sign_version: '3' };
    expect(pingbackSignature(params(order), SECRET)).toBe('9750da26425cf9b4030f911a2e90b1558d837927ac2605d76bafe8b4840c351e');
    expect(pingbackSignature(params(order), OTHER)).toBe('604a7c4255ae4af5d6f94a0254915da6babcf483adf0957b9052e18f0d91278e');
  });

  it('holds only for the exact signature', () => {
    const fields = { ...PURCHASE };
    delete (fields as Partial<typeof fields>).sig;
    const sig = pingbackSignature(params(fields), SECRET);
    expect(signedByPaymentwall(params({ ...fields, sig }), SECRET)).toBe(true);
    expect(signedByPaymentwall(params({ ...fields, sig }), OTHER)).toBe(false);
    expect(signedByPaymentwall(params({ ...fields, sig: sig.toUpperCase() }), SECRET)).toBe(false);
    expect(signedByPaymentwall(params({ ...fields, sig: sig.slice(1) }), SECRET)).toBe(false);
    expect(signedByPaymentwall(params({ ...fields, sig: `${sig}0` }), SECRET)).toBe(false);
    expect(signedByPaymentwall(params({ ...fields, sig: `${sig.slice(0, 63)}${sig.endsWith('0') ? '1' : '0'}` }), SECRET)).toBe(false);
    // As long in characters, longer in bytes: refused, not thrown.
    expect(signedByPaymentwall(params({ ...fields, sig: 'é'.repeat(64) }), SECRET)).toBe(false);
    expect(signedByPaymentwall(params({ ...fields }), SECRET)).toBe(false);
    expect(signedByPaymentwall(params({ ...fields, sig: '' }), SECRET)).toBe(false);
    // A value changed, a parameter added or taken away.
    expect(signedByPaymentwall(params({ ...fields, goodsid: 'LABLO_ONE', sig }), SECRET)).toBe(false);
    expect(signedByPaymentwall(params({ ...fields, is_test: '1', sig }), SECRET)).toBe(false);
    const fewer = { ...fields, sig };
    delete (fewer as Partial<typeof fewer>).slength;
    expect(signedByPaymentwall(params(fewer), SECRET)).toBe(false);
  });
});

describe('the query', () => {
  const read = (fields: Record<string, string> | string) => pingbackQuery(pingbackUrl(fields));

  it('gives every parameter, decoded as PHP’s $_GET decodes them', () => {
    const got = read('uid=u%2B1&goodsid=LABLO_HOME&slength=&speriod=&type=0&ref=b%201+2&sign_version=3&sig=abc&REVENUE=9.99');
    expect(got.ok && [...got.params]).toStrictEqual([
      ['uid', 'u+1'],
      ['goodsid', 'LABLO_HOME'],
      ['slength', ''],
      ['speriod', ''],
      ['type', '0'],
      ['ref', 'b 1 2'],
      ['sign_version', '3'],
      ['sig', 'abc'],
      ['REVENUE', '9.99'],
    ]);
  });

  it('needs uid, goodsid, type, ref and sig', () => {
    expect(read(PURCHASE).ok).toBe(true);
    for (const name of ['uid', 'goodsid', 'type', 'ref', 'sig']) {
      const fields: Record<string, string> = { ...PURCHASE };
      delete fields[name];
      expect(read(fields), name).toStrictEqual({ ok: false, why: 'query' });
    }
    // An empty uid or goodsid is read (an unknown household or product); slength and speriod may be absent.
    expect(read({ ...PURCHASE, uid: '', goodsid: '' }).ok).toBe(true);
    const { slength: _l, speriod: _p, ...short } = PURCHASE;
    expect(read(short).ok).toBe(true);
  });

  it('takes a type of 1 to 3 digits and a ref of 1 to 256 characters', () => {
    for (const type of ['0', '2', '12', '220']) expect(read({ ...PURCHASE, type }).ok, type).toBe(true);
    for (const type of ['', '1000', 'x', '-1', ' 0', '0x1', '1.0']) expect(read({ ...PURCHASE, type }), type).toStrictEqual({ ok: false, why: 'query' });
    expect(read({ ...PURCHASE, ref: 'r'.repeat(256) }).ok).toBe(true);
    expect(read({ ...PURCHASE, ref: 'r' }).ok).toBe(true);
    expect(read({ ...PURCHASE, ref: 'r'.repeat(257) })).toStrictEqual({ ok: false, why: 'query' });
    expect(read({ ...PURCHASE, ref: '' })).toStrictEqual({ ok: false, why: 'query' });
  });

  it('takes version 3 only', () => {
    for (const version of ['2', '1', '', '03', '3 ']) expect(read({ ...PURCHASE, sign_version: version }), version).toStrictEqual({ ok: false, why: 'version' });
    const { sign_version: _v, ...unversioned } = PURCHASE;
    expect(read(unversioned)).toStrictEqual({ ok: false, why: 'version' });
  });

  it('takes plain names only, each once, so its sort is Paymentwall’s', () => {
    const base = new URLSearchParams(PURCHASE).toString();
    for (const extra of ['a.b=1', 'a%5Bb%5D=1', 'a[b]=1', '9=1', '_a=1', 'a-b=1', 'a%20b=1', '=1', `${'n'.repeat(65)}=1`, 'uid=u2', 'sig=x'])
      expect(read(`${base}&${extra}`), extra).toStrictEqual({ ok: false, why: 'query' });
    for (const extra of ['A=1', 'a9=1', 'a_=1', `${'n'.repeat(64)}=1`, 'is_test=1']) expect(read(`${base}&${extra}`).ok, extra).toBe(true);
    // Empty pieces between the ampersands are no parameters.
    expect(read(`${base}&&`).ok).toBe(true);
  });

  it(`refuses a query over ${PINGBACK_QUERY_MAX_CHARS} characters`, () => {
    expect(PINGBACK_QUERY_MAX_CHARS).toBe(4096);
    const base = new URLSearchParams(PURCHASE).toString();
    const pad = (total: number) => `${base}&pad=${'p'.repeat(total - base.length - 5)}`;
    expect(pad(4096)).toHaveLength(4096);
    expect(read(pad(4096)).ok).toBe(true);
    expect(read(pad(4097))).toStrictEqual({ ok: false, why: 'size' });
  });

  it('refuses no query at all', () => {
    expect(pingbackQuery('https://lablo.example/v1/licence/paymentwall')).toStrictEqual({ ok: false, why: 'query' });
    expect(pingbackQuery('https://lablo.example/v1/licence/paymentwall?')).toStrictEqual({ ok: false, why: 'query' });
  });
});

describe('the source', () => {
  it('is Paymentwall’s range, 216.127.71.0/24', () => {
    for (const address of ['216.127.71.0', '216.127.71.1', '216.127.71.9', '216.127.71.10', '216.127.71.99', '216.127.71.100', '216.127.71.199', '216.127.71.200', '216.127.71.249', '216.127.71.250', '216.127.71.255', '::ffff:216.127.71.12', '::FFFF:216.127.71.12'])
      expect(fromPaymentwall(address), address).toBe(true);
    for (const address of [
      '216.127.71.256',
      '216.127.71.300',
      '216.127.71.01',
      '216.127.71.',
      '216.127.72.1',
      '216.127.7.1',
      '216.127.710.1',
      '116.127.71.1',
      '2216.127.71.1',
      '216.127.71.1 ',
      '216a127b71c1',
      '216.127.71.1.5',
      '174.36.92.186',
      '::1',
      '127.0.0.1',
      'unknown',
      '',
    ])
      expect(fromPaymentwall(address), address).toBe(false);
  });
});

describe('the env', () => {
  afterEach(() => resetPaymentwallSetup());

  const env = { PAYMENTWALL_PROJECT_KEY: 'test-project-key-71c2', PAYMENTWALL_SECRET_KEY: SECRET };
  const refusal = (values: Record<string, string | undefined>): string => {
    try {
      paymentwallSetupFrom(values);
    } catch (error) {
      expect(error).toBeInstanceOf(LicenceSetupError);
      return (error as Error).message;
    }
    throw new Error('not refused');
  };

  it('names the two', () => {
    expect(PAYMENTWALL_ENV).toStrictEqual(['PAYMENTWALL_PROJECT_KEY', 'PAYMENTWALL_SECRET_KEY']);
  });

  it('gives the setup when both are set', () => {
    expect(paymentwallSetupFrom(env)).toStrictEqual({ projectKey: 'test-project-key-71c2', secretKey: SECRET });
    expect(paymentwallSetupFrom({ ...env, PAYMENTWALL_SECRET_KEY: 's'.repeat(256), PAYMENTWALL_PROJECT_KEY: '12345678' })).toStrictEqual({ projectKey: '12345678', secretKey: 's'.repeat(256) });
  });

  it('is refused unset, naming the variables and step 34', () => {
    expect(refusal({})).toBe('Paymentwall needs PAYMENTWALL_PROJECT_KEY and PAYMENTWALL_SECRET_KEY (RELAY step 34)');
    expect(refusal({ PAYMENTWALL_PROJECT_KEY: '', PAYMENTWALL_SECRET_KEY: '' })).toBe('Paymentwall needs PAYMENTWALL_PROJECT_KEY and PAYMENTWALL_SECRET_KEY (RELAY step 34)');
  });

  it('is refused when one is set, naming the other', () => {
    expect(refusal({ ...env, PAYMENTWALL_SECRET_KEY: undefined })).toBe('Paymentwall needs PAYMENTWALL_SECRET_KEY too');
    expect(refusal({ ...env, PAYMENTWALL_PROJECT_KEY: '' })).toBe('Paymentwall needs PAYMENTWALL_PROJECT_KEY too');
  });

  it.each([
    [{ PAYMENTWALL_PROJECT_KEY: 'short' }, 'PAYMENTWALL_PROJECT_KEY is not a key (8 to 256 printable characters, no spaces)'],
    [{ PAYMENTWALL_PROJECT_KEY: 'has a space' }, 'PAYMENTWALL_PROJECT_KEY is not a key (8 to 256 printable characters, no spaces)'],
    [{ PAYMENTWALL_SECRET_KEY: 'seven77' }, 'PAYMENTWALL_SECRET_KEY is not a key (8 to 256 printable characters, no spaces)'],
    [{ PAYMENTWALL_SECRET_KEY: 's'.repeat(257) }, 'PAYMENTWALL_SECRET_KEY is not a key (8 to 256 printable characters, no spaces)'],
    [{ PAYMENTWALL_SECRET_KEY: 'tab\there-key' }, 'PAYMENTWALL_SECRET_KEY is not a key (8 to 256 printable characters, no spaces)'],
    [{ PAYMENTWALL_SECRET_KEY: ' leading-space' }, 'PAYMENTWALL_SECRET_KEY is not a key (8 to 256 printable characters, no spaces)'],
  ])('refuses a malformed value, naming the variable and never the value: %o', (change, message) => {
    const got = refusal({ ...env, ...change });
    expect(got).toBe(message);
    for (const value of Object.values(change)) expect(got).not.toContain(value);
  });

  it('gives the process one setup, made on first use', () => {
    expect(() => paymentwallSetup({})).toThrow(LicenceSetupError);
    const setup = paymentwallSetup(env);
    expect(paymentwallSetup({})).toBe(setup);
    resetPaymentwallSetup();
    expect(() => paymentwallSetup({})).toThrow(LicenceSetupError);
  });
});

describe('when a test purchase counts on Vercel (PAYMENTWALL_TEST_UNTIL, step 98c1)', () => {
  const NINE = Date.UTC(2026, 11, 16, 9, 0, 0);

  it('through the day it names, in UTC', () => {
    expect(testPaymentsOpen('2026-12-16', NINE)).toBe(true);
    expect(testPaymentsOpen('2026-12-16', Date.UTC(2026, 11, 17) - 1)).toBe(true);
    expect(testPaymentsOpen('2026-12-16', Date.UTC(2026, 11, 17))).toBe(false);
    expect(testPaymentsOpen('2026-12-15', NINE)).toBe(false);
  });

  it('for a day at most 14 ahead: a later one is a mistake, so nothing is open', () => {
    expect(TEST_PAYMENTS_MAX_DAYS).toBe(14);
    const day = (ahead: number): string => new Date(NINE + ahead * 86_400_000).toISOString().slice(0, 10);
    expect(day(14)).toBe('2026-12-30');
    for (const at of [Date.UTC(2026, 11, 16), NINE, Date.UTC(2026, 11, 17) - 1]) {
      expect(testPaymentsOpen(day(14), at), String(at)).toBe(true);
      expect(testPaymentsOpen(day(15), at), String(at)).toBe(false);
    }
    expect(testPaymentsOpen('2027-12-16', NINE)).toBe(false);
  });

  it('never while it is unset or not a day', () => {
    for (const until of [undefined, '', '1', 'true', 'yes', '2026-12', '2026-12-16T23:59:59Z', ' 2026-12-16', '2026-12-16 ', '16-12-2026', '2026-13-16', '2026-12-32']) expect(testPaymentsOpen(until, NINE), String(until)).toBe(false);
  });
});

describe('a store’s env (requiredEnv, both stores)', () => {
  const who = 'A store';
  it('gives the values when all are set', () => {
    expect(requiredEnv({ A: '1', B: '2', C: '' }, ['A', 'B'], who)).toStrictEqual({ A: '1', B: '2' });
  });
  it('names them all and step 34 when none is set, and the rest when some are', () => {
    expect(() => requiredEnv({}, ['A'], who)).toThrow('A store needs A (RELAY step 34)');
    expect(() => requiredEnv({}, ['A', 'B'], who)).toThrow('A store needs A and B (RELAY step 34)');
    expect(() => requiredEnv({ B: '' }, ['A', 'B', 'C'], who)).toThrow('A store needs A, B and C (RELAY step 34)');
    expect(() => requiredEnv({ B: '2' }, ['A', 'B', 'C'], who)).toThrow('A store needs A and C too');
    expect(() => requiredEnv({ A: '1', B: '2' }, ['A', 'B', 'C'], who)).toThrow('A store needs C too');
  });
});

describe('the uid (step 75a1)', () => {
  // Paymentwall's Smart TV SDK takes an "Alphanumeric, up to 64 characters long" user id, so the
  // LG sends the household id's 32 bytes as 64 lowercase hex characters.
  it('maps 64 lowercase hex characters to the household id their bytes spell', () => {
    expect(pingbackHouseholdId('000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f')).toBe('AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8');
    expect(pingbackHouseholdId('fffcf9f6f3f0edeae7e4e1dedbd8d5d2cfccc9c6c3c0bdbab7b4b1aeaba8a5a2')).toBe('__z59vPw7ern5OHe29jV0s_MycbDwL26t7SxrquopaI');
  });

  it('leaves anything else as it is: a household id, capitals, 63 or 65 characters, other letters', () => {
    for (const uid of [
      'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8',
      '000102030405060708090A0B0C0D0E0F101112131415161718191A1B1C1D1E1F',
      '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1',
      '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f0',
      '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1g',
      '',
    ])
      expect(pingbackHouseholdId(uid), uid).toBe(uid);
  });
});

describe('the price (step 75a1)', () => {
  it('has a floor in US dollars per product, far below a real price', () => {
    // Step 90b1 (decision 20): under the lowest local price of each (Egypt's, about US$6, 10 and 4).
    expect(PAYMENTWALL_FLOOR_USD).toStrictEqual({ one: 3, home: 5, upgrade: 2 });
  });

  it('takes a payment in dollars and cents at the floor or above', () => {
    for (const paid of ['5', '5.00', '5.000001', '5.1', '19.99', '1000000', '9999999.999999']) expect(paidAtLeast(paid, 5), paid).toBe(true);
    expect(paidAtLeast('3', PAYMENTWALL_FLOOR_USD.one)).toBe(true);
    expect(paidAtLeast('2', PAYMENTWALL_FLOOR_USD.upgrade)).toBe(true);
    expect(paidAtLeast('12.99', PAYMENTWALL_FLOOR_USD.one)).toBe(true);
    expect(paidAtLeast('24.99', PAYMENTWALL_FLOOR_USD.home)).toBe(true);
  });

  it('refuses one under the floor, none, or one that is not a plain amount', () => {
    for (const paid of ['4.99', '4.999999', '0', '0.30']) expect(paidAtLeast(paid, 5), paid).toBe(false);
    expect(paidAtLeast('2.99', PAYMENTWALL_FLOOR_USD.one)).toBe(false);
    expect(paidAtLeast('1.99', PAYMENTWALL_FLOOR_USD.upgrade)).toBe(false);
    for (const paid of [undefined, '', 'abc', '-50', '+50', '1e3', '49,99', ' 49.99', '49.99 ', '.5', '5.', '0x20', '49.9999999', '10000000', 'Infinity', 'NaN']) expect(paidAtLeast(paid, 5), String(paid)).toBe(false);
  });
});

describe('the order’s uid (step 78w2)', () => {
  it('is an order’s: o and 32 lowercase hex characters', () => {
    expect(pingbackOrderId('o0123456789abcdef0123456789abcdef')).toBe('o0123456789abcdef0123456789abcdef');
    expect(pingbackOrderId(`o${'f'.repeat(32)}`)).toBe(`o${'f'.repeat(32)}`);
  });

  it('is no order’s for a household’s uid, capitals, another letter first, 31 or 33 hex characters, or other letters', () => {
    for (const uid of [
      'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8',
      '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f',
      'o0123456789ABCDEF0123456789abcdef',
      'O0123456789abcdef0123456789abcdef',
      'p0123456789abcdef0123456789abcdef',
      'o0123456789abcdef0123456789abcde',
      'o0123456789abcdef0123456789abcdef0',
      'o0123456789abcdef0123456789abcdeg',
      ' o0123456789abcdef0123456789abcdef',
      'o',
      '',
    ])
      expect(pingbackOrderId(uid), uid).toBeNull();
  });
});

describe('the web widget’s URL (step 78w2)', () => {
  const SETUP = { projectKey: 'test-project-key-71c2', secretKey: SECRET };
  const UID = 'o0123456789abcdef0123456789abcdef';
  const AT = Date.UTC(2026, 11, 3, 9, 0, 0);
  // Step 90b1 (decision 20): a Home at the default price, and a One in Saudi riyals; the signatures are Python's hashlib's.
  const ORDER: WidgetOrder = { uid: UID, productId: 'LABLO_HOME', name: 'Lablo: Home, for up to 5 TVs', amount: '24.99', currency: 'USD', lang: 'en', at: AT, successUrl: `https://lablo.example/buy?order=${UID}` };
  // «لابلو: ترخيص لتلفزيون واحد», built from its code points.
  const AR_NAME = String.fromCharCode(0x644, 0x627, 0x628, 0x644, 0x648, 0x3a, 0x20, 0x62a, 0x631, 0x62e, 0x64a, 0x635, 0x20, 0x644, 0x62a, 0x644, 0x641, 0x632, 0x64a, 0x648, 0x646, 0x20, 0x648, 0x627, 0x62d, 0x62f);
  const AR: WidgetOrder = { ...ORDER, productId: 'LABLO_ONE', name: AR_NAME, amount: '49.00', currency: 'SAR', lang: 'ar' };

  /** The URL's parameters, decoded as Paymentwall's PHP decodes them. */
  const paramsOf = (url: string): Map<string, string> => new Map(new URL(url).searchParams);

  it('is Paymentwall’s widget call, with the order’s every field and, with no address given, no email or other buyer field', () => {
    const url = new URL(paymentwallWidgetUrl(SETUP, ORDER));
    expect(`${url.origin}${url.pathname}`).toBe(PAYMENTWALL_WIDGET_URL);
    expect(PAYMENTWALL_WIDGET_URL).toBe('https://api.paymentwall.com/api/subscription');
    expect(PAYMENTWALL_WEB_WIDGET).toBe('pw');
    expect(Object.fromEntries(paramsOf(url.href))).toStrictEqual({
      key: 'test-project-key-71c2',
      uid: UID,
      widget: 'pw',
      ps: 'all',
      ag_external_id: 'LABLO_HOME',
      ag_name: 'Lablo: Home, for up to 5 TVs',
      ag_type: 'fixed',
      amount: '24.99',
      currencyCode: 'USD',
      lang: 'en',
      'history[registration_date]': '1796288400',
      ts: '1796288400',
      success_url: `https://lablo.example/buy?order=${UID}`,
      sign_version: '3',
      sign: '6d77065137801cb8a6d02fa80b59446ba695396da40f6cb7ef28d0eebeca9f9c',
    });
    // The secret never travels.
    expect(url.href).not.toContain(SECRET);
  });

  it('is signed as Python’s hashlib signs it: every parameter sorted, joined, the secret appended, SHA-256', () => {
    const params = paramsOf(paymentwallWidgetUrl(SETUP, ORDER));
    params.delete('sign');
    expect(widgetSignature(params, SECRET)).toBe('6d77065137801cb8a6d02fa80b59446ba695396da40f6cb7ef28d0eebeca9f9c');
    expect(widgetSignature(params, OTHER)).toBe('d324f71ecbb7a32f4c368cc4de78b93b419f712f1b1dba7c3a8b6221ea53a243');
    expect(paramsOf(paymentwallWidgetUrl({ ...SETUP, secretKey: OTHER }, ORDER)).get('sign')).toBe('d324f71ecbb7a32f4c368cc4de78b93b419f712f1b1dba7c3a8b6221ea53a243');
  });

  // Step 87b1 (decision 16): the address a buyer gave for the code mail, and nothing else about them.
  it('carries the buyer’s email when they gave one, signed with the rest; null or absent adds nothing', () => {
    const params = paramsOf(paymentwallWidgetUrl(SETUP, { ...ORDER, email: 'buyer@example.com' }));
    expect(params.get('email')).toBe('buyer@example.com');
    // Python's hashlib over the same sorted fields (the control without the address is the pinned 6d770651… above).
    expect(params.get('sign')).toBe('fe9eedddf07e54eb4e21f8e648b07e512b7c4d080b5feecdb0040e5e47a9d53e');
    const without = paramsOf(paymentwallWidgetUrl(SETUP, ORDER));
    expect([...params.keys()].filter((name) => !without.has(name))).toStrictEqual(['email']);
    for (const email of [null, undefined]) expect(paramsOf(paymentwallWidgetUrl(SETUP, { ...ORDER, email }))).toStrictEqual(without);
  });

  // Step 98c1: a widget call and a pingback are signed alike with one secret, and a buyer chooses the address.
  it('signs no text that could be a pingback’s, whatever address the buyer gives', () => {
    /** The text under the signature, proved by the signature itself. */
    const signedText = (order: WidgetOrder): string => {
      const params = paramsOf(paymentwallWidgetUrl(SETUP, order));
      const sign = params.get('sign');
      params.delete('sign');
      const text = [...params.keys()].sort().map((name) => `${name}=${params.get(name)!}`).join('');
      expect(createHash('sha256').update(text + SECRET, 'utf8').digest('hex')).toBe(sign);
      return text;
    };
    /** A product of ours named as a pingback names it. */
    const namesProduct = (text: string): boolean => [...text.matchAll(/goodsid=/g)].some((found) => ['LABLO_ONE', 'LABLO_HOME', 'LABLO_HOME_UPGRADE'].some((id) => text.startsWith(id, found.index + found[0].length)));
    for (const id of ['LABLO_ONE', 'LABLO_HOME', 'LABLO_HOME_UPGRADE']) expect(productOfStoreId(id), id).not.toBeNull();

    const crafted = 'x=1goodsid=LABLO_HOMEref=b1sign_version=3type=2uid=u@example.com';
    const taken = ['buyer@example.com', crafted, crafted.replace('x=1', ''), 'goodsid=LABLO_ONE@example.com'].map((address) => normalEmail(address));
    for (const email of taken) {
      expect(email).not.toBeNull();
      const text = signedText({ ...ORDER, email });
      // A pingback's names sort too, and what was paid comes before this first one: a purchase can't be read out of it.
      expect(text.startsWith('ag_external_id=')).toBe(true);
      expect(['ag_external_id', 'REVENUE_PAYMENT'].sort()[0]).toBe('REVENUE_PAYMENT');
      // Nor a refund: the address is kept in lower case, and no product's id is.
      expect(namesProduct(text), email!).toBe(false);
    }
    // The control: the same address as typed, in capitals, would name a product.
    expect(namesProduct(signedText({ ...ORDER, email: crafted }))).toBe(true);
  });

  it('signs an Arabic name’s UTF-8, a One and another currency', () => {
    const params = paramsOf(paymentwallWidgetUrl(SETUP, AR));
    expect(params.get('ag_name')).toBe(AR_NAME);
    expect(params.get('ag_external_id')).toBe('LABLO_ONE');
    expect(params.get('lang')).toBe('ar');
    expect(params.get('sign')).toBe('fbd2e327921bb10063becd7f4b52b5ce8235ecd92abc4ebbbc86364f8c91f762');
    expect(paramsOf(paymentwallWidgetUrl({ ...SETUP, secretKey: OTHER }, AR)).get('sign')).toBe('64fb1b363084c9939bc10f64a6bebe2795b9b033921661b980cf09317fe9c135');
  });

  it('counts its time in whole seconds', () => {
    const params = paramsOf(paymentwallWidgetUrl(SETUP, { ...ORDER, at: AT + 999 }));
    expect(params.get('ts')).toBe('1796288400');
    expect(params.get('history[registration_date]')).toBe('1796288400');
    expect(paramsOf(paymentwallWidgetUrl(SETUP, { ...ORDER, at: AT + 1000 })).get('ts')).toBe('1796288401');
  });

  it('signs sign_version too, so the pingback rule and the widget rule differ only in sig', () => {
    const params = new Map([['b', '2'], ['a', '1'], ['sig', 'x']]);
    // The widget signs every parameter it sends; the pingback leaves out sig.
    expect(widgetSignature(params, SECRET)).not.toBe(pingbackSignature(params, SECRET));
    params.delete('sig');
    expect(widgetSignature(params, SECRET)).toBe(pingbackSignature(params, SECRET));
  });
});
