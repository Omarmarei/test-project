/**
 * The sync API as the TV calls it (ADR-018 §C and §D; RELAY step 80e1a): `POST <base>/v1/sync/pull`
 * and `<base>/v1/sync/push`, each with the seat list's proof (`tvId`, `secret`, `householdId`,
 * `auth`).
 *
 * - **The time limit:** each request has `SYNC_TIMEOUT_MS` for its whole answer. Chromium 53 can't
 *   abort a fetch: a late answer is cancelled when it comes.
 * - **The bodies are written by hand:** the proof, the slots and the envelopes are base64url and
 *   the revisions numbers, so nothing needs escaping.
 * - **The answers are checked by hand** against the wire's shapes (`@lablo/protocol/sync`'s
 *   schemas; the tests hold the two to the same verdicts): zod's schemas would take the sync
 *   worker past its budget (124.9 to 154.7 of 150 KB, measured in leg 328). A 200 whose body isn't
 *   the wire's is `answer`.
 * - **Refusals:** 401 (the seat is gone) and 404 (no such household) are `gone`: the TV forgets
 *   its sync state. 413 is `too-large` (the household's caps refuse the whole push). Every other
 *   status (429, 5xx, a 400) is `status`.
 * - Answers and failures never hold a URL, an id or a secret: the app may log them.
 *
 * Worker code: no `split`, `Map` or `Set`; regular expressions as literals.
 */

import type { SyncEnvelope } from '@lablo/crypto';
import { SYNC_CT_MAX_BYTES, SYNC_HOUSEHOLD_MAX_BYTES, SYNC_REV_MAX, SYNC_SLOTS_MAX } from '@lablo/protocol/sync-limits';
import type { ByteResponse, ByteTransport } from './bytes';
import type { Clock } from './throttle';

/** How long one request may take, its whole answer read (a push is up to 1 MB). */
export const SYNC_TIMEOUT_MS = 30_000;
/** The largest answer read: a household's envelopes (2 MB) and room for 16 slots' other fields. */
export const SYNC_ANSWER_MAX_BYTES = SYNC_HOUSEHOLD_MAX_BYTES + 65_536;

/** The seat list's proof (ADR-018 §C): each 32 bytes, base64url. */
export interface SyncProof {
  readonly tvId: string;
  readonly secret: string;
  readonly householdId: string;
  readonly auth: string;
}

/** A slot as a pull answers it: its envelope only when its revision differs from the TV's. */
export interface PulledSlot {
  readonly rev: number;
  readonly at: number;
  readonly envelope?: SyncEnvelope;
}

/** A pushed slot's answer: `stored` under its new revision, or `conflict` with the slot's revision now (the household's floor: it is gone). */
export type PushedSlot = { readonly state: 'stored'; readonly rev: number } | { readonly state: 'conflict'; readonly rev: number };

/** Why a call gave nothing: see the header. */
export type SyncFailure = 'gone' | 'too-large' | 'status' | 'network' | 'timeout' | 'answer';

/** A call that gave nothing, and why. */
export type SyncRefused = { readonly ok: false; readonly failure: SyncFailure };

/** A call's result: the server's time and the slots, or why not. */
export type SyncAnswer<T> = { readonly ok: true; readonly now: number; readonly slots: Readonly<Record<string, T>> } | SyncRefused;

/**
 * A pull's result: also the household's floor (ADR-018 §D, step 80e3), the revision of a slot it
 * doesn't list; a base at or below it predates a sweep.
 */
export type SyncPullAnswer = { readonly ok: true; readonly now: number; readonly floor: number; readonly slots: Readonly<Record<string, PulledSlot>> } | SyncRefused;

/** A push's slot: the revision the envelope was made on (0 for a slot this TV never had) and the envelope. */
export interface PushSlot {
  readonly base: number;
  readonly envelope: SyncEnvelope;
}

// The wire's base64url shapes (`@lablo/protocol`'s wire.ts).
const BYTES_24 = /^[A-Za-z0-9_-]{32}$/;
const BYTES_32 = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;
const ANY_BYTES = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2}[AEIMQUYcgkosw048]|[A-Za-z0-9_-][AQgw])?$/;
/** A ciphertext's characters: its tag (16 bytes) up to `SYNC_CT_MAX_BYTES`. */
const CT_MIN = Math.ceil((16 * 4) / 3);
const CT_MAX = Math.ceil((SYNC_CT_MAX_BYTES * 4) / 3);

const hasOwn = Object.prototype.hasOwnProperty;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function isTime(value: unknown): value is number {
  return isInt(value, 0, Number.MAX_SAFE_INTEGER);
}

/** An envelope as the wire has it (`syncEnvelopeSchema`), or `null`. */
function envelopeOf(value: unknown): SyncEnvelope | null {
  if (!isRecord(value) || value.v !== 1) return null;
  const { nonce, ct } = value;
  if (typeof nonce !== 'string' || !BYTES_24.test(nonce)) return null;
  if (typeof ct !== 'string' || ct.length < CT_MIN || ct.length > CT_MAX || !ANY_BYTES.test(ct)) return null;
  return { v: 1, nonce, ct };
}

/** A pulled slot (`syncPulledSlotSchema`), or `null`. */
function pulledOf(value: unknown): PulledSlot | null {
  if (!isRecord(value) || !isInt(value.rev, 1, SYNC_REV_MAX) || !isTime(value.at)) return null;
  if (!hasOwn.call(value, 'envelope') || value.envelope === undefined) return { rev: value.rev, at: value.at };
  const envelope = envelopeOf(value.envelope);
  return envelope === null ? null : { rev: value.rev, at: value.at, envelope };
}

/** A pushed slot's answer (`syncPushedSlotSchema`), or `null`. */
function pushedOf(value: unknown): PushedSlot | null {
  if (!isRecord(value)) return null;
  if (value.state === 'stored') return isInt(value.rev, 1, SYNC_REV_MAX) ? { state: 'stored', rev: value.rev } : null;
  if (value.state === 'conflict') return isInt(value.rev, 0, SYNC_REV_MAX) ? { state: 'conflict', rev: value.rev } : null;
  return null;
}

/** `{now, slots}` with `min` to `SYNC_SLOTS_MAX` slots, each read by `slotOf`, or `null`. */
function answerOf<T>(value: unknown, min: number, slotOf: (slot: unknown) => T | null): { now: number; slots: Record<string, T> } | null {
  if (!isRecord(value) || !isTime(value.now) || !isRecord(value.slots)) return null;
  const ids = Object.keys(value.slots);
  if (ids.length < min || ids.length > SYNC_SLOTS_MAX) return null;
  const slots: Record<string, T> = {};
  for (const id of ids) {
    if (!BYTES_32.test(id)) return null;
    const slot = slotOf(value.slots[id]);
    if (slot === null) return null;
    slots[id] = slot;
  }
  return { now: value.now, slots };
}

/** A pull's answer text as the wire's (`syncPullResponseSchema`), or `null`. */
export function readPullAnswer(value: unknown): { now: number; floor: number; slots: Record<string, PulledSlot> } | null {
  const answer = answerOf(value, 0, pulledOf);
  if (answer === null) return null;
  const { floor } = value as Record<string, unknown>;
  return isInt(floor, 0, SYNC_REV_MAX) ? { now: answer.now, floor, slots: answer.slots } : null;
}

/** A push's answer as the wire's (`syncPushResponseSchema`), or `null`. */
export function readPushAnswer(value: unknown): { now: number; slots: Record<string, PushedSlot> } | null {
  return answerOf(value, 1, pushedOf);
}

function proofBody(proof: SyncProof): string {
  return '{"tvId":"' + proof.tvId + '","secret":"' + proof.secret + '","householdId":"' + proof.householdId + '","auth":"' + proof.auth + '"';
}

/** A pull's body: the proof and the revision this TV has of each slot it has. */
export function pullBody(proof: SyncProof, have: Readonly<Record<string, number>>): string {
  let body = proofBody(proof) + ',"have":{';
  let first = true;
  for (const slot of Object.keys(have)) {
    body += (first ? '"' : ',"') + slot + '":' + have[slot];
    first = false;
  }
  return body + '}}';
}

/** A push's body: the proof and, per slot, its base and envelope. */
export function pushBody(proof: SyncProof, slots: Readonly<Record<string, PushSlot>>): string {
  let body = proofBody(proof) + ',"slots":{';
  let first = true;
  for (const slot of Object.keys(slots)) {
    const one = slots[slot] as PushSlot;
    const { envelope } = one;
    body += (first ? '"' : ',"') + slot + '":{"base":' + one.base + ',"envelope":{"v":' + envelope.v + ',"nonce":"' + envelope.nonce + '","ct":"' + envelope.ct + '"}}';
    first = false;
  }
  return body + '}}';
}

type Exchanged = { readonly failure: null; readonly status: number; readonly text: string | null } | { readonly failure: 'network' | 'timeout' | 'answer' };

export class SyncApi {
  constructor(
    private readonly transport: ByteTransport,
    private readonly clock: Clock,
  ) {}

  /** `POST /v1/sync/pull`: every slot of the household, with an envelope where `have` differs, and its floor. */
  async pull(base: string, proof: SyncProof, have: Readonly<Record<string, number>>): Promise<SyncPullAnswer> {
    return this.answer(await this.send(base + '/v1/sync/pull', pullBody(proof, have)), readPullAnswer);
  }

  /** `POST /v1/sync/push`: each slot stored on its base, or a conflict. */
  async push(base: string, proof: SyncProof, slots: Readonly<Record<string, PushSlot>>): Promise<SyncAnswer<PushedSlot>> {
    return this.answer(await this.send(base + '/v1/sync/push', pushBody(proof, slots)), readPushAnswer);
  }

  private answer<R extends object>(got: Exchanged, read: (value: unknown) => R | null): ({ readonly ok: true } & R) | SyncRefused {
    if (got.failure !== null) return { ok: false, failure: got.failure };
    const { status } = got;
    if (status === 401 || status === 404) return { ok: false, failure: 'gone' };
    if (status === 413) return { ok: false, failure: 'too-large' };
    if (status !== 200 || got.text === null) return { ok: false, failure: 'status' };
    let parsed: unknown;
    try {
      parsed = JSON.parse(got.text) as unknown;
    } catch {
      return { ok: false, failure: 'answer' };
    }
    const checked = read(parsed);
    return checked === null ? { ok: false, failure: 'answer' } : { ok: true, ...checked };
  }

  private send(url: string, body: string): Promise<Exchanged> {
    return new Promise<Exchanged>((resolve) => {
      let settled = false;
      let response: ByteResponse | null = null;
      void this.clock.sleep(SYNC_TIMEOUT_MS).then(() => {
        if (settled) return;
        settled = true;
        if (response !== null) response.cancel();
        resolve({ failure: 'timeout' });
      });
      void this.exchange(url, body, (opened) => {
        response = opened;
        if (settled) opened.cancel();
      }).then((got) => {
        // After the time limit this changes nothing: the promise has settled.
        settled = true;
        resolve(got);
      });
    });
  }

  private async exchange(url: string, body: string, opened: (response: ByteResponse) => void): Promise<Exchanged> {
    let response: ByteResponse;
    try {
      response = await this.transport.get(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    } catch {
      return { failure: 'network' };
    }
    opened(response);
    if (response.status !== 200) {
      response.cancel();
      return { failure: null, status: response.status, text: null };
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const chunk = await response.read();
        if (chunk === null) break;
        length += chunk.length;
        if (length > SYNC_ANSWER_MAX_BYTES) {
          response.cancel();
          return { failure: 'answer' };
        }
        chunks.push(chunk);
      }
    } catch {
      return { failure: 'network' };
    }
    const bytes = new Uint8Array(length);
    let at = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, at);
      at += chunk.length;
    }
    try {
      return { failure: null, status: 200, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
    } catch {
      return { failure: 'answer' };
    }
  }
}
