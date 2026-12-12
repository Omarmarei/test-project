import * as z from 'zod/mini';

/**
 * `licenceTokenDocSchema` as builds before RELAY step 94c3a parse a token: a frozen copy from
 * commit 3da5dda5 (`packages/protocol/src/licence.ts`, with `wire.ts`'s `bytes32` and `epochMs`),
 * so a test can show what such a TV makes of a doc the server writes today. Never update it: the
 * point is that it doesn't move with the repo's schema.
 */
const bytes32 = z.string().check(z.regex(/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/));
const epochMs = z.int().check(z.gte(0));
const LICENCE_SEATS_MAX = 5;
const LICENCE_TOKEN_MAX_DAYS = 31;

const licenceSchema = z.discriminatedUnion('kind', [z.object({ kind: z.literal('one') }), z.object({ kind: z.literal('home') }), z.object({ kind: z.literal('pass'), until: epochMs })]);

const codeLicenceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('home') }),
  z.object({ kind: z.literal('one'), ones: z.int().check(z.gte(1), z.lte(LICENCE_SEATS_MAX)) }),
  z.object({ kind: z.literal('pass'), until: epochMs }),
]);

const tokenFields = {
  v: z.literal(1),
  tvIdHash: bytes32,
  seats: z.int().check(z.gte(0), z.lte(LICENCE_SEATS_MAX)),
  serverNow: epochMs,
  expiresAt: epochMs,
  codeLicence: z.optional(codeLicenceSchema),
};

const MAX_TOKEN_MS = LICENCE_TOKEN_MAX_DAYS * 86400000;

export const licenceTokenDocSchema3da5dda5 = z
  .discriminatedUnion('state', [
    z.object({ ...tokenFields, state: z.literal('trial'), trialEnds: epochMs }),
    z.object({ ...tokenFields, state: z.literal('licensed'), licence: licenceSchema }),
    z.object({ ...tokenFields, state: z.literal('locked') }),
    z.object({ ...tokenFields, state: z.literal('exempt') }),
  ])
  .check(
    z.refine((token) => token.expiresAt > token.serverNow, { message: 'expiresAt must be after serverNow', path: ['expiresAt'] }),
    z.refine((token) => token.expiresAt - token.serverNow <= MAX_TOKEN_MS, { message: `a token holds at most ${LICENCE_TOKEN_MAX_DAYS} days`, path: ['expiresAt'] }),
  );
