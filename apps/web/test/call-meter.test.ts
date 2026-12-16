import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CallMeter, type CallMeterDeps, CALLS_A_DAY_WARN, COMMANDS_A_MONTH, COMMANDS_AN_ASK, COMMANDS_WARN_PERCENT, METER_STEP } from '../src/server/call-meter';
import { MemoryRateLimiter, type RateDecision, type RateLimiter, type RateRule } from '../src/server/rate-limit';
import { ServiceError } from '../src/server/service-request';

/**
 * The calls and the questions to the shared limiter, counted, and the pushes before a plan's limit
 * (RELAY step 98d2), with a memory limiter and a fake push: nothing here reaches Upstash or ntfy.
 * What tells the meter is in layered-rate-limiter.test.ts.
 */
const T0 = Date.UTC(2026, 11, 16, 9, 0, 0);
const DAY = 86_400_000;

let clock: number;
let pushed: string[];
let logged: string[];
let asked: { readonly key: string; readonly rule: RateRule }[];
let inner: MemoryRateLimiter;

const shared: RateLimiter = {
  limit: (key, rule): Promise<RateDecision> => {
    asked.push({ key, rule });
    return inner.limit(key, rule);
  },
  ping: () => Promise.resolve(),
};
const down: RateLimiter = { limit: () => Promise.reject(new ServiceError('UPSTASH_TIMEOUT')), ping: () => Promise.reject(new ServiceError('UPSTASH_TIMEOUT')) };

const meterOf = (changes: Partial<CallMeterDeps> = {}): CallMeter =>
  new CallMeter({
    limiter: shared,
    alert: {
      push: (text) => {
        pushed.push(text);
        return Promise.resolve();
      },
    },
    now: () => clock,
    ...changes,
  });

async function calls(meter: CallMeter, count: number): Promise<void> {
  for (let i = 0; i < count; i++) await meter.called();
}
async function asks(meter: CallMeter, count: number): Promise<void> {
  for (let i = 0; i < count; i++) await meter.asked();
}

beforeEach(() => {
  clock = T0;
  pushed = [];
  logged = [];
  asked = [];
  inner = new MemoryRateLimiter({ now: () => clock });
  vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(' ')));
});

afterEach(() => vi.restoreAllMocks());

describe('the calls of a UTC day', () => {
  it('are added to the shared count two hundred at a time', async () => {
    expect(METER_STEP).toBe(200);
    const meter = meterOf();
    await calls(meter, 199);
    expect(asked).toStrictEqual([]);
    await calls(meter, 1);
    expect(asked.map(({ key }) => key)).toStrictEqual(['calls:2026-12-16']);
    await calls(meter, 199);
    expect(asked).toHaveLength(1);
    await calls(meter, 1);
    expect(asked).toHaveLength(2);
    // The count outlives its day whatever the hour, and fails with the shared limiter.
    expect(asked[0]!.rule).toMatchObject({ windowMs: 2 * DAY, counted: 'shared' });
  });

  it('warn once at 50,000 and once at 200,000, over all instances', async () => {
    expect(CALLS_A_DAY_WARN).toStrictEqual([50_000, 200_000]);
    const one = meterOf();
    const two = meterOf();
    await calls(one, 25_000);
    await calls(two, 24_800);
    expect(pushed).toStrictEqual([]);
    await calls(two, 200);
    expect(pushed).toStrictEqual([`Lablo site: 50,000 calls today (UTC). Vercel's free month is 1,000,000. Look at its traffic (runbook web.md, "Near a plan's limit").`]);
    await calls(one, 75_000);
    await calls(two, 74_800);
    expect(pushed).toHaveLength(1);
    await calls(one, 200);
    expect(pushed).toHaveLength(2);
    expect(pushed[1]).toMatch(/^Lablo site: 200,000 calls today/);
    // Neither they nor an instance that starts later warns again, and the count's entry grows no more.
    await calls(one, 10_000);
    await calls(two, 10_000);
    await calls(meterOf(), 10_000);
    expect(pushed).toHaveLength(2);
    const count = asked.filter(({ key }) => key === 'calls:2026-12-16');
    expect(new Set(count.map(({ rule }) => rule.limit))).toStrictEqual(new Set([1_000]));
    expect((await inner.limit('calls:2026-12-16', count[0]!.rule)).ok).toBe(false);
  });

  it('are known to be past the last warning once the count is full: an instance that finds it so says it, if none did', async () => {
    const rule: RateRule = { limit: 1_000, windowMs: 2 * DAY };
    for (let i = 0; i < 1_000; i++) await inner.limit('calls:2026-12-16', rule);
    await calls(meterOf(), 200);
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toMatch(/^Lablo site: 200,000 calls today/);
  });

  it('start again the next UTC day, and warn again', async () => {
    const meter = meterOf();
    await calls(meter, 50_000);
    expect(pushed).toHaveLength(1);
    clock = Date.UTC(2026, 11, 17);
    await calls(meter, 49_800);
    expect(pushed).toHaveLength(1);
    await calls(meter, 200);
    expect(pushed).toHaveLength(2);
  });
});

describe('the questions of a UTC month', () => {
  it('warn once when their commands reach half of Upstash’s month, and once at 80%', async () => {
    expect([COMMANDS_A_MONTH, COMMANDS_AN_ASK, COMMANDS_WARN_PERCENT]).toStrictEqual([500_000, 3, [50, 80]]);
    const meter = meterOf();
    // 250,000 commands are 83,334 questions: the step that passes them ends at 83,400.
    await asks(meter, 83_399);
    expect(pushed).toStrictEqual([]);
    await asks(meter, 1);
    expect(pushed).toStrictEqual([`Lablo site: 50% of Upstash's 500,000 commands this month are used (runbook web.md, "Near a plan's limit").`]);
    expect(asked[0]!.key).toBe('asks:2026-12');
    expect(asked[0]!.rule).toMatchObject({ windowMs: 32 * DAY, counted: 'shared' });
    clock += 10 * DAY;
    await asks(meter, 49_999);
    expect(pushed).toHaveLength(1);
    await asks(meter, 1);
    expect(pushed).toHaveLength(2);
    expect(pushed[1]).toMatch(/^Lablo site: 80% of Upstash's/);
    await asks(meter, 50_000);
    await asks(meterOf(), 1_000);
    expect(pushed).toHaveLength(2);
    // The next month has its own.
    clock = Date.UTC(2027, 0, 1);
    await asks(meter, 83_200);
    expect(pushed).toHaveLength(2);
    await asks(meter, 200);
    expect(pushed).toHaveLength(3);
  });

  it('are counted apart from the calls', async () => {
    const meter = meterOf();
    await calls(meter, 199);
    await asks(meter, 199);
    expect(asked).toStrictEqual([]);
    await meter.called();
    await meter.asked();
    expect(asked.map(({ key }) => key)).toStrictEqual(['calls:2026-12-16', 'asks:2026-12']);
  });
});

describe('what goes wrong', () => {
  it('never reaches the caller: the shared limiter down is one line a step, and no push', async () => {
    const meter = meterOf({ limiter: down });
    await calls(meter, 400);
    await asks(meter, 200);
    expect(logged).toStrictEqual(Array.from({ length: 3 }, () => 'calls: the count failed (UPSTASH_TIMEOUT)'));
    expect(pushed).toStrictEqual([]);
  });

  it('without a topic the warning is a log line', async () => {
    await calls(meterOf({ alert: 'LABLO_ALERT_NTFY_URL is not set' }), 50_000);
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatch(/^calls: Lablo site: 50,000 calls today .* \(no push: LABLO_ALERT_NTFY_URL is not set\)$/);
  });
});
