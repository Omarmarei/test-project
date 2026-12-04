import { signal } from '@preact/signals';
import type { RelayAnswer, RelayRequest } from '@lablo/data/client';
import { describe, expect, it } from 'vitest';
import type { RemoteFile } from '../remote/remote';
import { serveHelpers } from './helper-serve';
import type { RemoteFileHost } from './remote-file';

/**
 * Main's way to remote.js's answers to a helper's requests (RELAY step 79d1), over a stand-in
 * host: its quiet loads wait for the test.
 */

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function setup(withHost = true) {
  const heard: unknown[] = [];
  const file = {
    helpers: {
      request: (id: number, body: RelayRequest, answer: (body: RelayAnswer) => void) => {
        heard.push(['request', id, body.n]);
        answer({ k: 'ack', re: body.n });
      },
      left: (id: number) => heard.push(['left', id]),
    },
  } as unknown as RemoteFile;
  const loaded = signal<RemoteFile | null>(null);
  const loads: Array<(ok: boolean) => void> = [];
  const host = {
    file: {
      loaded,
      fetch: () =>
        new Promise<RemoteFile | null>((resolve) => {
          loads.push((ok) => {
            if (ok) loaded.value = file;
            resolve(ok ? file : null);
          });
        }),
    },
  } as unknown as Pick<RemoteFileHost, 'file'>;
  const serve = serveHelpers(signal(withHost ? host : null));
  const answers: unknown[] = [];
  const ask = (id: number, n: number): void => serve.request(id, { k: 'lineup', n, of: { t: 'sources' }, from: 0 }, (answer) => answers.push([id, answer]));
  return { serve, ask, answers, heard, loads, loaded, file };
}

describe("main's way to a helper's answers (step 79d1)", () => {
  it('refuses at once with no live screen to hold remote.js (onboarding)', () => {
    const t = setup(false);
    t.ask(1, 4);
    t.serve.left(1);
    expect(t.answers).toEqual([[1, { k: 'ack', re: 4, why: 'refused' }]]);
    expect(t.heard).toEqual([]);
  });

  it("hands each request and end to remote.js at once when it is in", () => {
    const t = setup();
    t.loaded.value = t.file;
    t.ask(2, 5);
    t.serve.left(2);
    expect(t.heard).toEqual([
      ['request', 2, 5],
      ['left', 2],
    ]);
    expect(t.answers).toEqual([[2, { k: 'ack', re: 5 }]]);
    expect(t.loads).toEqual([]);
  });

  it('loads remote.js quietly for a request, then hands it over; an end that came meanwhile follows it', async () => {
    const t = setup();
    t.ask(1, 4);
    t.serve.left(1);
    expect(t.loads).toHaveLength(1);
    expect(t.heard).toEqual([]);
    t.loads[0]!(true);
    await flush();
    expect(t.heard).toEqual([
      ['request', 1, 4],
      ['left', 1],
    ]);
  });

  it('refuses a request whose load fails, and the next request asks again', async () => {
    const t = setup();
    t.ask(1, 4);
    t.serve.left(1);
    t.loads[0]!(false);
    await flush();
    expect(t.answers).toEqual([[1, { k: 'ack', re: 4, why: 'refused' }]]);
    expect(t.heard).toEqual([]);
    t.ask(3, 6);
    expect(t.loads).toHaveLength(2);
  });

  it('loads nothing for an end when remote.js is not in and no request waits for it', () => {
    const t = setup();
    t.serve.left(1);
    expect([t.loads, t.heard]).toEqual([[], []]);
  });
});
