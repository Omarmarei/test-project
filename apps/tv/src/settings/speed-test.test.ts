import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpeedFile, SpeedResult, SpeedRun, SpeedXhr } from './speed-test';
import { SPEED_HD_MBPS, SPEED_LIMIT_MS, SPEED_MIN_WINDOW_MS, SPEED_SD_MBPS, SPEED_UHD_MBPS, measureSpeed, speedUrl, speedVerdict } from './speed-test';

/**
 * The connection speed test's measurement (RELAY step 64a): one XHR on a fake clock. The fake
 * fires what Chromium fires: the headers (readyState 2), each chunk (readyState 3 and a progress
 * event), the end (a last progress event, readyState 4, load), and on `abort()` the request error
 * steps (readyState 4, a progress event of 0 bytes).
 */

class FakeXhr implements SpeedXhr {
  readyState = 0;
  status = 0;
  responseType: XMLHttpRequestResponseType = '';
  onreadystatechange: (() => void) | null = null;
  onprogress: ((event: { readonly loaded: number }) => void) | null = null;
  onload: ((event: { readonly loaded: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  readonly calls: string[] = [];

  open(method: string, url: string, async: boolean): void {
    this.calls.push(`open ${method} ${url} ${String(async)}`);
    this.readyState = 1;
  }
  send(): void {
    this.calls.push(`send ${this.responseType}`);
  }
  abort(): void {
    this.calls.push('abort');
    if (this.readyState === 4 || this.readyState === 0) return;
    this.readyState = 4;
    this.status = 0;
    this.onreadystatechange?.();
    this.onprogress?.({ loaded: 0 });
  }

  /** The headers arrive. */
  head(status: number): void {
    this.status = status;
    this.readyState = 2;
    this.onreadystatechange?.();
  }
  /** A chunk: `loaded` bytes so far. */
  chunk(loaded: number): void {
    this.readyState = 3;
    this.onreadystatechange?.();
    this.onprogress?.({ loaded });
  }
  /** The end: the last progress event, then load. */
  finish(loaded: number): void {
    this.onprogress?.({ loaded });
    this.loadOnly(loaded);
  }
  /** The load with no progress event before it. */
  loadOnly(loaded: number): void {
    this.readyState = 4;
    this.onreadystatechange?.();
    this.onload?.({ loaded });
  }
  fail(): void {
    this.readyState = 4;
    this.onreadystatechange?.();
    this.onerror?.();
  }
}

const START = 1_800_000_000_000;
const FILE: SpeedFile = { url: 'https://media.lablo.example/test/speed-25mb.bin', bytes: 25_000_000 };

let xhr: FakeXhr;

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  xhr = new FakeXhr();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A run on the fake XHR, timed by the fake clock from 0 as `performance.now` (the link's `t=` is `Date.now`). */
function run(file: SpeedFile = FILE): SpeedRun {
  return measureSpeed(file, { createXhr: () => xhr, now: () => Date.now() - START });
}

/** Moves the clock `ms` on (the timers with it). */
function wait(ms: number): void {
  vi.advanceTimersByTime(ms);
}

/** What the run gave by now: its result, or `pending`. */
async function outcome(speed: SpeedRun): Promise<SpeedResult | null | 'pending'> {
  return Promise.race([speed.result, Promise.resolve().then(() => 'pending' as const)]);
}

function measured(mbps: number): SpeedResult {
  return { state: 'measured', mbps };
}

describe('speedUrl', () => {
  it('adds the time, so the TV\'s own HTTP cache never answers', () => {
    expect(speedUrl('https://media.lablo.example/speed.bin', 1234)).toBe('https://media.lablo.example/speed.bin?t=1234');
    expect(speedUrl('https://media.lablo.example/speed.bin?v=2', 1234)).toBe('https://media.lablo.example/speed.bin?v=2&t=1234');
  });
});

describe('speedVerdict', () => {
  it('reads 4K from 25 Mbit/s, HD from 10, SD from 3, below that too slow', () => {
    expect([SPEED_UHD_MBPS, SPEED_HD_MBPS, SPEED_SD_MBPS]).toEqual([25, 10, 3]);
    expect(speedVerdict(400)).toBe('uhd');
    expect(speedVerdict(25)).toBe('uhd');
    expect(speedVerdict(24.99)).toBe('hd');
    expect(speedVerdict(10)).toBe('hd');
    expect(speedVerdict(9.99)).toBe('sd');
    expect(speedVerdict(3)).toBe('sd');
    expect(speedVerdict(2.99)).toBe('slow');
    expect(speedVerdict(0)).toBe('slow');
  });
});

describe('measureSpeed', () => {
  it('GETs the file as a blob, with the time added to its link, and sets no XHR timeout', () => {
    run();
    expect(xhr.calls).toEqual([`open GET ${FILE.url}?t=${START} true`, 'send blob']);
  });

  it('measures from the first bytes to the load: the set-up and the first answer stay out', async () => {
    const speed = run();
    wait(300);
    xhr.head(200);
    xhr.chunk(100_000);
    wait(4000);
    xhr.chunk(6_100_000);
    expect(await outcome(speed)).toBe('pending');
    xhr.finish(10_100_000);
    // 10,000,000 bytes in 4 s.
    expect(await outcome(speed)).toEqual(measured(20));
    expect(xhr.calls.slice(2)).toEqual(['abort']);
  });

  it('ignores progress of 0 bytes: the window starts at the first byte', async () => {
    const speed = run();
    xhr.head(200);
    wait(1000);
    xhr.chunk(0);
    wait(1000);
    xhr.chunk(1_000_000);
    wait(2000);
    xhr.finish(6_000_000);
    // 5,000,000 bytes in 2 s (not 6,000,000 in 3 s).
    expect(await outcome(speed)).toEqual(measured(20));
  });

  it('ends at the file\'s size, before its load, and aborts', async () => {
    const speed = run({ url: FILE.url, bytes: 1_000_000 });
    xhr.head(200);
    xhr.chunk(100_000);
    wait(600);
    xhr.chunk(999_999);
    expect(await outcome(speed)).toBe('pending');
    wait(100);
    xhr.chunk(1_000_000);
    // 900,000 bytes in 0.7 s.
    expect(await outcome(speed)).toEqual(measured((900_000 * 8) / 700_000));
    expect(xhr.calls.slice(2)).toEqual(['abort']);
  });

  it(`ends at ${SPEED_LIMIT_MS / 1000} s with the bytes so far, and aborts`, async () => {
    expect([SPEED_LIMIT_MS, SPEED_MIN_WINDOW_MS]).toEqual([8000, 500]);
    const speed = run();
    xhr.head(200);
    wait(500);
    xhr.chunk(500_000);
    wait(6000);
    xhr.chunk(3_500_000);
    wait(SPEED_LIMIT_MS - 6501);
    expect(await outcome(speed)).toBe('pending');
    expect(xhr.calls).toHaveLength(2);
    wait(1);
    // 3,000,000 bytes in 6 s: the last sample, not the deadline.
    expect(await outcome(speed)).toEqual(measured(4));
    expect(xhr.calls.slice(2)).toEqual(['abort']);
  });

  it(`takes the whole time from the send when the window is under ${SPEED_MIN_WINDOW_MS} ms`, async () => {
    const short = run();
    wait(100);
    xhr.head(200);
    xhr.chunk(500_000);
    wait(SPEED_MIN_WINDOW_MS - 1);
    xhr.finish(2_000_000);
    // 2,000,000 bytes in 0.599 s from the send.
    expect(await outcome(short)).toEqual(measured((2_000_000 * 8) / 599_000));

    xhr = new FakeXhr();
    const enough = run();
    wait(100);
    xhr.head(200);
    xhr.chunk(500_000);
    wait(SPEED_MIN_WINDOW_MS);
    xhr.finish(2_000_000);
    // 1,500,000 bytes in 0.5 s from the first sample.
    expect(await outcome(enough)).toEqual(measured(24));
  });

  it('reads a load with no progress event before it (a small file at once)', async () => {
    const speed = run();
    wait(250);
    xhr.head(200);
    xhr.loadOnly(1_000_000);
    expect(await outcome(speed)).toEqual(measured(32));
  });

  it('never divides by no time: a load in the same millisecond as the send counts 1 ms', async () => {
    const speed = run();
    xhr.head(200);
    xhr.finish(1000);
    expect(await outcome(speed)).toEqual(measured(8));
  });

  it('fails at the headers on a status outside 2xx, and aborts before the body', async () => {
    for (const status of [404, 199, 300, 503]) {
      xhr = new FakeXhr();
      const speed = run();
      xhr.head(status);
      expect(await outcome(speed)).toEqual({ state: 'failed', why: 'status', status });
      expect(xhr.calls.slice(2)).toEqual(['abort']);
    }
    for (const status of [200, 299]) {
      xhr = new FakeXhr();
      const speed = run();
      xhr.head(status);
      expect(await outcome(speed)).toBe('pending');
    }
  });

  it('fails on a network error (offline, DNS, CORS)', async () => {
    const speed = run();
    wait(40);
    xhr.fail();
    expect(await outcome(speed)).toEqual({ state: 'failed', why: 'network', status: 0 });
  });

  it(`fails with no data when no byte came by ${SPEED_LIMIT_MS / 1000} s, or the file is empty`, async () => {
    const stalled = run();
    xhr.head(200);
    wait(SPEED_LIMIT_MS);
    expect(await outcome(stalled)).toEqual({ state: 'failed', why: 'no-data', status: 0 });
    expect(xhr.calls.slice(2)).toEqual(['abort']);

    xhr = new FakeXhr();
    const empty = run();
    xhr.head(200);
    xhr.finish(0);
    expect(await outcome(empty)).toEqual({ state: 'failed', why: 'no-data', status: 0 });
  });

  it('cancels: aborts once, gives null, and nothing after counts', async () => {
    const speed = run();
    xhr.head(200);
    xhr.chunk(1_000_000);
    speed.cancel();
    expect(await outcome(speed)).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    xhr.finish(2_000_000);
    speed.cancel();
    wait(SPEED_LIMIT_MS);
    expect(await outcome(speed)).toBeNull();
    expect(xhr.calls.slice(2)).toEqual(['abort']);
  });

  it('aborts once: the deadline after a result does nothing', async () => {
    const speed = run();
    xhr.head(200);
    xhr.chunk(1_000_000);
    wait(1000);
    xhr.finish(3_000_000);
    expect(await outcome(speed)).toEqual(measured(16));
    expect(vi.getTimerCount()).toBe(0);
    wait(SPEED_LIMIT_MS);
    xhr.fail();
    expect(await outcome(speed)).toEqual(measured(16));
    expect(xhr.calls.slice(2)).toEqual(['abort']);
  });
});
