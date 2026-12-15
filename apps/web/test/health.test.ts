import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { databaseUrl } from '../src/server/db';
import {
  check,
  errorKind,
  HEALTH_TIMEOUT_MS,
  health,
  SERVICES_CHECK_REUSE_MS,
  databaseCheck,
  servicesCheck,
  type HealthProbe,
  type ServicesStatus,
  type Status,
} from '../src/server/health';

/**
 * `GET /v1/health`'s logic over fake probes (RELAY step 29a; the services since step 65b); the real
 * database and the route: database.web.test.ts.
 */

const up: HealthProbe = { ping: () => Promise.resolve() };
const failing = (error: unknown): HealthProbe => ({ ping: () => Promise.reject(error) });
const hanging: HealthProbe = { ping: () => new Promise<void>(() => undefined) };

let logged: string[];

beforeEach(() => {
  logged = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    logged.push(args.map(String).join(' '));
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function answer(response: Response): Promise<{ status: number; cache: string | null; body: unknown }> {
  return { status: response.status, cache: response.headers.get('cache-control'), body: await response.json() };
}

const statuses = (db: Status, blobs: Status, limiter: Status) => ({ db: () => Promise.resolve(db), services: () => Promise.resolve({ blobs, limiter }) });

describe('check', () => {
  it('says up when the probe answers', async () => {
    expect(await check('the database', () => up)).toBe('up');
    expect(logged).toStrictEqual([]);
  });

  it('says down when the probe fails, and logs only what is down and the error kind', async () => {
    const refused = Object.assign(new Error('connect ECONNREFUSED 10.1.2.3:5432 (db.secret-host.example)'), { code: 'ECONNREFUSED' });
    expect(await check('the database', () => failing(refused))).toBe('down');
    expect(await check('the blob store', () => failing(Object.assign(new Error('R2_HTTP_403'), { code: 'R2_HTTP_403' })))).toBe('down');
    expect(logged).toStrictEqual(['health: the database is down (ECONNREFUSED)', 'health: the blob store is down (R2_HTTP_403)']);
  });

  it('says down when building the probe throws (no DATABASE_URL, services refused on Vercel)', async () => {
    const result = await check('the database', () => {
      throw new Error('DATABASE_URL is not set');
    });
    expect(result).toBe('down');
    expect(logged).toStrictEqual(['health: the database is down (Error)']);
  });

  it('says down once the probe has had its time, not before', async () => {
    vi.useFakeTimers();
    let settled = false;
    const pending = check('the database', () => hanging).then((status) => {
      settled = true;
      return status;
    });
    await vi.advanceTimersByTimeAsync(HEALTH_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);
    expect(await pending).toBe('down');
    expect(HEALTH_TIMEOUT_MS).toBe(2000);
  });

  it('takes its time limit as a parameter', async () => {
    vi.useFakeTimers();
    const pending = check('the database', () => hanging, 50);
    await vi.advanceTimersByTimeAsync(50);
    expect(await pending).toBe('down');
  });

  it('clears its timer once the probe answers', async () => {
    vi.useFakeTimers();
    await check('the database', () => up);
    await check('the database', () => failing(new Error('x')));
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('health', () => {
  it('answers 200 when the database and both services are up, never cached', async () => {
    expect(await answer(await health(statuses('up', 'up', 'up')))).toStrictEqual({
      status: 200,
      cache: 'no-store',
      body: { ok: true, db: 'up', blobs: 'up', limiter: 'up' },
    });
  });

  it.each([
    ['down', 'up', 'up'],
    ['up', 'down', 'up'],
    ['up', 'up', 'down'],
    ['down', 'down', 'down'],
  ] as const)('answers 503 when anything is down: db %s, blobs %s, limiter %s', async (db, blobs, limiter) => {
    expect(await answer(await health(statuses(db, blobs, limiter)))).toStrictEqual({ status: 503, cache: 'no-store', body: { ok: false, db, blobs, limiter } });
  });

  it('asks the database and the services at once, not one after the other', async () => {
    const asked: string[] = [];
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    const pending = health({
      db: async () => {
        asked.push('db');
        await waiting;
        return 'up';
      },
      services: async () => {
        asked.push('services');
        await waiting;
        return { blobs: 'up', limiter: 'up' };
      },
    });
    await Promise.resolve();
    expect(asked).toStrictEqual(['db', 'services']);
    release();
    expect((await pending).status).toBe(200);
  });

  it('never puts a reason in the answer', async () => {
    const response = await health({
      db: () => check('the database', () => failing(new Error('password authentication failed for user "lablo"'))),
      services: () => Promise.resolve({ blobs: 'down', limiter: 'up' }),
    });
    expect(await response.text()).toBe('{"ok":false,"db":"down","blobs":"down","limiter":"up"}');
  });
});

describe('servicesCheck', () => {
  /** Probes that count their pings and answer as told. */
  function probes() {
    const counts = { blobs: 0, limiter: 0 };
    const answers: { blobs: HealthProbe; limiter: HealthProbe } = { blobs: up, limiter: up };
    const made = {
      blobs: { ping: () => (counts.blobs++, answers.blobs.ping()) },
      limiter: { ping: () => (counts.limiter++, answers.limiter.ping()) },
    };
    return { counts, answers, get: () => made };
  }

  it('pings the blob store and the limiter, each as up or down', async () => {
    const p = probes();
    p.answers.limiter = failing(Object.assign(new Error('x'), { code: 'UPSTASH_HTTP_401' }));
    expect(await servicesCheck(p.get)()).toStrictEqual({ blobs: 'up', limiter: 'down' } satisfies ServicesStatus);
    expect(logged).toStrictEqual(['health: the rate limiter is down (UPSTASH_HTTP_401)']);
    p.answers.limiter = up;
    p.answers.blobs = failing(Object.assign(new Error('x'), { code: 'R2_NO_BUCKET' }));
    expect(await servicesCheck(p.get)()).toStrictEqual({ blobs: 'down', limiter: 'up' });
    expect(logged[1]).toBe('health: the blob store is down (R2_NO_BUCKET)');
  });

  it('pings both at once, each with its own time limit', async () => {
    vi.useFakeTimers();
    const p = probes();
    p.answers.blobs = hanging;
    p.answers.limiter = hanging;
    let result: ServicesStatus | undefined;
    void servicesCheck(p.get, { timeoutMs: 100 })().then((status) => {
      result = status;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(p.counts).toStrictEqual({ blobs: 1, limiter: 1 });
    await vi.advanceTimersByTimeAsync(99);
    expect(result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toStrictEqual({ blobs: 'down', limiter: 'down' });
  });

  it('has the health time limit by default', async () => {
    vi.useFakeTimers();
    const p = probes();
    p.answers.blobs = hanging;
    let result: ServicesStatus | undefined;
    void servicesCheck(p.get)().then((status) => {
      result = status;
    });
    await vi.advanceTimersByTimeAsync(HEALTH_TIMEOUT_MS - 1);
    expect(result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toStrictEqual({ blobs: 'down', limiter: 'up' });
  });

  it('says both are down when the services refuse to be made (Vercel without their env)', async () => {
    const result = await servicesCheck(() => {
      throw new Error('on Vercel the services need R2_ACCOUNT_ID (RELAY step 34)');
    })();
    expect(result).toStrictEqual({ blobs: 'down', limiter: 'down' });
    expect(logged).toStrictEqual(['health: the blob store is down (Error)', 'health: the rate limiter is down (Error)']);
  });

  it('reuses its answer for 10 s after it came, then asks again', async () => {
    let now = 1_000_000;
    const p = probes();
    const status = servicesCheck(p.get, { now: () => now });
    expect(await status()).toStrictEqual({ blobs: 'up', limiter: 'up' });
    p.answers.blobs = failing(new Error('x'));
    now += SERVICES_CHECK_REUSE_MS - 1;
    expect(await status()).toStrictEqual({ blobs: 'up', limiter: 'up' });
    expect(p.counts).toStrictEqual({ blobs: 1, limiter: 1 });
    now += 1;
    expect(await status()).toStrictEqual({ blobs: 'down', limiter: 'up' });
    expect(p.counts).toStrictEqual({ blobs: 2, limiter: 2 });
    // A down answer is reused as long.
    p.answers.blobs = up;
    now += SERVICES_CHECK_REUSE_MS - 1;
    expect(await status()).toStrictEqual({ blobs: 'down', limiter: 'up' });
    now += 1;
    expect(await status()).toStrictEqual({ blobs: 'up', limiter: 'up' });
    expect(p.counts).toStrictEqual({ blobs: 3, limiter: 3 });
    expect(SERVICES_CHECK_REUSE_MS).toBe(10_000);
  });

  it('counts the 10 s from when the answer came, not from when it was asked', async () => {
    vi.useFakeTimers();
    let now = 0;
    const p = probes();
    let release!: () => void;
    p.answers.blobs = {
      ping: () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    };
    const status = servicesCheck(p.get, { now: () => now, reuseMs: 1000 });
    const first = status();
    now = 900;
    release();
    await first;
    p.answers.blobs = up;
    now = 1899;
    await status();
    expect(p.counts.blobs).toBe(1);
    now = 1900;
    await status();
    expect(p.counts.blobs).toBe(2);
  });

  it('gives callers during a check the same check', async () => {
    const p = probes();
    let release!: () => void;
    p.answers.limiter = {
      ping: () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    };
    const status = servicesCheck(p.get, { now: () => 0 });
    const first = status();
    const second = status();
    expect(second).toBe(first);
    release();
    expect(await second).toStrictEqual({ blobs: 'up', limiter: 'up' });
    expect(p.counts).toStrictEqual({ blobs: 1, limiter: 1 });
  });

  it('takes its reuse time as a parameter, and never reuses with 0', async () => {
    const p = probes();
    const status = servicesCheck(p.get, { now: () => 5, reuseMs: 0 });
    await status();
    await status();
    expect(p.counts).toStrictEqual({ blobs: 2, limiter: 2 });
  });
});

describe('databaseCheck (step 98d1)', () => {
  it('asks the database once for every caller of 10 s, then again', async () => {
    let now = 1_000_000;
    let asks = 0;
    let answer = up;
    const status = databaseCheck(() => ({ ping: () => (asks++, answer.ping()) }), { now: () => now });
    expect(await Promise.all(Array.from({ length: 200 }, () => status()))).toStrictEqual(Array.from({ length: 200 }, () => 'up'));
    answer = failing(new Error('x'));
    now += SERVICES_CHECK_REUSE_MS - 1;
    expect([await status(), asks]).toStrictEqual(['up', 1]);
    now += 1;
    expect([await status(), asks]).toStrictEqual(['down', 2]);
  });

  it('is down when the probe cannot be made (no DATABASE_URL)', async () => {
    expect(
      await databaseCheck(() => {
        throw new Error('DATABASE_URL is not set');
      })(),
    ).toBe('down');
  });
});

describe('errorKind', () => {
  it.each([
    [Object.assign(new Error('x'), { code: 'ECONNREFUSED' }), 'ECONNREFUSED'],
    [Object.assign(new Error('x'), { code: 'P1001' }), 'P1001'],
    [new TypeError('x'), 'TypeError'],
    // A code or a name that could carry text from the driver is left out.
    [Object.assign(new Error('x'), { code: 'connect to db.host.example failed' }), 'Error'],
    [Object.assign(new Error('x'), { code: 42, name: 'db.host.example' }), 'unknown'],
    ['a string', 'unknown'],
    [null, 'unknown'],
    [undefined, 'unknown'],
  ])('%#: %s', (error, kind) => {
    expect(errorKind(error)).toBe(kind);
  });
});

describe('databaseUrl', () => {
  it('reads DATABASE_URL', () => {
    expect(databaseUrl({ DATABASE_URL: 'postgresql://lablo@127.0.0.1:54329/lablo' })).toBe('postgresql://lablo@127.0.0.1:54329/lablo');
  });

  it.each([[{}], [{ DATABASE_URL: '' }]])('says where to set it when it is missing: %j', (env) => {
    expect(() => databaseUrl(env)).toThrow('DATABASE_URL is not set: copy apps/web/.env.example to apps/web/.env');
  });
});
