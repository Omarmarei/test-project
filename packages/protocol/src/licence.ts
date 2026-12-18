/**
 * The licence (ADR-016, RELAY step 70a; the server's routes are step 71b, the TV's worker 72a):
 * what the TV sends to `/v1/licence/*`, and the signed token the server answers.
 *
 * - **The TV** proves who it is with `tvId` and `secret`, both from its licence key (step 70b).
 *   The server keeps only their SHA-256 hashes, and the first TV to send a `tvId` claims it, as
 *   with the backup's write token. Never a device ID, the backup's `lookupId`, or an email.
 * - **A household** (the Lablo code, step 70c) is `householdId` and `auth`, both from the
 *   household key. The server keeps `auth`'s hash. Seat labels arrive sealed under that key.
 * - **The token** is `{doc, sig}`: the doc's exact text and its Ed25519 signature by the server's
 *   online key, which the config's `licence.tokenKeys` lists. The TV verifies the signature
 *   before it parses the text with `licenceTokenDocSchema`.
 *
 * No request field takes free text: every string is a fixed-format value (base64url bytes, an
 * enum, a version, a voucher code, a store reference), so nothing a person typed, and no URL,
 * can reach the server through these requests (`licence.test.ts`).
 */
import * as z from 'zod/mini';
import { appVersion, base64UrlLength, base64UrlRange, bytes16, bytes32, country, epochMs, householdFields, MAC_BYTES, nonce24, signature64, tvFields } from './wire';

/**
 * The TVs one Lablo code holds (Omar's decision 2): every code keeps 5 seats, for the trial, sync
 * and joining. Which of them a licence covers is the kind's (`LICENCE_KINDS`, decision 20).
 */
export const LICENCE_SEATS_MAX = 5;
/**
 * A household's removals (step 78x4, decision 15): at most this many in any `SEAT_REMOVALS_DAYS`
 * days, so a Lablo code shared online can't rotate strangers through its seats. The TV's words
 * say both numbers.
 */
export const SEAT_REMOVALS_MAX = 5;
export const SEAT_REMOVALS_DAYS = 30;
/** The longest a token holds after the server's time in it; the TV checks every 12 h (once in 30 days where nothing locks it). */
export const LICENCE_TOKEN_MAX_DAYS = 31;
/** The token's text (a few hundred characters today). */
export const LICENCE_TOKEN_MAX_CHARS = 2048;
/** A seat's label before sealing, in UTF-8 bytes (40 characters of Arabic at 4 bytes each). */
export const SEAT_LABEL_MAX_BYTES = 160;
/** The sealed label's `ct`, in characters. */
export const SEAT_LABEL_CT_MAX_CHARS = base64UrlLength(SEAT_LABEL_MAX_BYTES + MAC_BYTES);
/**
 * The dev token key's seed is SHA-256 of this label: public on purpose, as the config's dev key.
 * Development and test servers sign tokens with it; sign-config refuses it in a config signed
 * with a production key.
 */
export const LICENCE_DEV_SEED_LABEL = 'lablo.licence.dev-key.v1';

/**
 * The licence kinds (decision 20, RELAY step 90b1): the TVs on a Lablo code each covers, and how
 * many days it lasts (null: for ever).
 * - `one`: one TV, the one that paid for it or typed its code (Omar's Q1); when that TV leaves the
 *   code, the earliest-added TV no licence covers takes it.
 * - `home`: every TV on the code.
 * - `upgrade`: One to Home. It covers like `home` only while a `one` counts on the same owner, so
 *   a refunded One takes the upgrade's Home back too; with no One it counts for nothing.
 * - `pass`: every TV on the code for a year; passes stack. A voucher kind only (Q2), no longer sold.
 * A licence a TV holds before it has a code covers that TV.
 */
export const LICENCE_KINDS: { readonly [K in 'one' | 'home' | 'upgrade' | 'pass']: { readonly tvs: number; readonly days: number | null } } = {
  one: { tvs: 1, days: null },
  home: { tvs: LICENCE_SEATS_MAX, days: null },
  upgrade: { tvs: LICENCE_SEATS_MAX, days: null },
  pass: { tvs: LICENCE_SEATS_MAX, days: 365 },
};
export type LicenceKind = keyof typeof LICENCE_KINDS;

/**
 * What the stores sell (decision 20), each paid once: a One, a Home, and the upgrade from One to
 * Home. The pass is a voucher kind only (Q2); a website code is never an upgrade (`sale.ts`).
 */
export const LICENCE_PRODUCTS = ['one', 'home', 'upgrade'] as const;
export type LicenceProduct = (typeof LICENCE_PRODUCTS)[number];
/**
 * What the website sells as a code (`/buy`): a One and a Home. A website code is never an upgrade:
 * only a TV's QR (`/buy?h=`) sells the upgrade, to a household holding a One and no Home (RELAY
 * step 90c1).
 */
export const WEB_PRODUCTS = ['one', 'home'] as const;
export type WebProduct = (typeof WEB_PRODUCTS)[number];
/** Where a licence was bought; `fake` is the browser's store (development and e2e; production refuses it). */
export const LICENCE_STORES = ['samsung', 'paymentwall', 'fake'] as const;
export type LicenceStore = (typeof LICENCE_STORES)[number];
/** The stores a TV posts a receipt from (`/purchase`); Paymentwall's licence comes by its pingback instead. */
export const PURCHASE_STORES = ['samsung', 'fake'] as const;
export type PurchaseStore = (typeof PURCHASE_STORES)[number];
/** The token's states. */
export const LICENCE_STATES = ['trial', 'licensed', 'locked', 'exempt'] as const;

/**
 * Why the admin panel blocked a TV or froze a household (legal Task 13): the terms' closed list
 * (article 19.2): an official `order` or a law, a `notice` or our clear knowledge, `security`, or
 * `misuse` (a business showing Lablo to the public is one). Kept beside the block
 * (`Trial.blockedWhy`, `Household.frozenWhy`) and sent in a blocked TV's token, which shows it.
 */
export const BLOCK_REASONS = ['order', 'notice', 'security', 'misuse'] as const;
export type BlockReason = (typeof BLOCK_REASONS)[number];

/**
 * The days a licence from a stopped code goes on after the TV was first told (terms 9.3: "A Licence
 * that already works goes on for 30 days from then, and then ends").
 */
export const STOP_NOTICE_DAYS = 30;

/**
 * The longest time a warning gives to put things right (terms 20.3: "a reasonable time"): the
 * panel's warning on a TV or a household runs 1 to this many days.
 */
export const WARN_DAYS_MAX = 60;

/** A warning on the TV (terms 20.3, legal Task 13): its reason and the date it runs to. */
export const licenceWarnSchema = z.object({ why: z.enum(BLOCK_REASONS), until: epochMs });
export type LicenceWarn = z.infer<typeof licenceWarnSchema>;
export type LicenceState = (typeof LICENCE_STATES)[number];

/** The languages a TV asks in (./legal-common.ts's `LegalLang`). */
export const AGREEMENT_LANGS = ['en', 'ar', 'fr', 'es'] as const;

/**
 * The platforms a licence request names (step 71b2): the TVs', and the desktop dev app's `browser`,
 * which matches only licence rules naming no platform. A production server refuses `browser`, as
 * it refuses the `fake` store. Telemetry and diagnostics keep `PLATFORMS` (the apps' only).
 */
export const LICENCE_PLATFORMS = ['tizen', 'webos', 'android', 'browser'] as const;
export type LicencePlatform = (typeof LICENCE_PLATFORMS)[number];

/** A voucher as the TV sends it: 12 Crockford base32 characters (no I, L, O, U), about 60 bits. */
export const voucherCode = z.string().check(z.regex(/^[0-9A-HJKMNP-TV-Z]{12}$/));

/**
 * A store's own reference to a purchase (Samsung's invoice id, the fake store's receipt): opaque,
 * 1 to 128 characters with no `/`, `.`, `:` or space, so it can't be a URL. The server keeps
 * only its hash.
 */
export const storeRef = z.string().check(z.regex(/^[A-Za-z0-9_-]{1,128}$/));

/** A seat's label, sealed on the TV under a key from the household key: `secretbox(label, nonce, key)`. */
export const sealedLabelSchema = z.object({
  nonce: nonce24,
  ct: base64UrlRange(MAC_BYTES, SEAT_LABEL_MAX_BYTES + MAC_BYTES),
});
export type SealedLabel = z.infer<typeof sealedLabelSchema>;

// The TV's and the household's proofs (`tvFields`, `householdFields`) are wire.ts's: sync's requests carry them too.
/**
 * The app that asks, on every request that answers a token (step 71b2): the token's state follows
 * today's licence rule, which matches on the platform and the version. `trial: false` (step 78x1a)
 * is a TV with no free trial (it said "Not now" to its ID): the request that makes its row makes
 * it with its trial over. Absent, or `true`: a trial, as before.
 */
const appFields = { platform: z.enum(LICENCE_PLATFORMS), appVersion, trial: z.optional(z.boolean()) };

/** What a TV said yes to: the version it was shown, in which language, and when by the TV's clock. */
const agreement = z.object({ version: z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/)), lang: z.enum(AGREEMENT_LANGS), at: epochMs });

/**
 * `POST /v1/licence/check`, at the first paint and every 12 h (once in 30 days where nothing locks the TV): registers the TV the first time,
 * then answers its token. The country comes from the request's geo header, as for the config.
 * `storeCountry` (RELAY step 94c2) is the country the TV's own store says it is in (Samsung's
 * service country, LG's "LG Services country"), two capital letters; the server keeps the latest,
 * for the admin panel's VPN sign. Optional: a TV that gives none still checks.
 * `agreed` and `abroad` are what this TV said yes to and the server doesn't have yet (the terms, and
 * the question about data kept abroad): the first one of each version is kept (apps/web's agreements.ts).
 */
export const licenceCheckRequestSchema = z.object({ ...tvFields, ...appFields, storeCountry: z.optional(country), agreed: z.optional(agreement), abroad: z.optional(agreement) });
export type LicenceCheckRequest = z.infer<typeof licenceCheckRequestSchema>;

/** `POST /v1/licence/redeem`: a voucher (a beta tester's Home, a reviewer's). */
export const licenceRedeemRequestSchema = z.object({ ...tvFields, ...appFields, code: voucherCode });
export type LicenceRedeemRequest = z.infer<typeof licenceRedeemRequestSchema>;

/**
 * `POST /v1/licence/household` (create: the first TV claims `householdId`) and
 * `POST /v1/licence/seat` (join: a TV that holds the household key takes a seat, at most 5).
 * Both seat the calling TV under its sealed label and answer its token.
 */
export const householdSeatRequestSchema = z.object({ ...tvFields, ...appFields, ...householdFields, label: sealedLabelSchema });
export type HouseholdSeatRequest = z.infer<typeof householdSeatRequestSchema>;

/** `POST /v1/licence/seats`: the household's TVs (no token, so no platform or version). */
export const seatListRequestSchema = z.object({ ...tvFields, ...householdFields });
export type SeatListRequest = z.infer<typeof seatListRequestSchema>;

/** `POST /v1/licence/seat/remove`: any TV in the household removes any seat (its own too). */
export const seatRemoveRequestSchema = z.object({ ...tvFields, ...householdFields, seat: bytes16 });
export type SeatRemoveRequest = z.infer<typeof seatRemoveRequestSchema>;

/**
 * A removal's 409 (step 78x4): the household removed as many TVs as the server allows in its
 * window, and `until` is when one more is allowed again (the server's time).
 */
export const seatRemoveRefusalSchema = z.object({ error: z.literal('conflict'), until: epochMs });
export type SeatRemoveRefusal = z.infer<typeof seatRemoveRefusalSchema>;

/** One TV in the household: a random id the server gives the seat, its sealed label, and when. */
export const seatSchema = z.object({
  seat: bytes16,
  label: sealedLabelSchema,
  addedAt: epochMs,
  /** Its latest check. */
  seenAt: epochMs,
  /** The TV that asked. */
  self: z.boolean(),
  /**
   * A licence covers this TV now: what its own check would say (RELAY step 96m1). Optional: a
   * server before 96m sends none, and a TV before it strips the key (zod objects drop unknown keys).
   */
  covered: z.optional(z.boolean()),
});
export type Seat = z.infer<typeof seatSchema>;

/** The answer to the seat list and to a removal. */
export const seatListResponseSchema = z.object({
  seats: z.array(seatSchema).check(z.maxLength(LICENCE_SEATS_MAX)),
});
export type SeatListResponse = z.infer<typeof seatListResponseSchema>;

/**
 * `POST /v1/licence/purchase`: a purchase the TV made in a store whose receipt the server checks
 * (Samsung Checkout's invoice, verified and applied with the DPI key on the server; the fake
 * store's receipt). The licence joins the household. `country` is the TV's own (step 71c1):
 * Samsung's calls name it, and Samsung says it "must be retrieved from the TV"; the fake ignores it.
 */
export const purchaseRequestSchema = z.object({
  ...tvFields,
  ...appFields,
  ...householdFields,
  country,
  store: z.enum(PURCHASE_STORES),
  product: z.enum(LICENCE_PRODUCTS),
  receipt: storeRef,
  /** The terms the buyer agreed to on the TV before the store's own checkout. */
  agreed: z.optional(agreement),
});
export type PurchaseRequest = z.infer<typeof purchaseRequestSchema>;

/** Pages of Samsung's purchase list read at most (100 invoices each): the TV's and the server's limit (steps 71c1, 76a1). */
export const SAMSUNG_LIST_PAGES_MAX = 20;
/** Samsung Checkout's two zones: `DEV` (staging) and `PRD` (Samsung's `TVServerType`). */
export const SAMSUNG_ZONES = ['DEV', 'PRD'] as const;
export type SamsungZone = (typeof SAMSUNG_ZONES)[number];

/**
 * `POST /v1/licence/samsung` (step 76a1): what the TV needs to read one of Samsung Checkout's
 * lists itself, whose `CheckValue` only the server can make (it is keyed with the DPI key, which
 * never ships in the app). The product list's (`AppID + CountryCode`) for any TV the server knows;
 * the purchase list's (`AppID + CustomID + CountryCode + "2" + PageNumber`, the household's id as
 * the `CustomID`) for a TV that proves the household. `country` is the TV's own, as for a purchase.
 * The product list's `agreed` is the terms this TV agreed to last: the server answers it only for
 * the terms now published (legal Task 10), as Samsung's checkout follows it on the TV.
 */
export const samsungListRequestSchema = z.discriminatedUnion('list', [
  z.object({ ...tvFields, country, list: z.literal('products'), agreed: z.optional(agreement) }),
  z.object({ ...tvFields, ...householdFields, country, list: z.literal('purchases'), page: z.int().check(z.gte(1), z.lte(SAMSUNG_LIST_PAGES_MAX)) }),
]);
export type SamsungListRequest = z.infer<typeof samsungListRequestSchema>;

/**
 * The answer: the app id and the zone the server's own Samsung calls use (its `SAMSUNG_APP_ID` and
 * `SAMSUNG_DPI_ZONE`), so the TV buys where the server verifies, and the list's `CheckValue`
 * (Base64 of an HMAC-SHA256: 32 bytes).
 */
export const samsungListResponseSchema = z.object({
  appId: z.string().check(z.regex(/^[A-Za-z0-9._-]{1,64}$/)),
  zone: z.enum(SAMSUNG_ZONES),
  checkValue: z.string().check(z.regex(/^[A-Za-z0-9+/]{43}=$/)),
});
export type SamsungListResponse = z.infer<typeof samsungListResponseSchema>;

/**
 * `POST /v1/licence/payment` (decision 20, RELAY step 90b1, Omar's Q1): a TV seated in the
 * household is about to pay at Paymentwall (LG's form, or "Buy on your phone"'s QR), whose
 * pingback names only the household. The server keeps this TV as the household's payment start,
 * and the One the pingback brings covers it. The answer is 204, with no body. `product` is optional
 * (the phone QR's start doesn't know it); `upgrade` starts only for a code holding a One and no
 * Home, else 409 (RELAY step 90c1). `agreed` is what the buyer agreed to beside the pay button.
 */
export const paymentStartRequestSchema = z.object({ ...tvFields, ...householdFields, product: z.optional(z.enum(LICENCE_PRODUCTS)), agreed: z.optional(agreement) });
export type PaymentStartRequest = z.infer<typeof paymentStartRequestSchema>;

/**
 * `POST /v1/licence/refund-request`: the TV's buyer changed their mind and asks for the money back.
 * A person pays it back; the answer is the TV's token, whose `refund` then says `asked`.
 */
export const licenceRefundRequestSchema = z.object({ ...tvFields, ...appFields });
export type LicenceRefundRequest = z.infer<typeof licenceRefundRequestSchema>;

/** The token: the doc's exact text and its signature (check, redeem, household, seat and purchase answer it). */
export const licenceTokenResponseSchema = z.object({
  doc: z.string().check(z.minLength(2), z.maxLength(LICENCE_TOKEN_MAX_CHARS)),
  sig: signature64,
});
export type LicenceTokenResponse = z.infer<typeof licenceTokenResponseSchema>;

/**
 * The licence that covers a TV (`LICENCE_KINDS`): its One, a Home (an upgrade's included), or a
 * pass until a time (passes given again extend it).
 */
export const licenceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('one') }),
  z.object({ kind: z.literal('home') }),
  z.object({ kind: z.literal('pass'), until: epochMs }),
]);
export type Licence = z.infer<typeof licenceSchema>;

/**
 * What the TV's Lablo code holds (decision 20): a Home (an upgrade's included), its Ones (`ones`,
 * at most the seats), or a pass that still counts. A TV the code's licences don't cover learns
 * from it that it can join the code's Home, or upgrade the code's One. None when the TV has no
 * code, or the code holds nothing that counts.
 */
export const codeLicenceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('home') }),
  z.object({ kind: z.literal('one'), ones: z.int().check(z.gte(1), z.lte(LICENCE_SEATS_MAX)) }),
  z.object({ kind: z.literal('pass'), until: epochMs }),
]);
export type CodeLicence = z.infer<typeof codeLicenceSchema>;

/**
 * Whether this TV may ask the money back for a licence it bought (`REFUND_RULES`, by the country of
 * the purchase): `open` until `until`, or `asked` already. With `usedFrom`, only a licence that
 * wasn't used is paid back: playing something from then on uses it, and only the TV knows that.
 * Absent: nothing to ask for.
 */
export const tokenRefundSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('open'), until: epochMs, usedFrom: z.optional(epochMs) }),
  z.object({ state: z.literal('asked') }),
]);
export type TokenRefund = z.infer<typeof tokenRefundSchema>;

/**
 * A buyer's copy of the contract (the site's `/receipt/<token>`, legal run Task 10 step 3): a
 * licence's id or a website order's (`o` and 32 hex characters), a dot, and the server's signature.
 * The site's own check reads the same shape.
 */
export const RECEIPT_TOKEN = /^([1-9][0-9]{0,18}|o[0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/;

const tokenFields = {
  v: z.literal(1),
  /** b64url(SHA-256(tvId)): the TV checks the token is its own. */
  tvIdHash: bytes32,
  /** The TVs in the household; 0 when the TV is in none. */
  seats: z.int().check(z.gte(0), z.lte(LICENCE_SEATS_MAX)),
  /** The server's clock when it signed: the TV never counts time from before the largest it has seen. */
  serverNow: epochMs,
  /** The token holds until then; offline, the TV keeps it `graceDays` more. */
  expiresAt: epochMs,
  /** What the TV's code holds (decision 20, RELAY step 90b1), whether or not it covers this TV. */
  codeLicence: z.optional(codeLicenceSchema),
  /** A warning on this TV or its household while it runs (terms 20.3, legal Task 13); a build that doesn't know it drops it. */
  warn: z.optional(licenceWarnSchema),
};

const MAX_TOKEN_MS = LICENCE_TOKEN_MAX_DAYS * 86400000;

/**
 * The token's doc. `trial` carries its end; `licensed` its licence; `locked` and `exempt` (the
 * lock is off for this TV's store and country) nothing more. A field an older app doesn't know
 * is dropped; a new state needs a new `v`. **`blocked`** (RELAY step 94c3a): the admin panel
 * blocked this TV or froze its household, so it is `locked` with `blocked: true`, never a new
 * state: a build that doesn't know the field drops it and locks. **`why`** (legal Task 13) beside
 * it: the block's reason (`BLOCK_REASONS`), which the lock card says; a build that doesn't know it
 * drops it, and a token without it (a block with no reason) reads as before. **`stopping`**
 * (terms 9.3, legal Task 13) on a licence: it came from a code the panel stopped (a seller's code
 * sold against the terms), and this TV's licence ends then (`STOP_NOTICE_DAYS` after the first
 * check that said so); the token's `expiresAt` is no later, so a build that doesn't know the field
 * checks again then and is locked. **`warn`** (terms 20.3, legal Task 13), in any state: the panel
 * warned this TV or its household, with the reason and the date it runs to; sent only while it
 * runs, never to a blocked TV.
 */
export const licenceTokenDocSchema = z
  .discriminatedUnion('state', [
    z.object({ ...tokenFields, state: z.literal('trial'), trialEnds: epochMs }),
    z.object({ ...tokenFields, state: z.literal('licensed'), licence: licenceSchema, refund: z.optional(tokenRefundSchema), receipt: z.optional(z.string().check(z.regex(RECEIPT_TOKEN))), stopping: z.optional(epochMs) }),
    z.object({ ...tokenFields, state: z.literal('locked'), blocked: z.optional(z.literal(true)), why: z.optional(z.enum(BLOCK_REASONS)) }),
    z.object({ ...tokenFields, state: z.literal('exempt') }),
  ])
  .check(
    z.refine((token) => token.expiresAt > token.serverNow, { message: 'expiresAt must be after serverNow', path: ['expiresAt'] }),
    z.refine((token) => token.expiresAt - token.serverNow <= MAX_TOKEN_MS, { message: `a token holds at most ${LICENCE_TOKEN_MAX_DAYS} days`, path: ['expiresAt'] }),
  );
export type LicenceTokenDoc = z.infer<typeof licenceTokenDocSchema>;
