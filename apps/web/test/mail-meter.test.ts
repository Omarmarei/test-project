import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MailQuota, MeterDeps } from '../src/server/mail-meter';
import { COUNT_CEILING, MAIL_WARN_AT, MailMeter, warnAtFrom, warningText } from '../src/server/mail-meter';
import type { AlertPush } from '../src/server/ntfy-alert';
import type { RateLimiter } from '../src/server/rate-limit';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { ServiceError } from '../src/server/service-request';

/**
 * The mail count and its warnings (decision 17, RELAY step 88b), with the memory limiter and a fake
 * push: nothing here reaches ntfy or Upstash.
 */

/** 2026-12-09 09:00 UTC. */
const T0 = Date.UTC(2026, 11, 9, 9, 0, 0);
const NO_URL = 'LABLO_ALERT_NTFY_URL is not set';

let clock: number;
let logged: string[];
let pushed: string[];
let limiter: MemoryRateLimiter;

const quota = (day: number | null, month: number | null = null): MailQuota => ({ day, month });

/** A push that writes the text down, or fails with `failure`. */
function pushing(failure: Error | null = null): AlertPush {
  return {
    push: (text) => {
      pushed.push(text);
      return failure === null ? Promise.resolve() : Promise.reject(failure);
    },
  };
}

function meter(changes: Partial<MeterDeps> = {}): MailMeter {
  return new MailMeter({ limiter: () => limiter, alert: pushing(), warnAt: MAIL_WARN_AT, now: () => clock, ...changes });
}

/** A limiter whose every answer fails as Upstash's does when it is down. */
const down: RateLimiter = { limit: () => Promise.reject(new ServiceError('UPSTASH_TIMEOUT')), ping: () => Promise.reject(new ServiceError('UPSTASH_TIMEOUT')) };

beforeEach(() => {
  clock = T0;
  logged = [];
  pushed = [];
  limiter = new MemoryRateLimiter({ now: () => clock });
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logged.push(`${method}: ${args.map(String).join(' ')}`);
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the day’s warnings', () => {
  it('warns once at 80, with the words and the count Resend gave', async () => {
    const meter80 = meter();
    await meter80.taken(quota(79, 79));
    expect(pushed).toStrictEqual([]);
    await meter80.taken(quota(80, 80));
    await meter80.taken(quota(81, 81));
    expect(pushed).toStrictEqual(['Lablo mail: 80 of 100 sent today. Plan the switch to ZeptoMail (runbook web.md).']);
    expect(logged).toStrictEqual(['warn: mail: Lablo mail: 80 of 100 sent today. Plan the switch to ZeptoMail (runbook web.md). (pushed)']);
  });

  it('warns once more at the cap of 100: mails fail until 00:00 UTC', async () => {
    const meter100 = meter();
    await meter100.taken(quota(80));
    await meter100.taken(quota(99));
    expect(pushed).toStrictEqual([warningText.day(80)]);
    await meter100.taken(quota(100));
    const both = [warningText.day(80), "Lablo mail: today's cap of 100 is reached. Mails fail until 00:00 UTC; the daily job sends code mails and reminders again tomorrow."];
    expect(pushed).toStrictEqual(both);
    await meter100.taken(quota(101));
    expect(pushed).toStrictEqual(both);
  });

  it('warns for both when a count skips past both lines (mails sent from Resend’s dashboard count too)', async () => {
    await meter().taken(quota(104));
    expect(pushed).toStrictEqual([warningText.day(104), warningText.dayCap()]);
  });

  it('warns again on the next UTC day, not before', async () => {
    const meterDays = meter();
    clock = Date.UTC(2026, 11, 9, 23, 59, 59, 999);
    await meterDays.taken(quota(80));
    clock = Date.UTC(2026, 11, 10, 0, 0, 0, 0);
    await meterDays.taken(quota(81));
    clock = Date.UTC(2026, 11, 10, 23, 0, 0, 0);
    await meterDays.taken(quota(90));
    expect(pushed).toStrictEqual([warningText.day(80), warningText.day(81)]);
  });

  it('warns at LABLO_MAIL_WARN_AT instead of 80', async () => {
    const meter50 = meter({ warnAt: 50 });
    await meter50.taken(quota(49));
    await meter50.taken(quota(50));
    await meter50.taken(quota(80));
    expect(pushed).toStrictEqual(['Lablo mail: 50 of 100 sent today. Plan the switch to ZeptoMail (runbook web.md).']);
  });
});

describe('the month’s warning', () => {
  it('warns once at 2,400 of 3,000, again the next UTC month', async () => {
    const meterMonth = meter();
    clock = Date.UTC(2026, 11, 31, 23, 59, 59, 999);
    await meterMonth.taken(quota(5, 2399));
    await meterMonth.taken(quota(6, 2400));
    await meterMonth.taken(quota(7, 2999));
    clock = Date.UTC(2027, 0, 1, 0, 0, 0, 0);
    await meterMonth.taken(quota(1, 2401));
    expect(pushed).toStrictEqual(['Lablo mail: 2,400 of 3,000 sent this month. Plan the switch to ZeptoMail (runbook web.md).', warningText.month(2401)]);
  });
});

describe('a refusal for a cap', () => {
  it('warns for its cap once, the day’s shared with the count’s', async () => {
    const capped = meter();
    await capped.capped('day');
    await capped.capped('day');
    await capped.taken(quota(100));
    await capped.capped('month');
    await capped.capped('month');
    expect(pushed).toStrictEqual([
      warningText.dayCap(),
      warningText.day(100),
      "Lablo mail: this month's cap of 3,000 is reached. Mails fail until the 1st (UTC): switch to ZeptoMail now (runbook web.md).",
    ]);
  });

  it('warns for the month’s cap again the next UTC month, and the day’s the next UTC day', async () => {
    const capped = meter();
    clock = Date.UTC(2026, 11, 31, 23, 59, 59, 999);
    await capped.capped('month');
    await capped.capped('day');
    clock = Date.UTC(2027, 0, 1, 0, 0, 0, 0);
    await capped.capped('month');
    await capped.capped('day');
    expect(pushed).toStrictEqual([warningText.monthCap(), warningText.dayCap(), warningText.monthCap(), warningText.dayCap()]);
  });
});

describe('two mails at the same moment', () => {
  it('warn once across processes: the shared limiter’s answer decides', async () => {
    const [a, b, c] = [meter(), meter(), meter()];
    await Promise.all([a.taken(quota(80, 2400)), b.taken(quota(80, 2400)), c.taken(quota(80, 2400))]);
    expect([...pushed].sort()).toStrictEqual([warningText.day(80), warningText.month(2400)].sort());
  });

  it('warn once in one process', async () => {
    const one = meter();
    await Promise.all([one.taken(quota(100)), one.taken(quota(100)), one.capped('day')]);
    expect([...pushed].sort()).toStrictEqual([warningText.day(100), warningText.dayCap()].sort());
  });

  it('warn once a process while the limiter is down, each check one line', async () => {
    const [a, b] = [meter({ limiter: () => down }), meter({ limiter: () => down })];
    await Promise.all([a.taken(quota(80, 5)), a.taken(quota(80, 5)), b.taken(quota(80, 5))]);
    expect(pushed).toStrictEqual([warningText.day(80), warningText.day(80)]);
    expect(logged.filter((line) => line.includes('check'))).toStrictEqual(Array(2).fill("warn: mail: the warning's check failed (UPSTASH_TIMEOUT)"));
  });
});

describe('a count Resend’s answer lacks', () => {
  it('is kept in the limiter under the UTC day and month, shared by every process', async () => {
    const asked: string[] = [];
    const watched: RateLimiter = {
      limit: (key, rule) => {
        asked.push(`${key} ${rule.limit} ${rule.windowMs}`);
        return limiter.limit(key, rule);
      },
      ping: () => limiter.ping(),
    };
    const [a, b] = [meter({ limiter: () => watched }), meter({ limiter: () => watched })];
    for (let i = 1; i <= 79; i++) await (i % 2 === 0 ? a : b).taken(quota(null, null));
    expect([pushed, a.today(), b.today()]).toStrictEqual([[], 78, 79]);
    expect(asked.slice(0, 2)).toStrictEqual([`mail-sent:2026-12-09 ${COUNT_CEILING} 172800000`, `mail-sent-month:2026-12 ${COUNT_CEILING} 2764800000`]);
    await a.taken(quota(null, null));
    expect(pushed).toStrictEqual([warningText.day(80)]);
    expect(asked.slice(-1)).toStrictEqual(['mail-warned:day:2026-12-09 1 172800000']);
  });

  it('is kept for the missing one only', async () => {
    const asked: string[] = [];
    const watched: RateLimiter = {
      limit: (key, rule) => {
        asked.push(key);
        return limiter.limit(key, rule);
      },
      ping: () => limiter.ping(),
    };
    await meter({ limiter: () => watched }).taken(quota(null, 12));
    await meter({ limiter: () => watched }).taken(quota(12, null));
    expect(asked).toStrictEqual(['mail-sent:2026-12-09', 'mail-sent-month:2026-12']);
  });

  it('starts again the next UTC day and month', async () => {
    const counting = meter();
    clock = Date.UTC(2026, 11, 31, 23, 59, 59, 999);
    await counting.taken(quota(null, null));
    await counting.taken(quota(null, null));
    clock = Date.UTC(2027, 0, 1, 0, 0, 0, 0);
    await counting.taken(quota(null, null));
    expect(counting.today()).toBe(1);
  });

  it('is skipped while the limiter is down or unset: no warning, one line each', async () => {
    const unset = (): RateLimiter => {
      throw new Error('on Vercel the services need UPSTASH_REDIS_REST_URL');
    };
    await expect(meter({ limiter: () => down }).taken(quota(null, null))).resolves.toBeUndefined();
    await expect(meter({ limiter: unset }).taken(quota(null, 2400))).resolves.toBeUndefined();
    expect(pushed).toStrictEqual([warningText.month(2400)]);
    expect(logged).toStrictEqual([
      'warn: mail: the count failed (UPSTASH_TIMEOUT)',
      'warn: mail: the count failed (UPSTASH_TIMEOUT)',
      'warn: mail: the count failed (Error)',
      "warn: mail: the warning's check failed (Error)",
      `warn: mail: ${warningText.month(2400)} (pushed)`,
    ]);
  });
});

describe('the push', () => {
  it('without a URL: one line, no push', async () => {
    await meter({ alert: NO_URL }).taken(quota(80));
    expect(pushed).toStrictEqual([]);
    expect(logged).toStrictEqual([`warn: mail: ${warningText.day(80)} (no push: ${NO_URL})`]);
  });

  it('that fails: one line with its kind, never tried again, and the mail goes on', async () => {
    const failing = meter({ alert: pushing(new ServiceError('NTFY_HTTP_500')) });
    await expect(failing.taken(quota(80))).resolves.toBeUndefined();
    await failing.taken(quota(81));
    expect(pushed).toStrictEqual([warningText.day(80)]);
    expect(logged).toStrictEqual([`warn: mail: ${warningText.day(80)} (the push failed: NTFY_HTTP_500)`]);
  });
});

describe('today’s count', () => {
  it('is the highest this process saw today, the cap after a day’s cap refusal, null on another day', async () => {
    const counting = meter();
    expect(counting.today()).toBeNull();
    await counting.taken(quota(57));
    await counting.taken(quota(55));
    expect(counting.today()).toBe(57);
    await counting.capped('month');
    expect(counting.today()).toBe(57);
    await counting.capped('day');
    expect(counting.today()).toBe(100);
    clock = Date.UTC(2026, 11, 10, 0, 0, 0, 0);
    expect(counting.today()).toBeNull();
    await counting.taken(quota(3));
    expect(counting.today()).toBe(3);
  });
});

describe('LABLO_MAIL_WARN_AT', () => {
  it.each([
    [undefined, 80],
    ['', 80],
    ['1', 1],
    ['50', 50],
    ['99', 99],
  ])('%j is %d', (value, count) => {
    expect(warnAtFrom({ LABLO_MAIL_WARN_AT: value })).toBe(count);
    expect(logged).toStrictEqual([]);
  });

  it.each(['0', '100', '08', '5.5', ' 50', '50 ', '-5', 'eighty'])('%j is 80, said in one line without the value', (value) => {
    expect(warnAtFrom({ LABLO_MAIL_WARN_AT: value })).toBe(80);
    expect(logged).toStrictEqual(['warn: mail: LABLO_MAIL_WARN_AT is not a whole number from 1 to 99: the warning comes at 80']);
  });
});
