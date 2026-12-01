/**
 * A stand-in for apps/web's `POST /v1/licence/check` (RELAY step 71b1's route) over HTTP, in
 * memory (step 72b): the e2e's config server answers it on the origin the TV takes from `?api=`,
 * so the TV's licence worker meets a server that signs as the dev server does.
 *
 * - Until the test gives an answer (`next`), every check is 503: the TV keeps no token and counts
 *   its own trial where its config's rule locks (ADR-016 §E).
 * - An answer is a token doc's state (and its fields) for the asking TV: `tvIdHash` from the
 *   request's `tvId` (`tokenHash`, as the server), `serverNow` the stand-in's clock (or `at`: the
 *   server's time the test names, step 72d), a week's hold from then (or `holdMs`), signed with the
 *   dev licence key (`LICENCE_DEV_SEED_LABEL`), which the e2e's config lists in `tokenKeys`
 *   (`lockingLicence`).
 * - Or a status (`{status}`), answered with `{error}`.
 * - A body that isn't exactly the check's four fields is 400; the TV's CORS: any origin, an
 *   `OPTIONS` preflight for `content-type`.
 *
 * The test reads each request's body (`requests`): the no-plaintext check over the licence's.
 *
 * **The household's create** (`POST /v1/licence/household`, step 73a): a body that isn't exactly
 * the route's seven fields is 400; else `household` answers it as `next` answers a check (`null`:
 * 503), with one seat unless it names its seats.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { sha256, signKeyPairFromSeed, signLicenceToken, toBase64Url, tokenHash, utf8 } from '@lablo/crypto';
import { LICENCE_DEV_SEED_LABEL, householdSeatRequestSchema, licenceCheckRequestSchema } from '@lablo/protocol/licence';
import type { StandInAnswer } from './pair-stand-in';

/** The check's route. */
export const LICENCE_CHECK_PATH = '/v1/licence/check';
/** The household's create (step 73a). */
export const LICENCE_HOUSEHOLD_PATH = '/v1/licence/household';

const DAY_MS = 86_400_000;
/** A token holds a week (the server's, ADR-016 §D). */
const HOLD_MS = 7 * DAY_MS;

const DEV_KEYS = signKeyPairFromSeed(sha256(utf8(LICENCE_DEV_SEED_LABEL)));

/** The dev licence key's public half (base64url): what a config lists in `tokenKeys` for the dev server's tokens. */
export function devLicenceTokenKey(): string {
  return toBase64Url(DEV_KEYS.publicKey);
}

/** A config's `licence` block that locks every TV from `from`, with `trialDays` and `graceDays`, trusting the dev licence key. */
export function lockingLicence(trialDays: number, from: number, graceDays = 7): Record<string, unknown> {
  return { rules: [{ id: 'e2e-lock', match: {}, lock: true, from }], trialDays, graceDays, tokenKeys: [devLicenceTokenKey()] };
}

/**
 * A token's own fields: its seats, its hold, and the server's time it is signed at (`at`, default
 * the stand-in's clock): a token signed days ago, or a server whose clock agrees with a TV's clock
 * a test has set on (step 72d).
 */
interface StandInToken {
  readonly seats?: number;
  readonly holdMs?: number;
  readonly at?: number;
}

/** What the next checks get: a token's state, or a status. */
export type LicenceStandInNext =
  | (StandInToken & { readonly state: 'trial'; readonly trialEnds: number })
  | (StandInToken & { readonly state: 'licensed'; readonly licence: { readonly kind: 'pass'; readonly until: number } | { readonly kind: 'lifetime' } })
  | (StandInToken & { readonly state: 'locked' | 'exempt' })
  | { readonly status: number };

/** A request the stand-in answered: its route, its parsed body (or the text), and the status. */
export interface LicenceStandInRequest {
  readonly path: string;
  readonly body: unknown;
  readonly status: number;
}

const TV_CORS: Readonly<Record<string, string>> = { 'access-control-allow-origin': '*' };
const PREFLIGHT: Readonly<Record<string, string>> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '600',
};

function json(status: number, text: string): StandInAnswer {
  return { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...TV_CORS }, body: text };
}

/** Whether `url` (a request's path and query) is the check's route, or the household's create. */
export function licencePath(url: string): boolean {
  const path = url.split('?')[0];
  return path === LICENCE_CHECK_PATH || path === LICENCE_HOUSEHOLD_PATH;
}

export class LicenceStandIn {
  /** What the next checks get (`null`: 503). */
  next: LicenceStandInNext | null = null;
  /** What the next creates get (`null`: 503); one seat unless it names its seats (step 73a). */
  household: LicenceStandInNext | null = null;
  /** Every request but the preflights, in order. */
  readonly requests: LicenceStandInRequest[] = [];

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** The answer to one request on the check's path. */
  answer(method: string, url: string, body: Uint8Array): Promise<StandInAnswer> {
    if (method === 'OPTIONS') return Promise.resolve({ status: 204, headers: PREFLIGHT, body: '' });
    if (method !== 'POST') return Promise.resolve(json(405, '{"error":"method"}'));
    const text = new TextDecoder().decode(body);
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Kept as text: refused below.
    }
    const path = url.split('?')[0]!;
    const [status, answer] = path === LICENCE_HOUSEHOLD_PATH ? this.create(parsed) : this.handle(parsed);
    this.requests.push({ path, body: parsed, status });
    return Promise.resolve(json(status, answer));
  }

  private create(parsed: unknown): [number, string] {
    const request = householdSeatRequestSchema.safeParse(parsed);
    const keys = typeof parsed === 'object' && parsed !== null ? Object.keys(parsed).sort().join(',') : '';
    if (!request.success || keys !== 'appVersion,auth,householdId,label,platform,secret,tvId') return [400, '{"error":"invalid"}'];
    const next = this.household;
    if (next !== null && !('status' in next) && next.seats === undefined) return this.token(request.data.tvId, { ...next, seats: 1 });
    return this.token(request.data.tvId, next);
  }

  private handle(parsed: unknown): [number, string] {
    const request = licenceCheckRequestSchema.safeParse(parsed);
    const keys = typeof parsed === 'object' && parsed !== null ? Object.keys(parsed).sort().join(',') : '';
    if (!request.success || keys !== 'appVersion,platform,secret,tvId') return [400, '{"error":"invalid"}'];
    return this.token(request.data.tvId, this.next);
  }

  /** `next`'s answer for the TV `tvId`: a token signed with the dev licence key, a status, or 503. */
  private token(tvId: string, next: LicenceStandInNext | null): [number, string] {
    if (next === null) return [503, '{"error":"unavailable"}'];
    if ('status' in next) return [next.status, '{"error":"stand-in"}'];
    const serverNow = next.at ?? this.now();
    const base = { v: 1, tvIdHash: tokenHash(tvId), state: next.state, seats: next.seats ?? 0, serverNow, expiresAt: serverNow + (next.holdMs ?? HOLD_MS) };
    const doc = next.state === 'trial' ? { ...base, trialEnds: next.trialEnds } : next.state === 'licensed' ? { ...base, licence: next.licence } : base;
    return [200, JSON.stringify(signLicenceToken(JSON.stringify(doc), DEV_KEYS.secretKey))];
  }
}

/** Answers one check from `standIn` once its body is in. */
export function answerLicence(standIn: LicenceStandIn, request: IncomingMessage, response: ServerResponse): void {
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    void standIn.answer(request.method ?? 'GET', request.url ?? '', new Uint8Array(Buffer.concat(chunks))).then((answer) => {
      response.writeHead(answer.status, answer.headers);
      response.end(answer.body);
    });
  });
}
