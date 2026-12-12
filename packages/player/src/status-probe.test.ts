import { describe, expect, it } from 'vitest';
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
