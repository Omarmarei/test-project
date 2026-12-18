/**
 * "Your data" on the TV (legal run, Task 11): what the server keeps about one TV, and its erase.
 *
 * - `POST /v1/tv/data` answers what is kept (`TvHeld`) and a signed page address, good for 10
 *   minutes, that a phone opens to read and print the same.
 * - `POST /v1/tv/erase` erases what may go and answers what stays (`kept`).
 * - `POST /v1/telemetry/erase` erases the usage reports of one install. It is its own request: the
 *   TV's number and the reports' install number never travel together.
 *
 * The TV proves itself as for the licence (`tvFields`); the household's proof is optional and
 * comes whole or not at all (a TV with no Lablo code sends none).
 */
import * as z from 'zod/mini';
import { bytes16, bytes32, tvFields } from './wire';

/** How long the page's address works. */
export const TV_DATA_PAGE_MS = 10 * 60_000;

/** `POST /v1/tv/data` and `POST /v1/tv/erase`. */
export const tvDataRequestSchema = z
  .object({ ...tvFields, householdId: z.optional(bytes32), auth: z.optional(bytes32) })
  .check(z.refine((body) => (body.householdId === undefined) === (body.auth === undefined), { message: 'householdId and auth come together', path: ['auth'] }));
export type TvDataRequest = z.infer<typeof tvDataRequestSchema>;

/** `POST /v1/telemetry/erase`. */
/** Only the install number: a body that also carries the TV's is refused, so the two never travel together. */
export const telemetryEraseRequestSchema = z.strictObject({ installId: bytes16 });
export type TelemetryEraseRequest = z.infer<typeof telemetryEraseRequestSchema>;

/** A time as epoch ms, or null where none is kept. */
type At = number | null;

/** The TV's own row (`Trial`). */
export interface TvHeldRow {
  readonly platform: string;
  readonly firstSeen: number;
  readonly lockFrom: At;
  readonly lockCountry: string | null;
  readonly noTrial: boolean;
  readonly blockedAt: At;
  /** Why it is blocked (legal Task 13: `BLOCK_REASONS`), or null. */
  readonly blockedWhy: string | null;
  /** A warning on it (terms 20.3, legal Task 13): its reason (`BLOCK_REASONS`) and the date it runs to, both or neither. */
  readonly warnWhy: string | null;
  readonly warnUntil: At;
  readonly lastCheckAt: At;
  readonly lastAppVersion: string | null;
  readonly country: string | null;
  readonly storeCountry: string | null;
  readonly vpnSeenAt: At;
  readonly failedCodes: number;
  readonly failedTryAt: At;
}

/** A country the TV checked from (`TvCountry`). */
export interface TvHeldCountry {
  readonly country: string;
  readonly firstSeen: number;
  readonly lastSeen: number;
  readonly checks: number;
}

/** Its seat in a household (`Seat`): the label is sealed, so only the household's TVs can read it. */
export interface TvHeldSeat {
  readonly seat: string;
  readonly addedAt: number;
  readonly seenAt: number;
  readonly labelSealed: true;
}

/** A licence of the TV's or of its household's (`Licence`). */
export interface TvHeldLicence {
  readonly id: string;
  readonly kind: string;
  readonly store: string;
  readonly until: At;
  readonly createdAt: number;
  readonly refundedAt: At;
  /** When the code that gave it was stopped (terms 9.3), and its end once a TV was told. */
  readonly stoppedAt: At;
  readonly stopEnds: At;
  readonly amount: string | null;
  readonly currency: string | null;
  readonly usd: string | null;
  readonly country: string | null;
  readonly region: string | null;
  readonly channel: string | null;
  readonly termsVersion: string | null;
  readonly agreedAt: At;
  /** Whose: the TV's own, or the household's. */
  readonly of: 'tv' | 'household';
}

/** An "I agree" (`TermsAgreement`). */
export interface TvHeldAgreement {
  readonly kind: string;
  readonly version: string;
  readonly lang: string;
  readonly agreedAt: number;
  readonly receivedAt: number;
  readonly country: string | null;
  readonly storeCountry: string | null;
}

/** What the household keeps, shown only to a TV that proved it: counts, never the contents. */
export interface TvHeldHousehold {
  readonly createdAt: number;
  readonly tvs: number;
  readonly syncCopies: number;
  readonly syncBytes: number;
  readonly mails: number;
  readonly paymentStarted: At;
}

/** Everything the server keeps about one TV. `tv` is null for a TV that never checked. */
export interface TvHeld {
  readonly tv: TvHeldRow | null;
  readonly countries: readonly TvHeldCountry[];
  readonly seat: TvHeldSeat | null;
  readonly licences: readonly TvHeldLicence[];
  readonly agreements: readonly TvHeldAgreement[];
  readonly household: TvHeldHousehold | null;
}

/** `POST /v1/tv/data`'s answer. */
export interface TvDataResponse {
  readonly held: TvHeld;
  /** The page's path and token (`/data/<token>`): the TV puts its own site address before it. Null while the server can't sign one. */
  readonly page: string | null;
}

/**
 * What an erase keeps, and why: `trial-used` (the TV's number, when and where its trial began, so
 * no new trial starts), `licence` (a licence it or its household holds), `agreement` (its "I
 * agree"s), `seat` (the household removed as many TVs as it may this month: the seat stays, its
 * name erased; pressing again later removes it).
 */
export const TV_ERASE_KEPT = ['trial-used', 'licence', 'agreement', 'seat'] as const;
export type TvEraseKept = (typeof TV_ERASE_KEPT)[number];

/** `POST /v1/tv/erase`'s answer. */
export const tvEraseResponseSchema = z.object({ kept: z.array(z.enum(TV_ERASE_KEPT)) });
export type TvEraseResponse = z.infer<typeof tvEraseResponseSchema>;

/**
 * The page's token: `d`, the end time in base 36, `~`, the TV's `tvIdHash`, and for a TV that
 * proved its household `~` and its id; then a dot and the signature (`signedId`'s shape).
 */
export const TV_DATA_TOKEN = /^(d[0-9a-z]{1,11}~[A-Za-z0-9_-]{43}(?:~[A-Za-z0-9_-]{43})?)\.([A-Za-z0-9_-]{43})$/;
