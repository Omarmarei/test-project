import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mail } from '../src/server/mail';
import { createMailSetup, isMemorySender, MAIL_ENV, mailOffered, MemoryMailSender } from '../src/server/mail';
import type { QuotaWatch } from '../src/server/mail-meter';
import { MailMeter, warningText } from '../src/server/mail-meter';
import type { ResendOptions, ResendSetup } from '../src/server/resend-sender';
import { resetServices } from '../src/server/services';
import { MailRefusal, quotaFrom, RESEND_ORIGIN, RESEND_RETRY_DEFAULT_MS, RESEND_RETRY_MAX_MS, RESEND_SPACING_MS, RESEND_TIMEOUT_MS, ResendMailSender, resendSetupFrom } from '../src/server/resend-sender';

/**
 * The Resend sender (decision 17, RELAY step 88a), against a fake `fetch` only: nothing here
 * reaches Resend. Its request, how each answer maps to a refusal's code, the retry after a rate
 * refusal, the spacing between calls, and the env that chooses it on Vercel.
 */

const KEY = 're_FAKE_key_for_the_tests_88a';
const SETUP: ResendSetup = { key: KEY, from: 'Lablo <hello@mail.lablo.example>', replyTo: 'info@lablo.example' };
const BUYER = 'buyer@example.com';
const MAIL: Mail = {
  to: BUYER,
  subject: 'Your Lablo code',
  text: 'Your code is ABCD EFGH JKLM. Keep it safe.',
  headers: { 'List-Unsubscribe': '<https://lablo.example/buy/stop?t=made-up>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
};

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

let calls: Call[];
let clock: number;
let sleeps: number[];
let warned: string[];

/** A fake `fetch` that answers each call with the next of `answers` (the last one again once they run out). */
function answering(...answers: (() => Response | Promise<Response>)[]): typeof fetch {
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)]!;
    return Promise.resolve(answer());
  }) as typeof fetch;
}

const taken = (): Response => new Response(JSON.stringify({ id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' }), { status: 200, headers: { 'content-type': 'application/json' } });
/** Resend's refusal: its `message` quotes the address on purpose, so a test sees it never gets out. */
const refusal =
  (status: number, name: unknown, headers: Record<string, string> = {}): (() => Response) =>
  () =>
    new Response(JSON.stringify({ statusCode: status, message: `Refused for ${BUYER}: Your Lablo code`, name }), { status, headers: { 'content-type': 'application/json', ...headers } });

function sender(post: typeof fetch, options: ResendOptions = {}, setup: ResendSetup = SETUP): ResendMailSender {
  return new ResendMailSender(setup, {
    fetch: post,
    now: () => clock,
    sleep: (ms) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
    ...options,
  });
}

/** What `send` rejected with. */
async function refused(promise: Promise<void>): Promise<MailRefusal> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(MailRefusal);
  return error as MailRefusal;
}

beforeEach(() => {
  calls = [];
  clock = 1_000_000;
  sleeps = [];
  warned = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      warned.push(`${method}: ${args.map(String).join(' ')}`);
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the request', () => {
  it('is one POST to https://api.resend.com/emails with the key, JSON and a User-Agent, the mail as given', async () => {
    await sender(answering(taken)).send(MAIL);
    expect(calls).toHaveLength(1);
    const [{ url, init }] = calls as [Call];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers).toStrictEqual({ authorization: `Bearer ${KEY}`, 'content-type': 'application/json', 'user-agent': 'lablo-web' });
    expect(init.body).toBe(
      JSON.stringify({
        from: 'Lablo <hello@mail.lablo.example>',
        to: [BUYER],
        reply_to: 'info@lablo.example',
        subject: 'Your Lablo code',
        text: 'Your code is ABCD EFGH JKLM. Keep it safe.',
        headers: { 'List-Unsubscribe': '<https://lablo.example/buy/stop?t=made-up>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      }),
    );
    expect(init.redirect).toBe('error');
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(warned).toStrictEqual([]);
  });

  it('leaves reply_to out when none is set, and keeps a mail’s words byte for byte', async () => {
    const mail: Mail = { to: 'viewer@example.com', subject: 'رمز Lablo', text: 'Line one\nLine two', headers: {} };
    await sender(answering(taken), {}, { ...SETUP, replyTo: null }).send(mail);
    expect(calls[0]!.init.body).toBe(`{"from":"Lablo <hello@mail.lablo.example>","to":["viewer@example.com"],"subject":"رمز Lablo","text":${JSON.stringify(mail.text)},"headers":{}}`);
  });

  it('reads the answer to its end, so the connection goes back to the pool', async () => {
    const answer = taken();
    await sender(answering(() => answer)).send(MAIL);
    expect(answer.bodyUsed).toBe(true);
  });

  it('waits at most 10 s for an answer', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await sender(answering(taken)).send(MAIL);
    expect(RESEND_TIMEOUT_MS).toBe(10_000);
    expect(timeout.mock.calls).toStrictEqual([[RESEND_TIMEOUT_MS]]);
  });
});

describe('a refusal', () => {
  it.each([
    [429, 'daily_quota_exceeded', 'MAIL_QUOTA'],
    [429, 'monthly_quota_exceeded', 'MAIL_QUOTA'],
    [400, 'validation_error', 'MAIL_REFUSED'],
    [401, 'missing_api_key', 'MAIL_REFUSED'],
    [403, 'validation_error', 'MAIL_REFUSED'],
    [403, 'daily_quota_exceeded', 'MAIL_REFUSED'],
    [404, 'not_found', 'MAIL_REFUSED'],
    [409, 'invalid_idempotent_request', 'MAIL_REFUSED'],
    [422, 'invalid_parameter', 'MAIL_REFUSED'],
    [499, 'something_new', 'MAIL_REFUSED'],
    [500, 'application_error', 'MAIL_DOWN'],
    [503, 'service_unavailable', 'MAIL_DOWN'],
    [302, 'found', 'MAIL_DOWN'],
  ] as const)('%i %s is %s, tried once, named by its status and error name only', async (status, name, code) => {
    const error = await refused(sender(answering(refusal(status, name))).send(MAIL));
    expect([error.code, error.message]).toStrictEqual([code, `${code} (${status} ${name})`]);
    expect(calls).toHaveLength(1);
    expect(sleeps).toStrictEqual([]);
    expect(warned).toStrictEqual([`warn: mail: Resend refused a mail: ${code} (${status} ${name})`]);
  });

  it('names the status alone when the body is not Resend’s, or its name could carry anything', async () => {
    for (const body of ['<html>Bad gateway</html>', JSON.stringify({ name: `Refused ${BUYER}` }), JSON.stringify({ name: 42 }), JSON.stringify(['x']), 'null']) {
      calls = [];
      const post = answering(() => new Response(body, { status: 502 }));
      expect((await refused(sender(post).send(MAIL))).message, body).toBe('MAIL_DOWN (502)');
    }
  });

  it('never shows the key, the address, the subject, the text or Resend’s own message', async () => {
    const errors: string[] = [];
    for (const [status, name] of [
      [429, 'daily_quota_exceeded'],
      [429, 'rate_limit_exceeded'],
      [401, 'validation_error'],
      [500, 'application_error'],
    ] as const) {
      const error = await refused(sender(answering(refusal(status, name))).send(MAIL));
      errors.push(error.message, String(error.stack));
    }
    const shown = [...errors, ...warned].join('\n');
    for (const secret of [KEY, 'FAKE_key', BUYER, MAIL.subject, MAIL.text, 'Refused for']) expect(shown).not.toContain(secret);
  });

  it('is MAIL_DOWN when the network fails, or no answer comes within the time limit', async () => {
    const broken = (() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch;
    expect((await refused(sender(broken).send(MAIL))).message).toBe('MAIL_DOWN (RESEND_NETWORK)');
    const silent = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason));
      })) as typeof fetch;
    expect((await refused(sender(silent, { timeoutMs: 20 }).send(MAIL))).message).toBe('MAIL_DOWN (RESEND_TIMEOUT)');
    expect(warned).toStrictEqual(['warn: mail: Resend refused a mail: MAIL_DOWN (RESEND_NETWORK)', 'warn: mail: Resend refused a mail: MAIL_DOWN (RESEND_TIMEOUT)']);
  });
});

describe('a rate refusal', () => {
  it('is tried once more after its retry-after, and the mail goes', async () => {
    await sender(answering(refusal(429, 'rate_limit_exceeded', { 'retry-after': '2' }), taken)).send(MAIL);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.init.body).toBe(calls[0]!.init.body);
    expect(sleeps).toStrictEqual([2_000]);
    expect(warned).toStrictEqual([]);
  });

  it('is MAIL_RATE when the retry is refused too: two calls, no third', async () => {
    const error = await refused(sender(answering(refusal(429, 'rate_limit_exceeded', { 'retry-after': '1' }))).send(MAIL));
    expect([error.code, error.message]).toStrictEqual(['MAIL_RATE', 'MAIL_RATE (429 rate_limit_exceeded)']);
    expect(calls).toHaveLength(2);
    expect(warned).toStrictEqual(['warn: mail: Resend refused a mail: MAIL_RATE (429 rate_limit_exceeded)']);
  });

  it('waits a second without a retry-after it can read; any other 429 is a rate refusal too', async () => {
    const unreadable: Record<string, string>[] = [{}, { 'retry-after': 'Wed, 09 Dec 2026 12:00:00 GMT' }, { 'retry-after': '-1' }, { 'retry-after': '1.5' }];
    for (const headers of unreadable) {
      calls = [];
      sleeps = [];
      await sender(answering(refusal(429, 'rate_limit_exceeded', headers), taken)).send(MAIL);
      expect(sleeps, JSON.stringify(headers)).toStrictEqual([RESEND_RETRY_DEFAULT_MS]);
    }
    expect(RESEND_RETRY_DEFAULT_MS).toBe(1_000);
    sleeps = [];
    calls = [];
    await sender(answering(refusal(429, 'daily_search_quota_exceeded'), taken)).send(MAIL);
    expect(calls).toHaveLength(2);
  });

  it('waits up to 5 s; a longer retry-after is MAIL_RATE at once', async () => {
    expect(RESEND_RETRY_MAX_MS).toBe(5_000);
    await sender(answering(refusal(429, 'rate_limit_exceeded', { 'retry-after': '5' }), taken)).send(MAIL);
    expect(sleeps).toStrictEqual([5_000]);
    calls = [];
    sleeps = [];
    const error = await refused(sender(answering(refusal(429, 'rate_limit_exceeded', { 'retry-after': '6' }), taken)).send(MAIL));
    expect(error.code).toBe('MAIL_RATE');
    expect(calls).toHaveLength(1);
    expect(sleeps).toStrictEqual([]);
  });

  it('keeps the spacing when the retry-after is shorter', async () => {
    await sender(answering(refusal(429, 'rate_limit_exceeded', { 'retry-after': '0' }), taken)).send(MAIL);
    expect(sleeps).toStrictEqual([RESEND_SPACING_MS]);
  });

  it('holds the process’s next mails until its retry has gone', async () => {
    const one = sender(answering(refusal(429, 'rate_limit_exceeded', { 'retry-after': '3' }), taken));
    await one.send(MAIL);
    await one.send({ ...MAIL, to: 'second@example.com' });
    // The clock stood still: the retry started 3 s in, and the next mail 200 ms after it.
    expect(sleeps).toStrictEqual([3_000, 3_000 + RESEND_SPACING_MS]);
    expect(calls.map((call) => (JSON.parse(String(call.init.body)) as { to: string[] }).to[0])).toStrictEqual([BUYER, BUYER, 'second@example.com']);
  });
});

describe('the spacing between calls', () => {
  it('starts a process’s calls at least 200 ms apart, in the order they came', async () => {
    expect(RESEND_SPACING_MS).toBe(200);
    const one = sender(answering(taken));
    await Promise.all([one.send(MAIL), one.send({ ...MAIL, to: 'b@example.com' }), one.send({ ...MAIL, to: 'c@example.com' })]);
    expect(sleeps).toStrictEqual([200, 400]);
    expect(calls.map((call) => (JSON.parse(String(call.init.body)) as { to: string[] }).to[0])).toStrictEqual([BUYER, 'b@example.com', 'c@example.com']);
  });

  it('waits only for what is left of the 200 ms, and not at all after a pause', async () => {
    const one = sender(answering(taken));
    await one.send(MAIL);
    clock += 150;
    await one.send(MAIL);
    expect(sleeps).toStrictEqual([50]);
    clock += 1_000;
    await one.send(MAIL);
    expect(sleeps).toStrictEqual([50]);
  });

  it('spaces a refused call like a sent one', async () => {
    const one = sender(answering(refusal(400, 'validation_error'), taken));
    await refused(one.send(MAIL));
    await one.send(MAIL);
    expect(sleeps).toStrictEqual([200]);
  });
});

describe('what it tells its watch (step 88b)', () => {
  const takenWith =
    (headers: Record<string, string>): (() => Response) =>
    () =>
      new Response(JSON.stringify({ id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' }), { status: 200, headers: { 'content-type': 'application/json', ...headers } });

  /** A watch that writes down what it was told, and then resolves, rejects or throws. */
  function watching(how: 'resolve' | 'reject' | 'throw' = 'resolve'): { readonly watch: QuotaWatch; readonly told: string[] } {
    const told: string[] = [];
    const end = (): Promise<void> => {
      if (how === 'throw') throw new Error('the watch broke');
      return how === 'reject' ? Promise.reject(new Error('the watch broke')) : Promise.resolve();
    };
    const watch: QuotaWatch = {
      taken: (quota) => {
        told.push(`taken ${String(quota.day)} ${String(quota.month)}`);
        return end();
      },
      capped: (cap) => {
        told.push(`capped ${cap}`);
        return end();
      },
    };
    return { watch, told };
  }

  it('tells each taken mail’s used counts, from Resend’s two headers', async () => {
    const { watch, told } = watching();
    const post = answering(takenWith({ 'x-resend-daily-quota': '80', 'x-resend-monthly-quota': ' 2400 ' }), takenWith({ 'x-resend-monthly-quota': '0' }), takenWith({}));
    const resend = sender(post, { watch });
    for (let i = 0; i < 3; i++) await resend.send(MAIL);
    expect(told).toStrictEqual(['taken 80 2400', 'taken null 0', 'taken null null']);
  });

  it.each(['80/100', '80 100', '-1', '+80', '8e1', '0x50', '80.0', '1234567890', '', 'eighty'])('reads digits only: %j is no count', (value) => {
    expect(quotaFrom(new Headers({ 'x-resend-daily-quota': value, 'x-resend-monthly-quota': value }))).toStrictEqual({ day: null, month: null });
  });

  it('reads up to 9 digits, each header for its own count', () => {
    expect(quotaFrom(new Headers({ 'x-resend-daily-quota': '123456789' }))).toStrictEqual({ day: 123_456_789, month: null });
    expect(quotaFrom(new Headers({ 'x-resend-monthly-quota': '007' }))).toStrictEqual({ day: null, month: 7 });
  });

  it('tells a quota refusal which cap it met, and no other refusal', async () => {
    const { watch, told } = watching();
    for (const [status, name] of [
      [429, 'daily_quota_exceeded'],
      [429, 'monthly_quota_exceeded'],
      [429, 'rate_limit_exceeded'],
      [403, 'daily_quota_exceeded'],
      [500, 'monthly_quota_exceeded'],
    ] as const) {
      await refused(sender(answering(refusal(status, name)), { watch }).send(MAIL));
    }
    expect(told).toStrictEqual(['capped day', 'capped month']);
  });

  it.each(['reject', 'throw'] as const)('never lets the watch change a mail’s outcome: a watch that fails (%s) is one line', async (how) => {
    const { watch, told } = watching(how);
    await expect(sender(answering(takenWith({ 'x-resend-daily-quota': '81' })), { watch }).send(MAIL)).resolves.toBeUndefined();
    expect((await refused(sender(answering(refusal(429, 'daily_quota_exceeded')), { watch }).send(MAIL))).code).toBe('MAIL_QUOTA');
    expect(told).toStrictEqual(['taken 81 null', 'capped day']);
    expect(warned).toStrictEqual(['warn: mail: the quota watch failed', 'warn: mail: the quota watch failed', 'warn: mail: Resend refused a mail: MAIL_QUOTA (429 daily_quota_exceeded)']);
  });
});

describe('the mail setup on Vercel (step 88a)', () => {
  const SECRET = 'mail-secret-88a-made-up-for-the-tests';
  const ORIGIN = 'https://lablo.example';
  const NAMES = { RESEND_API_KEY: KEY, LABLO_MAIL_FROM: 'Lablo <hello@mail.lablo.example>', LABLO_MAIL_SECRET: SECRET, LABLO_SITE_ORIGIN: ORIGIN } as const;
  const ALL = { VERCEL: '1', ...NAMES } as const;

  it('gives Resend once every name is set, the reply address optional', async () => {
    const setup = createMailSetup(ALL);
    expect(setup.sender).toBeInstanceOf(ResendMailSender);
    expect(isMemorySender(setup.sender)).toBe(false);
    expect([setup.secret, setup.origin]).toStrictEqual([SECRET, ORIGIN]);
    expect(mailOffered(() => createMailSetup(ALL))).toBe(true);
    expect(resendSetupFrom(ALL)).toStrictEqual({ key: KEY, from: 'Lablo <hello@mail.lablo.example>', replyTo: null });
    expect(resendSetupFrom({ ...ALL, LABLO_MAIL_REPLY_TO: 'info@lablo.example' })).toStrictEqual({ key: KEY, from: 'Lablo <hello@mail.lablo.example>', replyTo: 'info@lablo.example' });
    expect(resendSetupFrom({ ...ALL, LABLO_MAIL_REPLY_TO: '' }).replyTo).toBeNull();
  });

  it('names every missing name, and nothing is offered', () => {
    expect(MAIL_ENV).toStrictEqual(['RESEND_API_KEY', 'LABLO_MAIL_FROM', 'LABLO_MAIL_SECRET', 'LABLO_SITE_ORIGIN']);
    // An Error to match is matched by its whole message.
    expect(() => createMailSetup({ VERCEL: '1' })).toThrow(new Error('on Vercel the mail needs RESEND_API_KEY, LABLO_MAIL_FROM, LABLO_MAIL_SECRET and LABLO_SITE_ORIGIN (RELAY step 34)'));
    for (const name of MAIL_ENV) {
      expect(() => createMailSetup({ ...ALL, [name]: undefined }), name).toThrow(new Error(`on Vercel the mail needs ${name} (RELAY step 34)`));
      expect(() => createMailSetup({ ...ALL, [name]: '' }), name).toThrow(new Error(`on Vercel the mail needs ${name} (RELAY step 34)`));
      expect(mailOffered(() => createMailSetup({ ...ALL, [name]: undefined }))).toBe(false);
    }
    expect(() => createMailSetup({ ...ALL, RESEND_API_KEY: undefined, LABLO_SITE_ORIGIN: '' })).toThrow('on Vercel the mail needs RESEND_API_KEY and LABLO_SITE_ORIGIN (RELAY step 34)');
  });

  it('never gives Resend off Vercel, whatever is set', () => {
    for (const env of [{}, NAMES, { ...NAMES, VERCEL: '' }, { ...NAMES, RESEND_API_KEY: 'not a key' }]) {
      const setup = createMailSetup(env);
      expect(setup.sender).toBeInstanceOf(MemoryMailSender);
      expect(isMemorySender(setup.sender)).toBe(true);
      expect(setup.meter).toBeUndefined();
    }
  });

  it('gives Resend its meter (step 88b), and the meter’s own settings never stop the mail', () => {
    expect(createMailSetup(ALL).meter).toBeInstanceOf(MailMeter);
    expect(warned).toStrictEqual([]);
    const odd = createMailSetup({ ...ALL, LABLO_MAIL_WARN_AT: '800', LABLO_ALERT_NTFY_URL: 'https://example.com/made_up_topic_88b' });
    expect(odd.sender).toBeInstanceOf(ResendMailSender);
    expect(odd.meter).toBeInstanceOf(MailMeter);
    expect(warned).toStrictEqual(['warn: mail: LABLO_MAIL_WARN_AT is not a whole number from 1 to 99: the warning comes at 80']);
  });

  it('wires the meter end to end: Resend’s count, LABLO_MAIL_WARN_AT, the push to LABLO_ALERT_NTFY_URL, the services’ limiter (step 88b)', async () => {
    const posted: [string, string][] = [];
    const ntfy = 'https://ntfy.sh/made_up_topic_88b';
    vi.stubGlobal('fetch', ((input: RequestInfo | URL, init?: RequestInit) => {
      posted.push([String(input), String(init?.body)]);
      const resend = String(input).startsWith(RESEND_ORIGIN);
      return Promise.resolve(new Response('{"id":"x"}', { status: 200, headers: resend ? { 'x-resend-daily-quota': '50' } : {} }));
    }) as typeof fetch);
    try {
      const setup = createMailSetup({ ...ALL, LABLO_MAIL_WARN_AT: '50', LABLO_ALERT_NTFY_URL: ntfy });
      await setup.sender.send(MAIL);
      expect(posted.map(([url]) => url)).toStrictEqual([`${RESEND_ORIGIN}/emails`, ntfy]);
      expect(posted[1]![1]).toBe(warningText.day(50));
      expect(setup.meter?.today()).toBe(50);
      // No services on Vercel here: the limiter throws, so the month goes uncounted and this process warns alone.
      expect(warned).toStrictEqual(['warn: mail: the count failed (Error)', "warn: mail: the warning's check failed (Error)", `warn: mail: ${warningText.day(50)} (pushed)`]);
    } finally {
      vi.unstubAllGlobals();
      resetServices();
    }
  });

  it('refuses a key, a sender, a reply address or an origin of the wrong shape, naming the variable and never its value', () => {
    const bad: [Record<string, string>, string][] = [
      [{ RESEND_API_KEY: 'sk_FAKE_key_for_the_tests' }, 'RESEND_API_KEY is not a Resend key'],
      [{ RESEND_API_KEY: 're_FAKE key_for_tests' }, 'RESEND_API_KEY is not a Resend key'],
      [{ RESEND_API_KEY: 're_short' }, 'RESEND_API_KEY is not a Resend key'],
      [{ RESEND_API_KEY: `re_${'k'.repeat(201)}` }, 'RESEND_API_KEY is not a Resend key'],
      [{ RESEND_API_KEY: ` ${KEY}` }, 'RESEND_API_KEY is not a Resend key'],
      [{ LABLO_MAIL_FROM: 'Sender without address' }, 'LABLO_MAIL_FROM is not a sender'],
      [{ LABLO_MAIL_FROM: 'hello@localhost' }, 'LABLO_MAIL_FROM is not a sender'],
      [{ LABLO_MAIL_FROM: 'Lablo <hello@mail.lablo.example' }, 'LABLO_MAIL_FROM is not a sender'],
      [{ LABLO_MAIL_FROM: 'Lablo<hello@mail.lablo.example>' }, 'LABLO_MAIL_FROM is not a sender'],
      [{ LABLO_MAIL_FROM: '"Lablo" <hello@mail.lablo.example>' }, 'LABLO_MAIL_FROM is not a sender'],
      [{ LABLO_MAIL_FROM: 'Lablo <hello@mail.lablo.example>\nBcc: x@example.com' }, 'LABLO_MAIL_FROM is not a sender'],
      [{ LABLO_MAIL_FROM: 'a, b <hello@mail.lablo.example>, other@example.com' }, 'LABLO_MAIL_FROM is not a sender'],
      [{ LABLO_MAIL_REPLY_TO: 'Lablo <info@lablo.example>' }, 'LABLO_MAIL_REPLY_TO is not an address'],
      [{ LABLO_MAIL_REPLY_TO: 'info@lablo.example, x@example.com' }, 'LABLO_MAIL_REPLY_TO is not an address'],
      [{ LABLO_SITE_ORIGIN: 'http://lablo.example' }, 'LABLO_SITE_ORIGIN must be https on Vercel'],
      [{ LABLO_SITE_ORIGIN: 'https://lablo.example/' }, 'LABLO_SITE_ORIGIN must be an http(s) origin'],
      [{ LABLO_MAIL_SECRET: 'x'.repeat(31) }, 'LABLO_MAIL_SECRET is shorter than 32 characters'],
    ];
    for (const [change, message] of bad) {
      const error: unknown = (() => {
        try {
          createMailSetup({ ...ALL, ...change });
          return null;
        } catch (caught) {
          return caught;
        }
      })();
      const [name, value] = Object.entries(change)[0]!;
      expect(error, `${name}=${value}`).toBeInstanceOf(Error);
      expect((error as Error).message, `${name}=${value}`).toContain(message);
      expect((error as Error).message).not.toContain(value);
      expect((error as Error).message).not.toContain(KEY);
    }
  });

  it('takes the senders the runbook names', () => {
    for (const from of ['Lablo <hello@mail.lablo.example>', 'hello@mail.lablo.example', 'Lablo Support <no-reply+mail@mail.lablo.example>']) {
      expect(resendSetupFrom({ ...ALL, LABLO_MAIL_FROM: from }).from, from).toBe(from);
    }
    expect(resendSetupFrom({ ...ALL, RESEND_API_KEY: `re_${'k'.repeat(200)}` }).key).toHaveLength(203);
    expect(resendSetupFrom({ ...ALL, RESEND_API_KEY: 're_12345678' }).key).toBe('re_12345678');
  });
});
