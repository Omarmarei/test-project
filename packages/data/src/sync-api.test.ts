// The sync API as the TV calls it (RELAY step 80e1a, ADR-018 §C and §D): the bodies written by
// hand, the answers checked by hand to the same verdicts as the protocol's zod schemas, and each
// refusal (gone, too large, a status, no connection, the time limit, an answer that isn't the wire's).

import { SYNC_CT_MAX_BYTES, SYNC_REV_MAX, SYNC_SLOTS_MAX, syncPullRequestSchema, syncPullResponseSchema, syncPushRequestSchema, syncPushResponseSchema } from '@lablo/protocol/sync';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ByteRequest, ByteResponse, ByteTransport } from './bytes';
import { NetworkError } from './bytes';
import type { PushSlot, SyncProof } from './sync-api';
import { SYNC_ANSWER_MAX_BYTES, SYNC_TIMEOUT_MS, SyncApi, pullBody, pushBody, readPullAnswer, readPushAnswer } from './sync-api';
import type { Clock } from './throttle';

const BASE = 'http://api.test:8091';
const ID = (c: string): string => c.repeat(42) + 'E';
const PROOF: SyncProof = { tvId: ID('T'), secret: ID('S'), householdId: ID('H'), auth: ID('A') };
const ENVELOPE = { v: 1 as const, nonce: 'N'.repeat(32), ct: 'Q'.repeat(22) };
const SLOT1 = ID('a');
const SLOT2 = ID('b');

/** A clock whose sleeps end only when the test says. */
function manualClock() {
  const sleepers: (() => void)[] = [];
  const clock: Clock = { now: () => 0, sleep: () => new Promise<void>((resolve) => sleepers.push(resolve)) };
  return { clock, expire: () => sleepers.splice(0).forEach((wake) => wake()) };
}

interface Script {
  status?: number;
  text?: string;
  bytes?: Uint8Array;
  reject?: boolean;
  hang?: boolean;
  failRead?: boolean;
}

function transport(script: Script) {
  const seen: { url: string; request: ByteRequest }[] = [];
  const state = { cancelled: 0 };
  const t: ByteTransport = {
    get(url: string, request: ByteRequest = {}): Promise<ByteResponse> {
      seen.push({ url, request });
      if (script.reject === true) return Promise.reject(new NetworkError());
      if (script.hang === true) return new Promise<ByteResponse>(() => undefined);
      const body = script.bytes ?? new TextEncoder().encode(script.text ?? '');
      let done = false;
      return Promise.resolve({
        status: script.status ?? 200,
        header: () => null,
        read() {
          if (script.failRead === true) return Promise.reject(new NetworkError());
          if (done) return Promise.resolve(null);
          done = true;
          return Promise.resolve(body);
        },
        cancel() {
          state.cancelled += 1;
        },
      } as ByteResponse);
    },
  };
  return { t, seen, state };
}

function api(script: Script) {
  const { clock, expire } = manualClock();
  const tr = transport(script);
  return { api: new SyncApi(tr.t, clock), expire, ...tr };
}

describe('the bodies', () => {
  it('writes a pull the server reads: the proof and the revisions this TV has', () => {
    const body = pullBody(PROOF, { [SLOT1]: 3, [SLOT2]: 1 });
    const parsed = syncPullRequestSchema.parse(JSON.parse(body));
    expect(parsed).toEqual({ ...PROOF, have: { [SLOT1]: 3, [SLOT2]: 1 } });
    expect(syncPullRequestSchema.parse(JSON.parse(pullBody(PROOF, {})))).toEqual({ ...PROOF, have: {} });
  });

  it('writes a push the server reads: per slot, its base and envelope', () => {
    const slots: Record<string, PushSlot> = { [SLOT1]: { base: 0, envelope: ENVELOPE }, [SLOT2]: { base: 7, envelope: { ...ENVELOPE, ct: 'R'.repeat(23) + 'A' } } };
    expect(syncPushRequestSchema.parse(JSON.parse(pushBody(PROOF, slots)))).toEqual({ ...PROOF, slots });
  });
});

describe('the answers, checked as the wire has them', () => {
  const pulled = { rev: 2, at: 5, envelope: ENVELOPE };

  it('reads a pull and a push as the schemas do, and drops fields the wire lacks', () => {
    const pull = { now: 9, slots: { [SLOT1]: { ...pulled, extra: 1, envelope: { ...ENVELOPE, kdf: 'x' } }, [SLOT2]: { rev: 1, at: 0 } }, extra: true };
    expect(readPullAnswer(pull)).toEqual(syncPullResponseSchema.parse(pull));
    expect(readPullAnswer(pull)).toEqual({ now: 9, slots: { [SLOT1]: pulled, [SLOT2]: { rev: 1, at: 0 } } });
    const push = { now: 9, slots: { [SLOT1]: { state: 'stored', rev: 3 }, [SLOT2]: { state: 'conflict', rev: 0 } } };
    expect(readPushAnswer(push)).toEqual(syncPushResponseSchema.parse(push));
  });

  it("holds a ciphertext's length to the wire's bounds", () => {
    const at = (ct: string) => readPullAnswer({ now: 1, slots: { [SLOT1]: { ...pulled, envelope: { ...ENVELOPE, ct } } } });
    const max = Math.ceil((SYNC_CT_MAX_BYTES * 4) / 3);
    for (const ct of ['Q'.repeat(21), 'Q'.repeat(22), 'Q'.repeat(max - 1) + 'A', 'Q'.repeat(max) + 'A', 'Q'.repeat(24)]) {
      expect(at(ct) !== null).toBe(syncPullResponseSchema.safeParse({ now: 1, slots: { [SLOT1]: { ...pulled, envelope: { ...ENVELOPE, ct } } } }).success);
    }
    expect(at('Q'.repeat(22))).not.toBeNull();
    expect(at('Q'.repeat(21))).toBeNull();
  });

  it('refuses a seventeenth slot, and a push answer with none', () => {
    const slots: Record<string, unknown> = {};
    for (let i = 0; i <= SYNC_SLOTS_MAX; i++) slots['abcdefghijklmnopq'.charAt(i).repeat(42) + 'E'] = { rev: 1, at: 1 };
    expect(readPullAnswer({ now: 1, slots })).toBeNull();
    expect(syncPullResponseSchema.safeParse({ now: 1, slots }).success).toBe(false);
    expect(readPushAnswer({ now: 1, slots: {} })).toBeNull();
    expect(readPullAnswer({ now: 1, slots: {} })).toEqual({ now: 1, slots: {} });
  });

  // Values that are the wire's, and near misses of each field.
  const slotIdArb = fc.constantFrom(SLOT1, SLOT2, ID('c'), 'A'.repeat(43), 'A'.repeat(42) + 'B', 'A'.repeat(42), 'A'.repeat(41) + '+E');

  it('refuses a `__proto__` slot, which zod skips (stricter, and no server sends one)', () => {
    const pull = JSON.parse('{"now":1,"slots":{"__proto__":{"rev":1,"at":1}}}') as unknown;
    expect(readPullAnswer(pull)).toBeNull();
    expect(syncPullResponseSchema.safeParse(pull).success).toBe(true);
  });
  const intArb = fc.oneof(fc.integer({ min: -2, max: 4 }), fc.constantFrom(SYNC_REV_MAX, SYNC_REV_MAX + 1, 1.5, '1', null, 2 ** 53, Number.NaN));
  const envelopeArb = fc.oneof(
    fc.constant(ENVELOPE),
    fc.constant(undefined),
    fc.constant(null),
    fc.record({ v: fc.constantFrom(1, 2, '1'), nonce: fc.constantFrom('N'.repeat(32), 'N'.repeat(31), 'N'.repeat(31) + '/'), ct: fc.constantFrom('Q'.repeat(22), '', 'Q'.repeat(21), 'Q'.repeat(22) + '=', 'Q'.repeat(23)) }),
    fc.constant([ENVELOPE]),
  );
  const pulledArb = fc.oneof(
    fc.record({ rev: intArb, at: intArb, envelope: envelopeArb }, { requiredKeys: ['rev', 'at'] }),
    fc.constantFrom(null, 1, 'x', [pulled]),
  );
  const pushedArb = fc.oneof(fc.record({ state: fc.constantFrom('stored', 'conflict', 'other'), rev: intArb }, { requiredKeys: ['state'] }), fc.constantFrom(null, [], 2));
  const answerArb = (slotArb: fc.Arbitrary<unknown>) =>
    fc.oneof(
      fc.record({ now: intArb, slots: fc.oneof(fc.dictionary(slotIdArb, slotArb, { maxKeys: 4 }), fc.constantFrom(null, [], 'x')) }, { requiredKeys: ['slots'] }),
      fc.constantFrom(null, 1, 'x', [], {}),
    );

  it('gives the same verdict as the schemas on any answer (a property)', () => {
    fc.assert(
      fc.property(answerArb(pulledArb), answerArb(pushedArb), (pull, push) => {
        const zodPull = syncPullResponseSchema.safeParse(pull);
        expect(readPullAnswer(pull)).toEqual(zodPull.success ? zodPull.data : null);
        const zodPush = syncPushResponseSchema.safeParse(push);
        expect(readPushAnswer(push)).toEqual(zodPush.success ? zodPush.data : null);
      }),
      { numRuns: 2000 },
    );
  });
});

describe('SyncApi', () => {
  const answer = JSON.stringify({ now: 42, slots: { [SLOT1]: { rev: 2, at: 5, envelope: ENVELOPE } } });

  it('posts the pull as JSON to /v1/sync/pull and reads its answer', async () => {
    const a = api({ text: answer });
    await expect(a.api.pull(BASE, PROOF, { [SLOT1]: 1 })).resolves.toEqual({ ok: true, now: 42, slots: { [SLOT1]: { rev: 2, at: 5, envelope: ENVELOPE } } });
    expect(a.seen).toEqual([{ url: BASE + '/v1/sync/pull', request: { method: 'POST', headers: { 'content-type': 'application/json' }, body: pullBody(PROOF, { [SLOT1]: 1 }) } }]);
  });

  it('posts the push to /v1/sync/push and reads its answer', async () => {
    const a = api({ text: JSON.stringify({ now: 43, slots: { [SLOT1]: { state: 'stored', rev: 2 } } }) });
    const slots = { [SLOT1]: { base: 1, envelope: ENVELOPE } };
    await expect(a.api.push(BASE, PROOF, slots)).resolves.toEqual({ ok: true, now: 43, slots: { [SLOT1]: { state: 'stored', rev: 2 } } });
    expect(a.seen[0]?.url).toBe(BASE + '/v1/sync/push');
    expect(a.seen[0]?.request.body).toBe(pushBody(PROOF, slots));
  });

  it.each([
    [401, 'gone'],
    [404, 'gone'],
    [413, 'too-large'],
    [429, 'status'],
    [400, 'status'],
    [500, 'status'],
    [204, 'status'],
  ] as const)('answers %i as %s, the body unread', async (status, failure) => {
    const a = api({ status, text: answer });
    await expect(a.api.pull(BASE, PROOF, {})).resolves.toEqual({ ok: false, failure });
    expect(a.state.cancelled).toBe(1);
  });

  it('answers a 200 that is not JSON, not the wire, or not UTF-8 as `answer`', async () => {
    for (const script of [{ text: '{' }, { text: JSON.stringify({ now: 1 }) }, { text: JSON.stringify({ now: 1, slots: {} }) }, { bytes: new Uint8Array([0xff, 0xfe]) }]) {
      await expect(api(script).api.push(BASE, PROOF, { [SLOT1]: { base: 0, envelope: ENVELOPE } })).resolves.toEqual({ ok: false, failure: 'answer' });
    }
  });

  it('stops reading an answer past its cap', async () => {
    const a = api({ bytes: new Uint8Array(SYNC_ANSWER_MAX_BYTES + 1) });
    await expect(a.api.pull(BASE, PROOF, {})).resolves.toEqual({ ok: false, failure: 'answer' });
    expect(a.state.cancelled).toBe(1);
  });

  it('answers no connection, and a body that breaks off, as `network`', async () => {
    await expect(api({ reject: true }).api.pull(BASE, PROOF, {})).resolves.toEqual({ ok: false, failure: 'network' });
    await expect(api({ failRead: true }).api.pull(BASE, PROOF, {})).resolves.toEqual({ ok: false, failure: 'network' });
  });

  it(`gives up after ${SYNC_TIMEOUT_MS} ms`, async () => {
    const a = api({ hang: true });
    const pending = a.api.pull(BASE, PROOF, {});
    a.expire();
    await expect(pending).resolves.toEqual({ ok: false, failure: 'timeout' });
  });
});
