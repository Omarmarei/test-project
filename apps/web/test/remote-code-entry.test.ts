import type { RemoteTargetResponse } from '@lablo/protocol/relay';
import { describe, expect, it, vi } from 'vitest';
import type { ApiResult, Fetcher, RemoteApi } from '../src/phone/api';
import { createRemoteApi, DEFAULT_RETRY_AFTER_S } from '../src/phone/api';
import { remoteFragment, submitRemoteCode } from '../src/remote/code-entry';
import { readRemoteFragment } from '../src/remote/fragment';
import type { RemoteEvent, RemoteState } from '../src/remote/state';
import { CODE_VIEW, initialRemoteState, reduceRemote } from '../src/remote/state';

/**
 * The remote page's typed code (RELAY step 78a2a, ADR-017 "The typed code"): the lookup on the
 * page's own origin, the field's views, and the flow from a typed code to the room's link (the
 * fragment a QR's link would carry).
 */

const ROOM = 'R'.repeat(21) + 'A';
const KEY = 'K'.repeat(42) + 'E';
const TARGET: RemoteTargetResponse = { room: ROOM, tvPk: KEY, exp: 1_800_000_000_000 };

function run(state: RemoteState, ...events: RemoteEvent[]): RemoteState {
  return events.reduce(reduceRemote, state);
}

const start = initialRemoteState('en');
const field = run(start, { type: 'code' });
const typed = (input: string): RemoteState => run(field, { type: 'codeInput', input });
const busy = run(typed('7k3m-q9xd'), { type: 'codeSubmit' });

describe('the lookup', () => {
  function fetcherOf(response: Response | Error): { fetcher: Fetcher; calls: [string, RequestInit][] } {
    const calls: [string, RequestInit][] = [];
    return {
      calls,
      fetcher: async (path, init) => {
        calls.push([path, init]);
        if (response instanceof Error) throw response;
        return response;
      },
    };
  }

  it('asks the page’s own origin for the code, privately, and reads the answer with its schema', async () => {
    const { fetcher, calls } = fetcherOf(Response.json(TARGET));
    expect(await createRemoteApi(fetcher).target('7K3MQ9XD')).toStrictEqual({ ok: true, value: TARGET });
    expect(calls).toStrictEqual([['/v1/remote/7K3MQ9XD', { method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }]]);
  });

  it.each([
    ['404', new Response('{}', { status: 404 }), { ok: false, error: 'gone' }],
    ['429 with Retry-After', new Response('{}', { status: 429, headers: { 'retry-after': '125' } }), { ok: false, error: 'limited', retryAfterS: 125 }],
    ['429 without', new Response('{}', { status: 429 }), { ok: false, error: 'limited', retryAfterS: DEFAULT_RETRY_AFTER_S }],
    ['503', new Response('{}', { status: 503 }), { ok: false, error: 'network' }],
    ['a body that is no target', Response.json({ room: ROOM }), { ok: false, error: 'network' }],
    ['a body that is no JSON', new Response('<html>'), { ok: false, error: 'network' }],
    ['no connection', new TypeError('Failed to fetch'), { ok: false, error: 'network' }],
  ])('turns %s into its failure', async (_, response, expected) => {
    expect(await createRemoteApi(fetcherOf(response).fetcher).target('7K3MQ9XD')).toStrictEqual(expected);
  });

  it('puts only a well-formed code in a URL', () => {
    const { fetcher, calls } = fetcherOf(Response.json(TARGET));
    for (const code of ['7k3mq9xd', '7K3M-Q9XD', '7K3MQ9X', '../pair', 'IIIIIIII']) expect(() => createRemoteApi(fetcher).target(code)).toThrow(RangeError);
    expect(calls).toStrictEqual([]);
  });
});

describe('the field', () => {
  it('shows when the page has no link, or after a broken one; nothing else opens it', () => {
    expect(field.view).toStrictEqual({ kind: 'code', input: '', busy: false, error: null, retryAfterS: 0 });
    expect(field.view).toStrictEqual(CODE_VIEW);
    expect(run(start, { type: 'bad' }, { type: 'code' }).view).toStrictEqual(CODE_VIEW);
    const joined = run(start, { type: 'join' });
    expect(reduceRemote(joined, { type: 'code' })).toBe(joined);
    const ended = run(joined, { type: 'ended', why: 'gone' });
    expect(reduceRemote(ended, { type: 'code' })).toBe(ended);
    // A second `code` on the field keeps what was typed.
    expect(reduceRemote(typed('7K3M'), { type: 'code' }).view).toMatchObject({ input: '7K3M' });
  });

  it('takes what is typed, clearing an error, but not while the code is being checked', () => {
    const wrong = run(typed('7K3'), { type: 'codeSubmit' });
    expect(wrong.view).toMatchObject({ kind: 'code', input: '7K3', busy: false, error: 'format' });
    expect(reduceRemote(wrong, { type: 'codeInput', input: '7K3M' }).view).toMatchObject({ input: '7K3M', error: null });
    expect(reduceRemote(busy, { type: 'codeInput', input: 'X' })).toBe(busy);
    expect(reduceRemote(start, { type: 'codeInput', input: 'X' })).toBe(start);
  });

  it('checks a code that can be one (lower case, a dash, O for 0), and refuses one that can’t', () => {
    expect(busy.view).toMatchObject({ kind: 'code', input: '7k3m-q9xd', busy: true, error: null });
    expect(run(typed('7k3m q9xo'), { type: 'codeSubmit' }).view).toMatchObject({ busy: true });
    for (const input of ['', '7K3MQ9X', '7K3MQ9XDD', 'U7K3MQ9X', '7K3M_Q9X']) expect(run(typed(input), { type: 'codeSubmit' }).view).toMatchObject({ busy: false, error: 'format' });
    expect(reduceRemote(busy, { type: 'codeSubmit' })).toBe(busy);
    expect(reduceRemote(start, { type: 'codeSubmit' })).toBe(start);
  });

  it('stays busy on a code found (the room loads next), and says why one wasn’t', () => {
    const answer = (result: ApiResult<RemoteTargetResponse>, code = '7K3MQ9XD'): RemoteState => reduceRemote(busy, { type: 'codeAnswer', code, result });
    expect(answer({ ok: true, value: TARGET })).toBe(busy);
    expect(answer({ ok: false, error: 'gone' }).view).toStrictEqual({ kind: 'code', input: '7k3m-q9xd', busy: false, error: 'unknown', retryAfterS: 0 });
    expect(answer({ ok: false, error: 'limited', retryAfterS: 125 }).view).toStrictEqual({ kind: 'code', input: '7k3m-q9xd', busy: false, error: 'limited', retryAfterS: 125 });
    expect(answer({ ok: false, error: 'network' }).view).toMatchObject({ busy: false, error: 'network' });
    expect(answer({ ok: false, error: 'conflict' }).view).toMatchObject({ busy: false, error: 'network' });
    // An answer for another code, or with nothing being checked, changes nothing.
    expect(answer({ ok: false, error: 'gone' }, '7K3MQ9XE')).toBe(busy);
    const idle = typed('7K3MQ9XD');
    expect(reduceRemote(idle, { type: 'codeAnswer', code: '7K3MQ9XD', result: { ok: false, error: 'gone' } })).toBe(idle);
  });

  it('isn’t moved by the client’s events, which can’t come before a room opens', () => {
    for (const event of [
      { type: 'join' },
      { type: 'link', connected: true, tv: true },
      { type: 'hello', sas: '123456' },
      { type: 'taken', sas: '123456' },
      { type: 'ended', why: 'gone' },
    ] as const) {
      expect([event.type, reduceRemote(field, event)]).toStrictEqual([event.type, field]);
    }
    expect(reduceRemote(field, { type: 'lang', lang: 'ar' })).toStrictEqual({ lang: 'ar', view: field.view });
  });
});

describe('a typed code', () => {
  function setup(result: ApiResult<RemoteTargetResponse>) {
    const events: RemoteEvent[] = [];
    const opened: string[] = [];
    const target = vi.fn<RemoteApi['target']>(async () => result);
    return { events, opened, target, deps: { api: { target }, dispatch: (event: RemoteEvent) => events.push(event), open: (fragment: string) => opened.push(fragment) } };
  }

  it('opens the room the server names as a QR’s link would: its fragment', async () => {
    const s = setup({ ok: true, value: TARGET });
    await submitRemoteCode(typed(' 7k3m-q9xd '), s.deps);
    expect(s.target.mock.calls).toStrictEqual([['7K3MQ9XD']]);
    expect(s.events).toStrictEqual([{ type: 'codeSubmit' }, { type: 'codeAnswer', code: '7K3MQ9XD', result: { ok: true, value: TARGET } }]);
    expect(s.opened).toStrictEqual([`r=${ROOM}&k=${KEY}`]);
    expect(readRemoteFragment(`#${s.opened[0]}`)).toStrictEqual({ room: ROOM, key: KEY });
  });

  it('opens nothing for a failure, and asks nothing for what can’t be a code', async () => {
    const failed = setup({ ok: false, error: 'gone' });
    await submitRemoteCode(typed('7K3MQ9XD'), failed.deps);
    expect(failed.events).toStrictEqual([{ type: 'codeSubmit' }, { type: 'codeAnswer', code: '7K3MQ9XD', result: { ok: false, error: 'gone' } }]);
    expect(failed.opened).toStrictEqual([]);
    const format = setup({ ok: true, value: TARGET });
    await submitRemoteCode(typed('7K3'), format.deps);
    expect(format.events).toStrictEqual([{ type: 'codeSubmit' }]);
    expect(format.target).not.toHaveBeenCalled();
  });

  it('does nothing while a code is being checked, or off the field', async () => {
    const s = setup({ ok: true, value: TARGET });
    await submitRemoteCode(busy, s.deps);
    await submitRemoteCode(start, s.deps);
    expect([s.events, s.opened, s.target.mock.calls]).toStrictEqual([[], [], []]);
  });

  it('writes the fragment as `r=<room>&k=<key>`', () => {
    expect(remoteFragment(ROOM, KEY)).toBe(`r=${ROOM}&k=${KEY}`);
  });
});
