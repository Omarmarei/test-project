import { describe, expect, it, vi } from 'vitest';
import { alertFrom, NTFY_TIMEOUT_MS, NtfyAlert } from '../src/server/ntfy-alert';
import { ServiceError } from '../src/server/service-request';

/**
 * The mail warning's push (decision 17, RELAY step 88b), against a fake `fetch` only: nothing here
 * reaches ntfy. The topic is the secret, so no error or reason may show it.
 */

const TOPIC = 'made_up_topic_88b-Xq7';
const URL = `https://ntfy.sh/${TOPIC}`;
const TEXT = 'Lablo mail: 80 of 100 sent today. Plan the switch to ZeptoMail (runbook web.md).';

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

/** A fake `fetch` that writes each call down and answers with `answer`. */
function answering(answer: () => Response | Promise<Response>): { readonly post: typeof fetch; readonly calls: Call[] } {
  const calls: Call[] = [];
  const post = ((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return Promise.resolve().then(answer);
  }) as typeof fetch;
  return { post, calls };
}

/** What `push` rejected with. */
async function failure(promise: Promise<void>): Promise<ServiceError> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ServiceError);
  expect(String((error as Error).message)).not.toContain(TOPIC);
  return error as ServiceError;
}

describe('the push', () => {
  it('is one POST of the text, as plain text, to the topic URL: no redirect, no cache, a time limit', async () => {
    const { post, calls } = answering(() => new Response('{"id":"x"}', { status: 200 }));
    await new NtfyAlert(URL, post).push(TEXT);
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call!.url).toBe(URL);
    expect({ ...call!.init, signal: undefined }).toStrictEqual({
      method: 'POST',
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: TEXT,
      redirect: 'error',
      cache: 'no-store',
      signal: undefined,
    });
    expect(call!.init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([200, 500])('reads the answer to its end (%d), so the connection goes back to the pool', async (status) => {
    const answer = new Response('{"id":"x"}', { status });
    await new NtfyAlert(URL, answering(() => answer).post).push(TEXT).catch(() => undefined);
    expect(answer.bodyUsed).toBe(true);
  });

  it.each([400, 403, 429, 500, 302])('fails with NTFY_HTTP_%d, never the URL', async (status) => {
    const { post } = answering(() => new Response(`refused ${TOPIC}`, { status }));
    expect((await failure(new NtfyAlert(URL, post).push(TEXT))).code).toBe(`NTFY_HTTP_${status}`);
  });

  it('fails with NTFY_NETWORK or NTFY_TIMEOUT, never the URL', async () => {
    const network = answering(() => Promise.reject(new TypeError(`fetch failed: ${URL}`)));
    expect((await failure(new NtfyAlert(URL, network.post).push(TEXT))).code).toBe('NTFY_NETWORK');
    const late = answering(() => Promise.reject(Object.assign(new Error(`timed out: ${URL}`), { name: 'TimeoutError' })));
    expect((await failure(new NtfyAlert(URL, late.post).push(TEXT))).code).toBe('NTFY_TIMEOUT');
  });

  it('waits at most 5 s for an answer', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    try {
      await new NtfyAlert(URL, answering(() => new Response(null, { status: 200 })).post).push(TEXT);
      expect(NTFY_TIMEOUT_MS).toBe(5_000);
      expect(timeout.mock.calls).toStrictEqual([[NTFY_TIMEOUT_MS]]);
    } finally {
      timeout.mockRestore();
    }
  });
});

describe('LABLO_ALERT_NTFY_URL', () => {
  it('gives the push for a topic URL on ntfy.sh', async () => {
    const { post, calls } = answering(() => new Response(null, { status: 200 }));
    const alert = alertFrom({ LABLO_ALERT_NTFY_URL: URL }, post);
    expect(alert).toBeInstanceOf(NtfyAlert);
    await (alert as NtfyAlert).push(TEXT);
    expect(calls.map((call) => call.url)).toStrictEqual([URL]);
    expect(alertFrom({ LABLO_ALERT_NTFY_URL: `https://ntfy.sh/${'a'.repeat(64)}` })).toBeInstanceOf(NtfyAlert);
  });

  it('says it is not set when it is unset or empty', () => {
    expect(alertFrom({})).toBe('LABLO_ALERT_NTFY_URL is not set');
    expect(alertFrom({ LABLO_ALERT_NTFY_URL: '' })).toBe('LABLO_ALERT_NTFY_URL is not set');
  });

  it.each([
    `http://ntfy.sh/${TOPIC}`,
    'https://ntfy.sh/',
    'https://ntfy.sh',
    `https://ntfy.sh/${TOPIC}/json`,
    `https://ntfy.sh/${TOPIC}?title=x`,
    `https://ntfy.sh/${TOPIC}#x`,
    `https://ntfy.sh/${TOPIC}/`,
    `https://NTFY.SH/${TOPIC}`,
    `https://ntfy.sh:443/${TOPIC}`,
    `https://user@ntfy.sh/${TOPIC}`,
    `https://ntfy.sh.example.com/${TOPIC}`,
    `https://example.com/${TOPIC}`,
    `https://ntfy.sh/${TOPIC}.x`,
    `https://ntfy.sh/${'a'.repeat(65)}`,
    ` https://ntfy.sh/${TOPIC}`,
    `https://ntfy.sh/${TOPIC}\n`,
  ])('refuses %j, naming the variable and never the value', (value) => {
    const reason = alertFrom({ LABLO_ALERT_NTFY_URL: value });
    expect(reason).toBe('LABLO_ALERT_NTFY_URL is not a topic URL on ntfy.sh');
    expect(() => new NtfyAlert(value)).toThrow(new RangeError('not a topic URL on ntfy.sh'));
  });
});
