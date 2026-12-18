import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProbeXhr } from './status-probe';
import { PROBE_TIMEOUT_MS, createStatusCheck } from './status-probe';

const URL1 = 'http://panel.example:8080/live/u/p/101.ts';

/** An XHR the test drives: `answer` moves it to the headers with a status, `fail` errors it. */
class StubXhr implements ProbeXhr {
  readyState = 0;
  status = 0;
  responseURL = '';
  timeout = 0;
  onreadystatechange: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  readonly log: string[] = [];

  open(method: string, url: string, async: boolean): void {
    this.log.push(`open ${method} ${url} ${String(async)}`);
    this.readyState = 1;
  }

  send(): void {
    this.log.push(`send timeout=${String(this.timeout)}`);
  }

  abort(): void {
    this.log.push('abort');
    this.readyState = 4;
    this.status = 0;
    this.onreadystatechange?.();
  }

  answer(status: number): void {
    this.readyState = 2;
    this.status = status;
    this.onreadystatechange?.();
  }
}

describe('createStatusCheck (RELAY step 42b)', () => {
  it("answers the final status from the headers and aborts the body's download", async () => {
    const xhr = new StubXhr();
    const check = createStatusCheck({ createXhr: () => xhr });
    const status = check(URL1);
    xhr.answer(404);
    await expect(status).resolves.toBe(404);
    expect(xhr.log).toEqual([`open GET ${URL1} true`, `send timeout=${String(PROBE_TIMEOUT_MS)}`, 'abort']);
  });

  it('answers null without an answer: an error, the timeout, status 0, or no XHR at all', async () => {
    const errored = new StubXhr();
    const a = createStatusCheck({ createXhr: () => errored })(URL1);
    errored.onerror?.();
    await expect(a).resolves.toBeNull();
    const late = new StubXhr();
    const b = createStatusCheck({ createXhr: () => late, timeoutMs: 1200 })(URL1);
    expect(late.timeout).toBe(1200);
    late.ontimeout?.();
    await expect(b).resolves.toBeNull();
    const blocked = new StubXhr();
    const c = createStatusCheck({ createXhr: () => blocked })(URL1);
    blocked.answer(0);
    await expect(c).resolves.toBeNull();
    // Node has no XMLHttpRequest: the default XHR can't be made.
    await expect(createStatusCheck()(URL1)).resolves.toBeNull();
    const throwing = createStatusCheck({
      createXhr: () => {
        throw new Error('no XHR here');
      },
    });
    await expect(throwing(URL1)).resolves.toBeNull();
  });
});

/** A routed answer's headers, as Android's shell sends them. */
class RoutedXhr extends StubXhr {
  headers: Record<string, string> = {};
  getResponseHeader(name: string): string | null {
    return this.headers[name.toLowerCase()] ?? null;
  }
}

describe("probeUrl in Android's build: through the native route (step 101d)", () => {
  const ROUTE = 'https://appassets.androidplatform.net/net/?u=';
  beforeEach(() => {
    vi.stubGlobal('__NET_ROUTE__', ROUTE);
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("asks the route and answers the provider's status and last address", async () => {
    const { probeUrl } = await import('./status-probe');
    const xhr = new RoutedXhr();
    const answer = probeUrl(URL1, xhr, 1000);
    xhr.headers = { 'x-lablo-status': '404', 'x-lablo-final-url': 'http://cdn.example/101.ts' };
    xhr.responseURL = ROUTE + encodeURIComponent(URL1);
    xhr.answer(200);
    await expect(answer).resolves.toEqual({ status: 404, finalUrl: 'http://cdn.example/101.ts' });
    expect(xhr.log[0]).toBe(`open GET ${ROUTE}${encodeURIComponent(URL1)} true`);
    expect(xhr.log).toContain('abort');
  });

  it('answers null when the route itself found no server', async () => {
    const { createStatusCheck: check } = await import('./status-probe');
    const xhr = new RoutedXhr();
    const status = check({ createXhr: () => xhr })(URL1);
    xhr.headers = { 'x-lablo-error': 'net' };
    xhr.answer(502);
    await expect(status).resolves.toBeNull();
  });
});
