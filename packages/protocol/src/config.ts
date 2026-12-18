/**
 * The signed config (architecture.md §3.3 C): `tools/sign-config` signs the doc's exact text
 * with the offline Ed25519 key, `GET /v1/config` serves the text, its signature and the
 * request's country, and the app checks the signature (against either embedded key) before it
 * parses the text with `configDocSchema`. Step 30 builds the signing and the enforcement.
 *
 * Unknown fields are dropped, so a newer doc can add fields old apps ignore. A change an old
 * app must not misread (a new kill mode, a field with a new meaning) needs a new `v`, which
 * old apps refuse, keeping their cached copy.
 */
import * as z from 'zod/mini';
import { appVersion, bytes32, country, epochMs, link, platform, platformName, signature64, text } from './wire';

/** The doc's text: the config is small (the blocklist is hashes, about 45 bytes each). */
export const CONFIG_DOC_MAX_CHARS = 1048576;
/** Blocklist entries. */
export const BLOCKLIST_MAX = 20000;

export const KILL_MODES = ['notice', 'block-new-sources', 'disable-playback', 'disable-app'] as const;
export type KillMode = (typeof KILL_MODES)[number];

/** Versions from `min` to `max`, both included; a missing end is open. */
export const versionRange = z.object({
  min: z.optional(appVersion),
  max: z.optional(appVersion),
});

/**
 * What the user reads, from the doc (no catalog key can name new text): English and Arabic
 * always, French and Spanish when given (step 94h1). Apps before 1.1 drop `fr` and `es` and show
 * English, as an app does for a language the message lacks.
 */
export const configMessage = z.object({
  en: text(400),
  ar: text(400),
  fr: z.optional(text(400)),
  es: z.optional(text(400)),
});

/** A rule's stable name: 1 to 40 of lowercase ASCII letters, digits and `-`. */
export const ruleId = z.string().check(z.regex(/^[a-z0-9-]{1,40}$/));


/** Feature flags and tuning (the app's own defaults apply to whatever is missing). */
export const tunables = z.object({
  liveBufferSeconds: z.optional(z.number().check(z.gte(0), z.lte(60))),
  vodBufferSeconds: z.optional(z.number().check(z.gte(0), z.lte(120))),
  openTimeoutMs: z.optional(z.int().check(z.gte(1000), z.lte(120000))),
  stallTimeoutMs: z.optional(z.int().check(z.gte(1000), z.lte(120000))),
  epgDaysBack: z.optional(z.int().check(z.gte(0), z.lte(14))),
  epgDaysAhead: z.optional(z.int().check(z.gte(0), z.lte(14))),
  /** Per telemetry event kind, the share of installs that send it (0 to 1). */
  telemetrySampling: z.optional(z.record(z.string().check(z.regex(/^[a-z_]{1,32}$/)), z.number().check(z.gte(0), z.lte(1)))),
});

/**
 * Lablo's test stream (RELAY step 40b): Settings › "Check the connection" offers to play it when the
 * doc names it. Optional, so older docs and older apps are unchanged (an old app drops the field).
 * `pnpm sign-config sign` takes only an https link: every TV plays it from Lablo's storage.
 */
export const testStream = z.object({
  url: link,
});

/** The speed test's file: at least this many bytes (a smaller one measures nothing). */
export const SPEED_TEST_MIN_BYTES = 1000000;
/** At most this many: the most a TV downloads for one test. */
export const SPEED_TEST_MAX_BYTES = 50000000;

/**
 * Lablo's speed test file (RELAY step 64a): Settings › "Check the connection" downloads it for up
 * to 8 s and reads the speed. Optional, as `testStream` (an old app drops the field).
 * `bytes` is the file's size, and the most a TV downloads (the test ends there). `pnpm
 * sign-config sign` takes only an https link: every TV downloads it from Lablo's storage.
 */
export const speedTest = z.object({
  url: link,
  bytes: z.int().check(z.gte(SPEED_TEST_MIN_BYTES), z.lte(SPEED_TEST_MAX_BYTES)),
});

/** The licence's rules (ADR-016). */
export const LICENCE_RULES_MAX = 100;
/** The token keys a doc lists: the one signing now, the next, and room to rotate. */
export const LICENCE_TOKEN_KEYS_MAX = 4;

/** The countries `offer` lists at most (ISO 3166-1 has 249). */
export const OFFER_COUNTRIES_MAX = 250;

/**
 * Where Lablo is offered (`offeredIn`, ./rules.ts): the website and the stores sell only there, a
 * new TV whose store says another country stops at setup, and one set up before sends no reports,
 * backup or sync. Optional: without it every country is open (the development config). `pnpm
 * sign-config` refuses a production config without one.
 */
export const offer = z.object({ countries: z.array(country).check(z.minLength(1), z.maxLength(OFFER_COUNTRIES_MAX)) });

/**
 * The doc's schemas around one reading of a rule's platform (step 100a): `platform` (the names
 * Lablo ships on) for whoever writes or serves a config, `platformName` (any name) for the TV's own
 * reading. One builder, so the two can't drift, and the TV's config worker carries its code once.
 */
function docSchemas<P extends z.ZodMiniType<string, string>>(platformSchema: P) {
  /**
   * A rule's conditions (`@lablo/protocol/rules`' `matchesRule`): it matches when every condition
   * it has holds; one with no conditions matches everyone.
   */
  const ruleMatch = z.object({
    platform: z.optional(platformSchema),
    versions: z.optional(versionRange),
    countries: z.optional(z.array(country).check(z.minLength(1), z.maxLength(250))),
  });

  const killRule = z.object({
    /** A stable name, so the app shows a notice once. */
    id: ruleId,
    match: ruleMatch,
    mode: z.enum(KILL_MODES),
    message: z.optional(configMessage),
  });

  /**
   * Whether the lock is on for the TVs a rule matches (ADR-016, RELAY step 70a). The first rule
   * that matches a TV decides (`licenceRuleFor`); none means the lock is off. `from` is the day the
   * lock came on: a TV first seen before it gets the whole trial from that day.
   */
  const licenceRule = z.discriminatedUnion('lock', [
    z.object({ id: ruleId, match: ruleMatch, lock: z.literal(true), from: epochMs }),
    z.object({ id: ruleId, match: ruleMatch, lock: z.literal(false) }),
  ]);

  /**
   * Whether the TVs a rule matches offer the website's QR on the Buy screen (RELAY step 78w4b1,
   * ADR-016 §C): the first rule that matches a TV decides (`licenceRuleFor`, as `rules`); none, or
   * no list, means off. The server doesn't read it: it sells wherever `LABLO_WEB_PRICES` is set.
   */
  const licenceWebRule = z.object({ id: ruleId, match: ruleMatch, on: z.boolean() });

  /**
   * The licence's policy (ADR-016): which TVs the lock is on for, the trial's and the offline
   * grace's days, and the public keys that may sign a licence token (the server's online key, and
   * the next one while it rotates). Optional: without it the lock is off on every TV, and a v1 app
   * drops the field. `web` (step 78w4b1, optional) says where the Buy screen offers the website's QR.
   */
  const licencePolicy = z.object({
    rules: z.array(licenceRule).check(z.maxLength(LICENCE_RULES_MAX)),
    web: z.optional(z.array(licenceWebRule).check(z.maxLength(LICENCE_RULES_MAX))),
    trialDays: z.int().check(z.gte(1), z.lte(365)),
    graceDays: z.int().check(z.gte(0), z.lte(90)),
    tokenKeys: z.array(bytes32).check(z.minLength(1), z.maxLength(LICENCE_TOKEN_KEYS_MAX)),
  });

  const doc = z
    .object({
      v: z.literal(1),
      issuedAt: epochMs,
      expiresAt: epochMs,
      /** Each platform's lowest version that may run (`android` from step 100a; an older app drops a name it doesn't know). */
      minVersion: z.object({ tizen: z.optional(appVersion), webos: z.optional(appVersion), android: z.optional(appVersion) }),
      kill: z.array(killRule).check(z.maxLength(100)),
      blocklist: z.object({
        salt: z.string().check(z.regex(/^[A-Za-z0-9_-]{16,64}$/)),
        /** `blocklistHash(salt, host)` of each blocked host: 32 bytes, base64url. */
        hashes: z.array(bytes32).check(z.maxLength(BLOCKLIST_MAX)),
      }),
      flags: z.record(z.string().check(z.regex(/^[a-z][A-Za-z0-9]{0,39}$/)), z.boolean()),
      tunables,
      testStream: z.optional(testStream),
      speedTest: z.optional(speedTest),
      licence: z.optional(licencePolicy),
      offer: z.optional(offer),
    })
    .check(
      z.refine((d) => d.expiresAt > d.issuedAt, { message: 'expiresAt must be after issuedAt', path: ['expiresAt'] }),
    );

  return { ruleMatch, killRule, licenceRule, licenceWebRule, licencePolicy, doc };
}

/** The strict reading: whoever writes or serves a config (sign-config, the panel, the server). */
const strict = /* @__PURE__ */ docSchemas(platform);
export const ruleMatch = strict.ruleMatch;
export const killRule = strict.killRule;
export const licenceRule = strict.licenceRule;
export const licenceWebRule = strict.licenceWebRule;
export const licencePolicy = strict.licencePolicy;
export type LicencePolicy = z.infer<typeof licencePolicy>;
export const configDocSchema = strict.doc;
export type ConfigDoc = z.infer<typeof configDocSchema>;

/**
 * The TV's reading of a verified doc (step 100a, `@lablo/data`'s config check): a rule may name a
 * platform this build doesn't know, which matches no TV here (`matchesRule`), so a config written
 * for a later app is still taken whole: its kill rules, blocklist and licence included. Before it, one
 * such rule made the TV refuse the doc.
 */
export const tvConfigDocSchema = /* @__PURE__ */ docSchemas(platformName).doc;
export type TvConfigDoc = z.infer<typeof tvConfigDocSchema>;

/** The doc's exact signed text and its Ed25519 signature. */
export const signedConfigSchema = z.object({
  doc: z.string().check(z.minLength(2), z.maxLength(CONFIG_DOC_MAX_CHARS)),
  sig: signature64,
});
export type SignedConfig = z.infer<typeof signedConfigSchema>;

/** `GET /v1/config`: the signed doc and the country from the request's geo header (unsigned). */
export const configResponseSchema = z.extend(signedConfigSchema, {
  country: z.nullable(country),
});
export type ConfigResponse = z.infer<typeof configResponseSchema>;
