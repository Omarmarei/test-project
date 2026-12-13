import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PaymentEvent } from '../src/server/payment-alerts';
import { EVENT_PUSHES_A_DAY, eventText, MORE_TODAY, PaymentAlerts } from '../src/server/payment-alerts';
import type { RateLimiter } from '../src/server/rate-limit';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { ServiceError } from '../src/server/service-request';

/**
 * The sale, refund and payment-issue pushes (RELAY step 94f6a) with a fake push and the memory
 * limiter: nothing here reaches ntfy. At most 50 a Cairo day, then one "more today" push; the
 * words never carry an email, a code, a household or a TV id.
 */

const SALE: PaymentEvent = { kind: 'sale', product: 'home', channel: 'web', country: 'SA', amount: '99.99', currency: 'SAR', usd: '26.66' };

/** 10:00 in Cairo (UTC+2) on 2031-03-10. */
const MORNING = Date.UTC(2031, 2, 10, 8, 0);

function setup(options: { readonly limiter?: RateLimiter; readonly alert?: string; readonly fail?: boolean } = {}) {
  let clock = MORNING;
  const pushed: string[] = [];
  const alert =
    options.alert ??
    ({
      push: (text: string) => {
        pushed.push(text);
        return options.fail === true ? Promise.reject(new ServiceError('NTFY_HTTP_429')) : Promise.resolve();
      },
    } as const);
  const limiter = options.limiter ?? new MemoryRateLimiter({ now: () => clock });
  const alerts = new PaymentAlerts({ limiter: () => limiter, alert, now: () => clock });
  return { alerts, pushed, at: (ms: number) => (clock = ms) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the words', () => {
  it('say what happened, the product, the channel, the country and the amount', () => {
    expect(eventText(SALE)).toBe('Lablo sale: home, web, SA, 99.99 SAR');
    expect(eventText({ ...SALE, kind: 'refund', channel: 'lg', amount: null, currency: null })).toBe('Lablo refund: home, lg, SA, US$26.66');
    expect(eventText({ ...SALE, kind: 'refund', channel: null, country: null, amount: null, currency: null, usd: null })).toBe('Lablo refund: home, channel not known, country not known, amount not known');
    expect(eventText({ ...SALE, test: true })).toBe('Lablo test sale: home, web, SA, 99.99 SAR');
    expect(eventText({ kind: 'issue', issue: 'paid_twice', store: 'paymentwall' })).toBe("Lablo payment issue: paid_twice (paymentwall). Refund or apply it from the panel's home.");
  });
});

describe('the day’s limit', () => {
  it(`pushes ${EVENT_PUSHES_A_DAY} events a Cairo day, then one “more today”, then nothing until Cairo’s next day`, async () => {
    const { alerts, pushed, at } = setup();
    for (let i = 0; i < EVENT_PUSHES_A_DAY + 5; i += 1) await alerts.push(SALE);
    expect(pushed).toHaveLength(EVENT_PUSHES_A_DAY + 1);
    expect(pushed.slice(0, EVENT_PUSHES_A_DAY).every((text) => text === eventText(SALE))).toBe(true);
    expect(pushed[EVENT_PUSHES_A_DAY]).toBe(MORE_TODAY);
    // 23:59 Cairo is still the day; 00:01 Cairo (22:01 UTC) is the next.
    at(Date.UTC(2031, 2, 10, 21, 59));
    await alerts.push(SALE);
    expect(pushed).toHaveLength(EVENT_PUSHES_A_DAY + 1);
    at(Date.UTC(2031, 2, 10, 22, 1));
    await alerts.push({ kind: 'issue', issue: 'blocked', store: 'samsung' });
    expect(pushed.at(-1)).toBe("Lablo payment issue: blocked (samsung). Refund or apply it from the panel's home.");
  });

  it('pushes anyway while the limiter is down, logging only the error’s kind', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const down: RateLimiter = { limit: () => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.1:6379')), ping: () => Promise.resolve() };
    const { alerts, pushed } = setup({ limiter: down });
    await alerts.push(SALE);
    expect(pushed).toStrictEqual([eventText(SALE)]);
    expect(warn.mock.calls.flat().join(' ')).toMatch(/the day's count failed \(Error\); pushed anyway/);
    expect(warn.mock.calls.flat().join(' ')).not.toContain('10.0.0.1');
  });
});

describe('a push that can’t go', () => {
  it('is logged by the reason there is no push, and by the error’s kind when it fails; never rejects, never retried', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const unset = setup({ alert: 'LABLO_ALERT_NTFY_URL is not set' });
    await expect(unset.alerts.push(SALE)).resolves.toBeUndefined();
    expect(warn).toHaveBeenLastCalledWith('alerts: a sale was not pushed (LABLO_ALERT_NTFY_URL is not set)');
    const failing = setup({ fail: true });
    await expect(failing.alerts.push(SALE)).resolves.toBeUndefined();
    expect(failing.pushed).toHaveLength(1);
    expect(warn).toHaveBeenLastCalledWith('alerts: a sale push failed (NTFY_HTTP_429)');
    // The log never carries the line itself.
    expect(warn.mock.calls.flat().join(' ')).not.toContain('99.99');
  });
});
