import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as dailyRouteModule from '../src/app/v1/cron/daily/route';
import type { DailyDeps } from '../src/server/daily';
import { COUNTING_SWEEPS, CRON_SECRET_MIN, cronRefusal, DAILY_LIMITS, DAILY_PATH, DAILY_SCHEDULE, dailyRoute } from '../src/server/daily';
import { END_SWEEP_IDS } from '../src/server/record-ends';
import { bundledConfig } from '../src/server/live-config';

/**
 * The daily route's wiring (decision 16, RELAY step 87c), with no database: Vercel's cron is pinned
 * to the route and to once a day (the most a Hobby plan allows), and only the cron's bearer runs it.
 * The job itself: daily.web.test.ts.
 */

const WEB = path.resolve(import.meta.dirname, '..');
const SECRET = 'cron-secret-made-up-for-the-tests';

let logged: string[];

beforeEach(() => {
  logged = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logged.push(`${method}: ${args.map(String).join(' ')}`);
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('vercel.json', () => {
  const config = JSON.parse(readFileSync(path.join(WEB, 'vercel.json'), 'utf8')) as { crons?: { path: string; schedule: string }[] };

  it('has one cron, on the daily route, once a day at a fixed time (UTC)', () => {
    expect(config.crons).toStrictEqual([{ path: DAILY_PATH, schedule: DAILY_SCHEDULE }]);
    const [minute, hour, ...rest] = DAILY_SCHEDULE.split(' ');
    expect(rest).toStrictEqual(['*', '*', '*']);
    expect(Number(minute)).toBeGreaterThanOrEqual(0);
    expect(Number(minute)).toBeLessThanOrEqual(59);
    expect(Number(hour)).toBeGreaterThanOrEqual(0);
    expect(Number(hour)).toBeLessThanOrEqual(23);
    expect(`${minute} ${hour}`).toMatch(/^\d{1,2} \d{1,2}$/);
  });

  it('names a route that exists and answers GET (how Vercel calls it), allowed to run past the job’s mail budget', () => {
    expect(existsSync(path.join(WEB, 'src/app', DAILY_PATH, 'route.ts'))).toBe(true);
    expect(typeof dailyRouteModule.GET).toBe('function');
    expect(dailyRouteModule.dynamic).toBe('force-dynamic');
    expect(dailyRouteModule.maxDuration).toBe(60);
    expect(DAILY_LIMITS.budgetMs).toBeLessThanOrEqual((dailyRouteModule.maxDuration - 15) * 1000);
  });

  it('keeps the limits the plan set: about 200 code mails in one 40 s budget a run, 1000 rows a sweep, no day’s totals started after 50 s, 50 backups and households a blob sweep', () => {
    expect(DAILY_LIMITS).toStrictEqual({ mails: 200, budgetMs: 40_000, sweep: 1000, statsMs: 50_000, blobs: 50, pairs: 200, telemetryBytes: 300_000_000, samsung: 200, counting: COUNTING_SWEEPS });
    // Every end sweep only counts until the owner's yes (legal task 12).
    expect([...DAILY_LIMITS.counting].sort()).toStrictEqual([...END_SWEEP_IDS].sort());
    // Step 94f2 (review line 7): the totals start after the mails' budget and leave the route 10 s for the last day and the run's record.
    expect(DAILY_LIMITS.statsMs).toBeGreaterThan(DAILY_LIMITS.budgetMs);
    expect(DAILY_LIMITS.statsMs).toBeLessThanOrEqual((dailyRouteModule.maxDuration - 10) * 1000);
  });
});

const request = (authorization?: string): Request => new Request(`http://localhost${DAILY_PATH}`, { headers: authorization === undefined ? {} : { authorization } });

describe('the cron’s bearer (cronRefusal)', () => {
  it('lets the cron’s own header through', () => {
    expect(cronRefusal(request(`Bearer ${SECRET}`), { CRON_SECRET: SECRET })).toBeNull();
    expect(logged).toStrictEqual([]);
  });

  it.each([
    ['no header', undefined],
    ['another secret', 'Bearer another-secret-of-the-same-size!'],
    ['the secret alone', SECRET],
    ['a lower-case scheme', `bearer ${SECRET}`],
    ['a space more', `Bearer  ${SECRET}`],
    ['a character more', `Bearer ${SECRET}x`],
    ['a character less', `Bearer ${SECRET.slice(0, -1)}`],
    ['an empty bearer', 'Bearer '],
  ])('answers 401 to %s', async (_, authorization) => {
    const refused = cronRefusal(request(authorization), { CRON_SECRET: SECRET });
    expect([refused?.status, await refused?.json(), refused?.headers.get('cache-control')]).toStrictEqual([401, { error: 'unauthorized' }, 'no-store']);
    expect(logged).toStrictEqual([]);
  });

  it.each([
    ['unset', undefined, 'not set'],
    ['empty', '', 'not set'],
    ['too short', 'x'.repeat(CRON_SECRET_MIN - 1), `shorter than ${CRON_SECRET_MIN} characters`],
  ])('answers 503 while CRON_SECRET is %s, even to its own header, logging no value', async (_, secret, said) => {
    const refused = cronRefusal(request(`Bearer ${secret ?? ''}`), { CRON_SECRET: secret });
    expect([refused?.status, await refused?.json()]).toStrictEqual([503, { error: 'unavailable' }]);
    expect(logged).toStrictEqual([`error: daily: CRON_SECRET is ${said}`]);
  });

  it('takes a secret of exactly the shortest length', () => {
    const secret = 'y'.repeat(CRON_SECRET_MIN);
    expect(cronRefusal(request(`Bearer ${secret}`), { CRON_SECRET: secret })).toBeNull();
  });
});

describe('dailyRoute', () => {
  const env = { CRON_SECRET: SECRET };

  it('asks for nothing before the bearer is right', async () => {
    const deps = vi.fn<() => DailyDeps>();
    expect((await dailyRoute(request('Bearer wrong'), env, deps)).status).toBe(401);
    expect((await dailyRoute(request(`Bearer ${SECRET}`), {}, deps)).status).toBe(503);
    expect(deps).not.toHaveBeenCalled();
  });

  it('answers 503 when the job fails, logging the error’s kind only', async () => {
    const down = (): DailyDeps => ({
      db: () => {
        throw Object.assign(new Error(`cannot reach postgresql://lablo:${SECRET}@db.example.com`), { code: 'ECONNREFUSED' });
      },
      mail: () => {
        throw new Error('no mail here');
      },
      now: () => 0,
      services: () => Promise.resolve({ blobs: 'up', limiter: 'up' }),
      config: () => Promise.resolve(bundledConfig()),
      blobs: () => {
        throw new Error('no blob store here');
      },
      samsung: () => {
        throw new Error('no Samsung here');
      },
    });
    const answer = await dailyRoute(request(`Bearer ${SECRET}`), env, down);
    expect([answer.status, await answer.json(), answer.headers.get('cache-control')]).toStrictEqual([503, { error: 'unavailable' }, 'no-store']);
    expect(logged).toStrictEqual(['error: daily: the job failed (ECONNREFUSED)']);
  });
});
