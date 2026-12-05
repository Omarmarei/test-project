// The sync API as the TV calls it (RELAY step 80e1a, ADR-018 §C and §D): the bodies written by
// hand, the answers checked by hand to the same verdicts as the protocol's zod schemas, and each
// refusal (gone, too large, a status, no connection, the time limit, an answer that isn't the wire's).

import { SYNC_CT_MAX_BYTES, SYNC_HOUSEHOLD_MAX_BYTES, SYNC_REV_MAX, SYNC_SLOTS_MAX, syncPullRequestSchema, syncPullResponseSchema, syncPushRequestSchema, syncPushResponseSchema } from '@lablo/protocol/sync';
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
  /** The answer opens, then its body never comes. */
  hangRead?: boolean;
  /** The answer opens only when this ends. */
  late?: Promise<void>;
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
      return (script.late ?? Promise.resolve()).then(() => ({
        status: script.status ?? 200,
        header: () => null,
        read() {
          if (script.failRead === true) return Promise.reject(new NetworkError());
          if (script.hangRead === true) return new Promise<Uint8Array | null>(() => undefined);
          if (done) return Promise.resolve(null);
          done = true;
          return Promise.resolve(body);
        },
        cancel() {
          state.cancelled += 1;
        },
      }) as ByteResponse);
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
    const pull = { now: 9, floor: 4, slots: { [SLOT1]: { ...pulled, extra: 1, envelope: { ...ENVELOPE, kdf: 'x' } }, [SLOT2]: { rev: 1, at: 0 } }, extra: true };
    expect(readPullAnswer(pull)).toEqual(syncPullResponseSchema.parse(pull));
    expect(readPullAnswer(pull)).toEqual({ now: 9, floor: 4, slots: { [SLOT1]: pulled, [SLOT2]: { rev: 1, at: 0 } } });
    // The floor (step 80e3): 0 to the highest revision, and never left out.
    for (const floor of [0, SYNC_REV_MAX, -1, SYNC_REV_MAX + 1, 1.5, '1', null, undefined]) {
      const answer = { now: 9, floor, slots: {} };
      const zod = syncPullResponseSchema.safeParse(answer);
      expect(readPullAnswer(answer)).toEqual(zod.success ? zod.data : null);
    }
    expect(readPullAnswer({ now: 9, floor: SYNC_REV_MAX, slots: {} })).toEqual({ now: 9, floor: SYNC_REV_MAX, slots: {} });
    expect(readPullAnswer({ now: 9, slots: {} })).toBeNull();
    const push = { now: 9, slots: { [SLOT1]: { state: 'stored', rev: 3 }, [SLOT2]: { state: 'conflict', rev: 0 } } };
    expect(readPushAnswer(push)).toEqual(syncPushResponseSchema.parse(push));
  });

  it("holds a ciphertext's length to the wire's bounds", () => {
    const at = (ct: string) => readPullAnswer({ now: 1, floor: 0, slots: { [SLOT1]: { ...pulled, envelope: { ...ENVELOPE, ct } } } });
    const max = Math.ceil((SYNC_CT_MAX_BYTES * 4) / 3);
    // Each of these is base64url in shape, so only its length decides.
    const over = 'Q'.repeat(max + 1) + 'A';
    for (const ct of ['Q'.repeat(20), 'Q'.repeat(22), 'Q'.repeat(max - 1) + 'A', over, 'Q'.repeat(24)]) {
      expect(at(ct) !== null).toBe(syncPullResponseSchema.safeParse({ now: 1, floor: 0, slots: { [SLOT1]: { ...pulled, envelope: { ...ENVELOPE, ct } } } }).success);
    }
    expect(at('Q'.repeat(22))).not.toBeNull();
    expect(at('Q'.repeat(max - 1) + 'A')).not.toBeNull();
    expect(at('Q'.repeat(20))).toBeNull();
    expect(at(over)).toBeNull();
  });

  it('refuses a seventeenth slot, and a push answer with none', () => {
    const slots: Record<string, unknown> = {};
    for (let i = 0; i <= SYNC_SLOTS_MAX; i++) slots['abcdefghijklmnopq'.charAt(i).repeat(42) + 'E'] = { rev: 1, at: 1 };
    expect(readPullAnswer({ now: 1, floor: 0, slots })).toBeNull();
    expect(syncPullResponseSchema.safeParse({ now: 1, floor: 0, slots }).success).toBe(false);
    expect(readPushAnswer({ now: 1, slots: {} })).toBeNull();
    expect(readPullAnswer({ now: 1, floor: 0, slots: {} })).toEqual({ now: 1, floor: 0, slots: {} });
  });

  // Values that are the wire's, and near misses of each field: mostly the wire's, so an answer
  // often has exactly one field wrong.
  const near = (valid: fc.Arbitrary<unknown>, miss: fc.Arbitrary<unknown>): fc.Arbitrary<unknown> => fc.oneof({ weight: 6, arbitrary: valid }, { weight: 1, arbitrary: miss });
  const slotIdArb = near(fc.constantFrom(SLOT1, SLOT2, ID('c')), fc.constantFrom('A'.repeat(43), 'A'.repeat(42) + 'B', 'A'.repeat(42), 'A'.repeat(41) + '+E')) as fc.Arbitrary<string>;

  it('refuses a `__proto__` slot, which zod skips (stricter, and no server sends one)', () => {
    const pull = JSON.parse('{"now":1,"floor":0,"slots":{"__proto__":{"rev":1,"at":1}}}') as unknown;
    expect(readPullAnswer(pull)).toBeNull();
    expect(syncPullResponseSchema.safeParse(pull).success).toBe(true);
  });
  const intMiss = fc.constantFrom(0, -1, SYNC_REV_MAX + 1, 1.5, '1', null, 2 ** 53, Number.NaN);
  const timeArb = near(fc.oneof(fc.integer({ min: 0, max: 99 }), fc.constant(Number.MAX_SAFE_INTEGER)), intMiss);
  const revArb = (min: number) => near(fc.oneof(fc.integer({ min, max: 9 }), fc.constant(SYNC_REV_MAX)), intMiss);
  const envelopeArb = near(
    fc.record({
      v: near(fc.constant(1), fc.constantFrom(2, '1', 0)),
      nonce: near(fc.constant('N'.repeat(32)), fc.constantFrom('N'.repeat(31), 'N'.repeat(31) + '/', 'N'.repeat(33))),
      ct: near(fc.constantFrom('Q'.repeat(22), 'Q'.repeat(23), 'Q'.repeat(24)), fc.constantFrom('', 'Q'.repeat(20), 'Q'.repeat(21), 'Q'.repeat(22) + '=', 'Q'.repeat(21) + '+A')),
    }),
    fc.constantFrom(undefined, null, [ENVELOPE], 'x'),
  );
  const pulledArb = near(fc.record({ rev: revArb(1), at: timeArb, envelope: envelopeArb }, { requiredKeys: ['rev', 'at'] }), fc.constantFrom(null, 1, 'x', [pulled]));
  const pushedArb = near(fc.record({ state: near(fc.constantFrom('stored', 'conflict'), fc.constantFrom('other', 'STORED')), rev: revArb(0) }, { requiredKeys: ['state'] }), fc.constantFrom(null, [], 2));
  const answerArb = (slotArb: fc.Arbitrary<unknown>, fields: Record<string, fc.Arbitrary<unknown>> = {}) =>
    near(
      fc.record({ now: timeArb, ...fields, slots: near(fc.dictionary(slotIdArb, slotArb, { minKeys: 1, maxKeys: 3 }), fc.constantFrom(null, [], 'x', {})) }, { requiredKeys: ['slots'] }),
      fc.constantFrom(null, 1, 'x', [], {}),
    );

  it('gives the same verdict as the schemas on any answer (a property)', () => {
    fc.assert(
      fc.property(answerArb(pulledArb, { floor: revArb(0) }), answerArb(pushedArb), (pull, push) => {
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
  const answer = JSON.stringify({ now: 42, floor: 1, slots: { [SLOT1]: { rev: 2, at: 5, envelope: ENVELOPE } } });

  it('posts the pull as JSON to /v1/sync/pull and reads its answer', async () => {
    const a = api({ text: answer });
    await expect(a.api.pull(BASE, PROOF, { [SLOT1]: 1 })).resolves.toEqual({ ok: true, now: 42, floor: 1, slots: { [SLOT1]: { rev: 2, at: 5, envelope: ENVELOPE } } });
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
    // A good answer but for a byte that isn't UTF-8, in a field the wire lacks.
    const good = new TextEncoder().encode(JSON.stringify({ now: 1, slots: { [SLOT1]: { state: 'stored', rev: 1 } }, note: '#' }));
    const odd = good.slice();
    odd[good.indexOf(0x23)] = 0xff;
    await expect(api({ bytes: good }).api.push(BASE, PROOF, { [SLOT1]: { base: 0, envelope: ENVELOPE } })).resolves.toMatchObject({ ok: true });
    for (const script of [{ text: '{' }, { text: JSON.stringify({ now: 1 }) }, { text: JSON.stringify({ now: 1, slots: {} }) }, { bytes: new Uint8Array([0xff, 0xfe]) }, { bytes: odd }]) {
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

  it('cancels an answer still being read at the time limit, and one that opens after it', async () => {
    const reading = api({ hangRead: true, text: answer });
    const pending = reading.api.pull(BASE, PROOF, {});
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reading.state.cancelled).toBe(0);
    reading.expire();
    await expect(pending).resolves.toEqual({ ok: false, failure: 'timeout' });
    expect(reading.state.cancelled).toBe(1);

    let open = (): void => undefined;
    const late = api({ late: new Promise<void>((resolve) => (open = resolve)), text: answer });
    const waiting = late.api.pull(BASE, PROOF, {});
    late.expire();
    await expect(waiting).resolves.toEqual({ ok: false, failure: 'timeout' });
    open();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(late.state.cancelled).toBe(1);
  });

  it('changes nothing when the time limit passes after the answer', async () => {
    const a = api({ text: answer });
    await expect(a.api.pull(BASE, PROOF, {})).resolves.toMatchObject({ ok: true });
    a.expire();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(a.state.cancelled).toBe(0);
  });

  it("reads a whole household's pull: 16 slots whose envelopes come to the household's cap", async () => {
    const ct = 'Q'.repeat(SYNC_HOUSEHOLD_MAX_BYTES / SYNC_SLOTS_MAX - 58);
    const envelope = { v: 1, nonce: 'N'.repeat(32), ct };
    expect(JSON.stringify(envelope).length * SYNC_SLOTS_MAX).toBe(SYNC_HOUSEHOLD_MAX_BYTES);
    const slots: Record<string, unknown> = {};
    for (const c of 'abcdefghijklmnop') slots[ID(c)] = { rev: SYNC_REV_MAX, at: Number.MAX_SAFE_INTEGER, envelope };
    const a = api({ text: JSON.stringify({ now: Number.MAX_SAFE_INTEGER, floor: SYNC_REV_MAX, slots }) });
    const got = await a.api.pull(BASE, PROOF, {});
    expect(got.ok && Object.keys(got.slots).length).toBe(SYNC_SLOTS_MAX);
  });

  it('reads an answer of exactly its cap to the end', async () => {
    const a = api({ bytes: new Uint8Array(SYNC_ANSWER_MAX_BYTES).fill(0x20) });
    await expect(a.api.pull(BASE, PROOF, {})).resolves.toEqual({ ok: false, failure: 'answer' });
    expect(a.state.cancelled).toBe(0);
  });
});
