/**
 * The protocol's shared samples (RELAY step 29b2a): inputs for every schema with the verdict
 * each must get, as `code@path` per issue (none: valid) and, where parsing changes the value
 * (unknown fields dropped), the output. `checkSamples` runs them in Node (the unit tests) and
 * in the old engines (the vectors page, in a page and in a Blob worker), so zod's parsing is
 * held to the same answers on Chromium 53, 56 and 68 as in Node.
 *
 * ASCII only (non-ASCII text is built from char codes).
 */
import { BACKUP_CT_MAX_CHARS } from './backup';
import { SEAT_LABEL_CT_MAX_CHARS } from './licence';
import { PAIR_CT_MAX_CHARS } from './pairing';
import { SYNC_CT_MAX_BYTES } from './sync-limits';
import { base64UrlLength } from './wire';

export type SampleSchema =
  | 'configDoc'
  | 'tvConfigDoc'
  | 'configResponse'
  | 'pairCreateRequest'
  | 'pairCreateResponse'
  | 'pairTvKeyResponse'
  | 'sealedPayload'
  | 'pairUploadRequest'
  | 'pairUploadResponse'
  | 'pairPollResponse'
  | 'pairStatusRequest'
  | 'pairProgressResponse'
  | 'pairFileUrlResponse'
  | 'pairPayload'
  | 'backupEnvelope'
  | 'lookupId'
  | 'telemetryBatch'
  | 'telemetryEvent'
  | 'licenceCheckRequest'
  | 'licenceRedeemRequest'
  | 'householdSeatRequest'
  | 'seatListRequest'
  | 'seatRemoveRequest'
  | 'seatListResponse'
  | 'seatRemoveRefusal'
  | 'purchaseRequest'
  | 'samsungListRequest'
  | 'samsungListResponse'
  | 'paymentStartRequest'
  | 'licenceTokenResponse'
  | 'licenceTokenDoc'
  | 'relayOpenResponse'
  | 'relayNotice'
  | 'relayPhoneBody'
  | 'relayTvBody'
  | 'syncEnvelope'
  | 'syncPullRequest'
  | 'syncPullResponse'
  | 'syncPushRequest'
  | 'syncPushResponse';

export interface ProtocolSample {
  readonly name: string;
  readonly schema: SampleSchema;
  readonly input: unknown;
  /** Every issue zod reports, as `code@path` in its order; empty when the input is valid. */
  readonly issues: readonly string[];
  /** The parsed value when it differs from the input. */
  readonly output?: unknown;
}

/** A valid base64url string of 32, 24, 16 or 64 bytes. */
const KEY = `${'x'.repeat(42)}w`;
const KEY_2 = `${'Ab-_'.repeat(10)}AbE`;
const NONCE = 'n'.repeat(32);
const ID = `${'k'.repeat(21)}g`;
const SIG = `${'s'.repeat(85)}Q`;
/** 16 bytes (the shortest ciphertext), 17 bytes, 18 bytes. */
const CT_16 = `${'c'.repeat(21)}w`;
const CT_17 = `${'c'.repeat(22)}A`;
const CT_18 = 'c'.repeat(24);
const T0 = 1795000000000;
const T1 = T0 + 86400000;
/** "Please update" in Arabic. */
const AR = String.fromCharCode(0x064a, 0x0631, 0x062c, 0x0649, 0x0020, 0x0627, 0x0644, 0x062a, 0x062d, 0x062f, 0x064a, 0x062b);

const configMinimal = {
  v: 1,
  issuedAt: T0,
  expiresAt: T1,
  minVersion: {},
  kill: [],
  blocklist: { salt: 'salt-of-sixteen-', hashes: [] },
  flags: {},
  tunables: {},
};

const killRule = {
  id: 'old-player-bug',
  match: { platform: 'webos', versions: { min: '1.0.0', max: '1.2.3' }, countries: ['AE', 'SA'] },
  mode: 'notice',
  message: { en: 'Please update the app.', ar: AR },
};

const configFull = {
  v: 1,
  issuedAt: T0,
  expiresAt: T1,
  minVersion: { tizen: '1.0.0', webos: '1.1.0' },
  kill: [killRule, { id: 'all-off', match: {}, mode: 'disable-app' }],
  blocklist: { salt: 'Zx9-salt_0123456789', hashes: [KEY, KEY_2] },
  flags: { parental: true, radio: false },
  tunables: {
    liveBufferSeconds: 2.5,
    vodBufferSeconds: 10,
    openTimeoutMs: 15000,
    stallTimeoutMs: 8000,
    epgDaysBack: 2,
    epgDaysAhead: 7,
    telemetrySampling: { play_result: 0.1, crash: 1 },
  },
  testStream: { url: 'https://media.lablo.example/test/pattern.m3u8' },
  speedTest: { url: 'https://media.lablo.example/test/speed-25mb.bin', bytes: 25000000 },
};

const sealed = { phonePk: KEY, nonce: NONCE, ct: CT_18 };
const file = { key: ID, fileKey: KEY, base: NONCE, size: 1048577 };
const event = { kind: 'stall', at: T0, recovered: true, attempts: 2 };

const config = (changes: Record<string, unknown>): Record<string, unknown> => ({ ...configMinimal, ...changes });

const DAY = 86400000;
/** The licence policy (RELAY step 70a): the lock on for the LG in two countries from T0, off for the rest. */
const licencePolicy = {
  rules: [
    { id: 'lg-gcc', match: { platform: 'webos', countries: ['AE', 'SA'] }, lock: true, from: T0 },
    { id: 'everyone-else', match: {}, lock: false },
  ],
  trialDays: 42,
  graceDays: 14,
  tokenKeys: [KEY, KEY_2],
};
const withLicence = (changes: Record<string, unknown>): Record<string, unknown> => config({ licence: { ...licencePolicy, ...changes } });
const withLicenceRule = (rule: Record<string, unknown>): Record<string, unknown> => withLicence({ rules: [rule] });
/** `count` rules, each for one version. */
const licenceRules = (count: number): Array<Record<string, unknown>> => {
  const rules: Array<Record<string, unknown>> = [];
  for (let i = 0; i < count; i++) rules.push({ id: `v${i}`, match: { versions: { min: `1.${i}.0`, max: `1.${i}.9` } }, lock: false });
  return rules;
};
/** `count` rules of the website's QR (step 78w4b1), each for one version. */
const webRules = (count: number): Array<Record<string, unknown>> => {
  const rules: Array<Record<string, unknown>> = [];
  for (let i = 0; i < count; i++) rules.push({ id: `v${i}`, match: { versions: { min: `1.${i}.0`, max: `1.${i}.9` } }, on: true });
  return rules;
};
const withWebRule = (rule: Record<string, unknown>): Record<string, unknown> => withLicence({ web: [rule] });

/** A TV's proof and a household's (step 70a): 32-byte values, base64url. */
const tv = { tvId: KEY, secret: KEY_2 };
/** The app's platform and version, on each licence request that answers a token (step 71b2). */
const client = { platform: 'webos', appVersion: '1.1.0' };
const household = { householdId: KEY_2, auth: KEY };
const label = { nonce: NONCE, ct: CT_17 };
const seat = { seat: ID, label, addedAt: T0, seenAt: T1, self: true };
/** A panel's link with a login: no licence field may take it. */
const PANEL = 'https://panel.example/get.php?username=u&password=p';
const token = { v: 1, tvIdHash: KEY, seats: 0, serverNow: T0, expiresAt: T0 + 7 * DAY };
const trialToken = { ...token, state: 'trial', trialEnds: T0 + 42 * DAY };
const withKill = (changes: Record<string, unknown>): Record<string, unknown> => config({ kill: [{ ...killRule, ...changes }] });

/** Sync (step 80b1): slots (32 bytes each), an envelope, a map of `count` slots. */
const slotOf = (i: number): string => `${String.fromCharCode(65 + i)}${'x'.repeat(41)}w`;
const S0 = slotOf(0);
const S1 = slotOf(1);
const envelope = { v: 1, nonce: NONCE, ct: CT_17 };
const SYNC_CT_MAX_CHARS = base64UrlLength(SYNC_CT_MAX_BYTES);
const slots = (count: number, value: unknown): Record<string, unknown> => {
  const map: Record<string, unknown> = {};
  for (let i = 0; i < count; i++) map[slotOf(i)] = value;
  return map;
};

/** The relay's bodies (step 77b2): content keys as core makes them, a group, a phone's edit. */
const XKEY = 'x:src1:live:12345';
const MKEY = 'm:src1:k3j9a2:0';
const GROUP = { src: 'src1', name: 'News' };
const phoneEdit = (kind: string, change: Record<string, unknown>): Record<string, unknown> => ({ k: 'edit', n: 7, edit: { kind, change } });
const item = { t: 'item', key: XKEY, kind: 'live', name: AR, num: 12 };
const lineupPage = (row: Record<string, unknown>): Record<string, unknown> => ({ k: 'lineup', re: 6, total: 40, from: 0, rows: [row] });

export const SAMPLES: readonly ProtocolSample[] = [
  // The config doc (architecture.md §3.3 C).
  { name: 'config.minimal', schema: 'configDoc', input: configMinimal, issues: [] },
  { name: 'config.full', schema: 'configDoc', input: configFull, issues: [] },
  { name: 'config.unknown-fields-dropped', schema: 'configDoc', input: config({ later: { x: 1 }, tunables: { later: 5 } }), issues: [], output: configMinimal },
  { name: 'config.not-an-object', schema: 'configDoc', input: null, issues: ['invalid_type@'] },
  { name: 'config.version-2', schema: 'configDoc', input: config({ v: 2 }), issues: ['invalid_value@v'] },
  { name: 'config.expires-before-issued', schema: 'configDoc', input: config({ expiresAt: T0 }), issues: ['custom@expiresAt'] },
  { name: 'config.time-not-integer', schema: 'configDoc', input: config({ issuedAt: T0 + 0.5 }), issues: ['invalid_type@issuedAt'] },
  { name: 'config.time-negative', schema: 'configDoc', input: config({ issuedAt: -1 }), issues: ['too_small@issuedAt'] },
  { name: 'config.min-version-short', schema: 'configDoc', input: config({ minVersion: { tizen: '1.2' } }), issues: ['invalid_format@minVersion.tizen'] },
  { name: 'config.kill-mode-unknown', schema: 'configDoc', input: withKill({ mode: 'self-destruct' }), issues: ['invalid_value@kill.0.mode'] },
  { name: 'config.kill-id-upper', schema: 'configDoc', input: withKill({ id: 'Old' }), issues: ['invalid_format@kill.0.id'] },
  { name: 'config.kill-country-lower', schema: 'configDoc', input: withKill({ match: { countries: ['ae'] } }), issues: ['invalid_format@kill.0.match.countries.0'] },
  { name: 'config.kill-countries-empty', schema: 'configDoc', input: withKill({ match: { countries: [] } }), issues: ['too_small@kill.0.match.countries'] },
  { name: 'config.kill-platform-unknown', schema: 'configDoc', input: withKill({ match: { platform: 'zetaos' } }), issues: ['invalid_value@kill.0.match.platform'] },
  { name: 'config.kill-platform-android', schema: 'configDoc', input: withKill({ match: { platform: 'android' } }), issues: [] },
  // Step 100a: the TV's own reading takes any platform's name, so a rule for a later app matches no TV and the doc still applies.
  { name: 'tv-config.minimal', schema: 'tvConfigDoc', input: configMinimal, issues: [] },
  { name: 'tv-config.full', schema: 'tvConfigDoc', input: configFull, issues: [] },
  { name: 'tv-config.kill-platform-later', schema: 'tvConfigDoc', input: withKill({ match: { platform: 'zetaos' } }), issues: [] },
  { name: 'tv-config.kill-platform-upper', schema: 'tvConfigDoc', input: withKill({ match: { platform: 'Tizen' } }), issues: ['invalid_format@kill.0.match.platform'] },
  { name: 'tv-config.kill-platform-too-long', schema: 'tvConfigDoc', input: withKill({ match: { platform: 'z'.repeat(17) } }), issues: ['invalid_format@kill.0.match.platform'] },
  { name: 'tv-config.kill-platform-empty', schema: 'tvConfigDoc', input: withKill({ match: { platform: '' } }), issues: ['invalid_format@kill.0.match.platform'] },
  { name: 'tv-config.kill-mode-unknown', schema: 'tvConfigDoc', input: withKill({ match: { platform: 'zetaos' }, mode: 'self-destruct' }), issues: ['invalid_value@kill.0.mode'] },
  { name: 'tv-config.licence-rule-platform-later', schema: 'tvConfigDoc', input: withLicenceRule({ id: 'zeta', match: { platform: 'zetaos' }, lock: true, from: T1 }), issues: [] },
  { name: 'tv-config.licence-web-platform-later', schema: 'tvConfigDoc', input: withWebRule({ id: 'zeta', match: { platform: 'zetaos' }, on: true }), issues: [] },
  { name: 'tv-config.min-version-later-dropped', schema: 'tvConfigDoc', input: config({ minVersion: { tizen: '1.2.0', zetaos: '9.0.0' } }), issues: [], output: config({ minVersion: { tizen: '1.2.0' } }) },
  { name: 'tv-config.expires-before-issued', schema: 'tvConfigDoc', input: config({ expiresAt: T0 }), issues: ['custom@expiresAt'] },
  { name: 'config.kill-message-no-ar', schema: 'configDoc', input: withKill({ message: { en: 'Update.' } }), issues: ['invalid_type@kill.0.message.ar'] },
  { name: 'config.kill-message-blank', schema: 'configDoc', input: withKill({ message: { en: '   ', ar: AR } }), issues: ['invalid_format@kill.0.message.en'] },
  // Step 94h1: French and Spanish are optional; an app before 1.1 drops them (unknown fields).
  { name: 'config.kill-message-fr-es', schema: 'configDoc', input: withKill({ message: { en: 'Update.', ar: AR, fr: 'Mettez à jour.', es: 'Actualice.' } }), issues: [] },
  { name: 'config.kill-message-fr-blank', schema: 'configDoc', input: withKill({ message: { en: 'Update.', ar: AR, fr: '  ' } }), issues: ['invalid_format@kill.0.message.fr'] },
  { name: 'config.kill-message-es-long', schema: 'configDoc', input: withKill({ message: { en: 'Update.', ar: AR, es: 'a'.repeat(401) } }), issues: ['too_big@kill.0.message.es'] },
  { name: 'config.blocklist-salt-short', schema: 'configDoc', input: config({ blocklist: { salt: 'short', hashes: [] } }), issues: ['invalid_format@blocklist.salt'] },
  { name: 'config.blocklist-hash-unused-bits', schema: 'configDoc', input: config({ blocklist: { salt: 'salt-of-sixteen-', hashes: [`${'x'.repeat(42)}x`] } }), issues: ['invalid_format@blocklist.hashes.0'] },
  { name: 'config.blocklist-hash-padded', schema: 'configDoc', input: config({ blocklist: { salt: 'salt-of-sixteen-', hashes: [`${KEY}=`] } }), issues: ['invalid_format@blocklist.hashes.0'] },
  { name: 'config.flag-not-boolean', schema: 'configDoc', input: config({ flags: { radio: 1 } }), issues: ['invalid_type@flags.radio'] },
  { name: 'config.flag-key-upper', schema: 'configDoc', input: config({ flags: { Radio: true } }), issues: ['invalid_key@flags.Radio'] },
  { name: 'config.tunable-too-big', schema: 'configDoc', input: config({ tunables: { liveBufferSeconds: 61 } }), issues: ['too_big@tunables.liveBufferSeconds'] },
  { name: 'config.test-stream-not-http', schema: 'configDoc', input: config({ testStream: { url: 'ftp://media.lablo.example/pattern.ts' } }), issues: ['invalid_format@testStream.url'] },
  { name: 'config.test-stream-no-url', schema: 'configDoc', input: config({ testStream: {} }), issues: ['invalid_type@testStream.url'] },
  { name: 'config.speed-test-not-http', schema: 'configDoc', input: config({ speedTest: { url: 'ftp://media.lablo.example/speed.bin', bytes: 25000000 } }), issues: ['invalid_format@speedTest.url'] },
  { name: 'config.speed-test-no-bytes', schema: 'configDoc', input: config({ speedTest: { url: 'https://media.lablo.example/speed.bin' } }), issues: ['invalid_type@speedTest.bytes'] },
  { name: 'config.speed-test-bytes-fraction', schema: 'configDoc', input: config({ speedTest: { url: 'https://media.lablo.example/speed.bin', bytes: 1000000.5 } }), issues: ['invalid_type@speedTest.bytes'] },
  { name: 'config.speed-test-too-small', schema: 'configDoc', input: config({ speedTest: { url: 'https://media.lablo.example/speed.bin', bytes: 999999 } }), issues: ['too_small@speedTest.bytes'] },
  { name: 'config.speed-test-too-big', schema: 'configDoc', input: config({ speedTest: { url: 'https://media.lablo.example/speed.bin', bytes: 50000001 } }), issues: ['too_big@speedTest.bytes'] },
  { name: 'config.speed-test-smallest', schema: 'configDoc', input: config({ speedTest: { url: 'https://media.lablo.example/speed.bin', bytes: 1000000 } }), issues: [] },
  { name: 'config.speed-test-largest', schema: 'configDoc', input: config({ speedTest: { url: 'https://media.lablo.example/speed.bin', bytes: 50000000 } }), issues: [] },
  { name: 'config.sampling-over-one', schema: 'configDoc', input: config({ tunables: { telemetrySampling: { crash: 1.5 } } }), issues: ['too_big@tunables.telemetrySampling.crash'] },
  {
    name: 'config.two-issues',
    schema: 'configDoc',
    input: config({ v: 2, flags: { radio: 'yes' } }),
    issues: ['invalid_value@v', 'invalid_type@flags.radio'],
  },
  // The licence policy (step 70a).
  { name: 'config.licence', schema: 'configDoc', input: withLicence({}), issues: [] },
  { name: 'config.licence-no-rules', schema: 'configDoc', input: withLicence({ rules: [] }), issues: [] },
  { name: 'config.licence-100-rules', schema: 'configDoc', input: withLicence({ rules: licenceRules(100) }), issues: [] },
  { name: 'config.licence-101-rules', schema: 'configDoc', input: withLicence({ rules: licenceRules(101) }), issues: ['too_big@licence.rules'] },
  { name: 'config.licence-rule-versions', schema: 'configDoc', input: withLicenceRule({ id: 'new-builds', match: { versions: { min: '1.1.0' } }, lock: true, from: T1 }), issues: [] },
  { name: 'config.licence-lock-on-no-from', schema: 'configDoc', input: withLicenceRule({ id: 'on', match: {}, lock: true }), issues: ['invalid_type@licence.rules.0.from'] },
  {
    name: 'config.licence-lock-off-from-dropped',
    schema: 'configDoc',
    input: withLicenceRule({ id: 'off', match: {}, lock: false, from: T0 }),
    issues: [],
    output: withLicenceRule({ id: 'off', match: {}, lock: false }),
  },
  { name: 'config.licence-lock-not-boolean', schema: 'configDoc', input: withLicenceRule({ id: 'on', match: {}, lock: 'on', from: T0 }), issues: ['invalid_union@licence.rules.0.lock'] },
  { name: 'config.licence-from-negative', schema: 'configDoc', input: withLicenceRule({ id: 'on', match: {}, lock: true, from: -1 }), issues: ['too_small@licence.rules.0.from'] },
  { name: 'config.licence-rule-id-upper', schema: 'configDoc', input: withLicenceRule({ id: 'LG', match: {}, lock: false }), issues: ['invalid_format@licence.rules.0.id'] },
  { name: 'config.licence-rule-country-lower', schema: 'configDoc', input: withLicenceRule({ id: 'gcc', match: { countries: ['ae'] }, lock: false }), issues: ['invalid_format@licence.rules.0.match.countries.0'] },
  { name: 'config.licence-rule-platform-unknown', schema: 'configDoc', input: withLicenceRule({ id: 'tv', match: { platform: 'zetaos' }, lock: false }), issues: ['invalid_value@licence.rules.0.match.platform'] },
  { name: 'config.licence-web-platform-unknown', schema: 'configDoc', input: withWebRule({ id: 'tv', match: { platform: 'zetaos' }, on: true }), issues: ['invalid_value@licence.web.0.match.platform'] },
  { name: 'config.min-version-android', schema: 'configDoc', input: config({ minVersion: { android: '1.1.0' } }), issues: [] },
  { name: 'config.licence-trial-zero', schema: 'configDoc', input: withLicence({ trialDays: 0 }), issues: ['too_small@licence.trialDays'] },
  { name: 'config.licence-trial-year', schema: 'configDoc', input: withLicence({ trialDays: 365 }), issues: [] },
  { name: 'config.licence-trial-too-long', schema: 'configDoc', input: withLicence({ trialDays: 366 }), issues: ['too_big@licence.trialDays'] },
  { name: 'config.licence-trial-fraction', schema: 'configDoc', input: withLicence({ trialDays: 41.5 }), issues: ['invalid_type@licence.trialDays'] },
  { name: 'config.licence-no-grace', schema: 'configDoc', input: withLicence({ graceDays: 0 }), issues: [] },
  { name: 'config.licence-grace-negative', schema: 'configDoc', input: withLicence({ graceDays: -1 }), issues: ['too_small@licence.graceDays'] },
  { name: 'config.licence-grace-90', schema: 'configDoc', input: withLicence({ graceDays: 90 }), issues: [] },
  { name: 'config.licence-grace-too-long', schema: 'configDoc', input: withLicence({ graceDays: 91 }), issues: ['too_big@licence.graceDays'] },
  { name: 'config.licence-no-token-keys', schema: 'configDoc', input: withLicence({ tokenKeys: [] }), issues: ['too_small@licence.tokenKeys'] },
  { name: 'config.licence-four-token-keys', schema: 'configDoc', input: withLicence({ tokenKeys: [KEY, KEY_2, KEY, KEY_2] }), issues: [] },
  { name: 'config.licence-five-token-keys', schema: 'configDoc', input: withLicence({ tokenKeys: [KEY, KEY_2, KEY, KEY_2, KEY] }), issues: ['too_big@licence.tokenKeys'] },
  { name: 'config.licence-token-key-short', schema: 'configDoc', input: withLicence({ tokenKeys: [ID] }), issues: ['invalid_format@licence.tokenKeys.0'] },
  // Where Lablo is offered: optional, two capital letters each.
  { name: 'config.offer', schema: 'configDoc', input: config({ offer: { countries: ['US', 'EG'] } }), issues: [] },
  { name: 'config.offer-empty', schema: 'configDoc', input: config({ offer: { countries: [] } }), issues: ['too_small@offer.countries'] },
  { name: 'config.offer-lower', schema: 'configDoc', input: config({ offer: { countries: ['us'] } }), issues: ['invalid_format@offer.countries.0'] },
  { name: 'config.offer-any', schema: 'configDoc', input: config({ offer: { countries: ['*'] } }), issues: ['invalid_format@offer.countries.0'] },
  { name: 'config.licence-no-rules-field', schema: 'configDoc', input: config({ licence: { trialDays: 42, graceDays: 14, tokenKeys: [KEY] } }), issues: ['invalid_type@licence.rules'] },
  // The website's QR on the TV (step 78w4b1): optional, the first rule that matches decides.
  {
    name: 'config.licence-web',
    schema: 'configDoc',
    input: withLicence({ web: [{ id: 'gcc', match: { platform: 'webos', countries: ['AE', 'SA'] }, on: true }, { id: 'rest', match: {}, on: false }] }),
    issues: [],
  },
  { name: 'config.licence-web-empty', schema: 'configDoc', input: withLicence({ web: [] }), issues: [] },
  { name: 'config.licence-web-100-rules', schema: 'configDoc', input: withLicence({ web: webRules(100) }), issues: [] },
  { name: 'config.licence-web-101-rules', schema: 'configDoc', input: withLicence({ web: webRules(101) }), issues: ['too_big@licence.web'] },
  { name: 'config.licence-web-not-a-list', schema: 'configDoc', input: withLicence({ web: { on: true } }), issues: ['invalid_type@licence.web'] },
  { name: 'config.licence-web-on-not-boolean', schema: 'configDoc', input: withWebRule({ id: 'on', match: {}, on: 'yes' }), issues: ['invalid_type@licence.web.0.on'] },
  { name: 'config.licence-web-no-on', schema: 'configDoc', input: withWebRule({ id: 'on', match: {} }), issues: ['invalid_type@licence.web.0.on'] },
  { name: 'config.licence-web-no-match', schema: 'configDoc', input: withWebRule({ id: 'on', on: true }), issues: ['invalid_type@licence.web.0.match'] },
  { name: 'config.licence-web-id-upper', schema: 'configDoc', input: withWebRule({ id: 'GCC', match: {}, on: true }), issues: ['invalid_format@licence.web.0.id'] },
  { name: 'config.licence-web-country-lower', schema: 'configDoc', input: withWebRule({ id: 'gcc', match: { countries: ['sa'] }, on: true }), issues: ['invalid_format@licence.web.0.match.countries.0'] },
  {
    name: 'config.licence-web-lock-dropped',
    schema: 'configDoc',
    input: withWebRule({ id: 'gcc', match: {}, on: true, lock: true, from: T0 }),
    issues: [],
    output: withWebRule({ id: 'gcc', match: {}, on: true }),
  },
  { name: 'configResponse.valid', schema: 'configResponse', input: { doc: '{"v":1}', sig: SIG, country: 'AE' }, issues: [] },
  { name: 'configResponse.no-country', schema: 'configResponse', input: { doc: '{"v":1}', sig: SIG, country: null }, issues: [] },
  { name: 'configResponse.country-missing', schema: 'configResponse', input: { doc: '{"v":1}', sig: SIG }, issues: ['invalid_type@country'] },
  { name: 'configResponse.sig-short', schema: 'configResponse', input: { doc: '{"v":1}', sig: KEY, country: 'AE' }, issues: ['invalid_format@sig'] },

  // Pairing (architecture.md §3.2, §3.3 A).
  { name: 'pair.create', schema: 'pairCreateRequest', input: { tvPk: KEY }, issues: [] },
  { name: 'pair.create-key-padded', schema: 'pairCreateRequest', input: { tvPk: `${KEY}=` }, issues: ['invalid_format@tvPk'] },
  { name: 'pair.create-key-plus', schema: 'pairCreateRequest', input: { tvPk: `+${KEY.slice(1)}` }, issues: ['invalid_format@tvPk'] },
  { name: 'pair.create-check', schema: 'pairCreateRequest', input: { tvPk: KEY, purpose: 'check' }, issues: [] },
  { name: 'pair.create-add', schema: 'pairCreateRequest', input: { tvPk: KEY, purpose: 'add' }, issues: [] },
  { name: 'pair.create-purpose-unknown', schema: 'pairCreateRequest', input: { tvPk: KEY, purpose: 'reset' }, issues: ['invalid_value@purpose'] },
  { name: 'pair.created', schema: 'pairCreateResponse', input: { sid: ID, code: '7K3M9QZT', pollToken: KEY_2, exp: T1 }, issues: [] },
  { name: 'pair.created-code-with-i', schema: 'pairCreateResponse', input: { sid: ID, code: '7K3M9QZI', pollToken: KEY_2, exp: T1 }, issues: ['invalid_format@code'] },
  { name: 'pair.created-code-lower', schema: 'pairCreateResponse', input: { sid: ID, code: '7k3m9qzt', pollToken: KEY_2, exp: T1 }, issues: ['invalid_format@code'] },
  { name: 'pair.created-code-short', schema: 'pairCreateResponse', input: { sid: ID, code: '7K3M9QZ', pollToken: KEY_2, exp: T1 }, issues: ['invalid_format@code'] },
  { name: 'pair.tv-key', schema: 'pairTvKeyResponse', input: { tvPk: KEY, exp: T1, purpose: 'add' }, issues: [] },
  { name: 'pair.tv-key-check', schema: 'pairTvKeyResponse', input: { tvPk: KEY, exp: T1, purpose: 'check' }, issues: [] },
  { name: 'pair.tv-key-no-exp', schema: 'pairTvKeyResponse', input: { tvPk: KEY, purpose: 'add' }, issues: ['invalid_type@exp'] },
  { name: 'pair.tv-key-no-purpose', schema: 'pairTvKeyResponse', input: { tvPk: KEY, exp: T1 }, issues: ['invalid_value@purpose'] },
  { name: 'pair.sealed', schema: 'sealedPayload', input: sealed, issues: [] },
  { name: 'pair.sealed-ct-16', schema: 'sealedPayload', input: { ...sealed, ct: CT_16 }, issues: [] },
  { name: 'pair.sealed-ct-17', schema: 'sealedPayload', input: { ...sealed, ct: CT_17 }, issues: [] },
  { name: 'pair.sealed-ct-15', schema: 'sealedPayload', input: { ...sealed, ct: 'c'.repeat(20) }, issues: ['too_small@ct'] },
  { name: 'pair.sealed-ct-4k-plus-1', schema: 'sealedPayload', input: { ...sealed, ct: 'c'.repeat(25) }, issues: ['invalid_format@ct'] },
  { name: 'pair.sealed-ct-unused-bits', schema: 'sealedPayload', input: { ...sealed, ct: `${'c'.repeat(22)}d` }, issues: ['invalid_format@ct'] },
  { name: 'pair.sealed-ct-longest', schema: 'sealedPayload', input: { ...sealed, ct: 'c'.repeat(PAIR_CT_MAX_CHARS - (PAIR_CT_MAX_CHARS % 4)) }, issues: [] },
  { name: 'pair.sealed-ct-too-long', schema: 'sealedPayload', input: { ...sealed, ct: 'c'.repeat(PAIR_CT_MAX_CHARS + 4 - (PAIR_CT_MAX_CHARS % 4)) }, issues: ['too_big@ct'] },
  { name: 'pair.sealed-nonce-short', schema: 'sealedPayload', input: { ...sealed, nonce: 'n'.repeat(31) }, issues: ['invalid_format@nonce'] },
  { name: 'pair.upload', schema: 'pairUploadRequest', input: { size: 41943040 }, issues: [] },
  { name: 'pair.upload-too-big', schema: 'pairUploadRequest', input: { size: 41943041 }, issues: ['too_big@size'] },
  { name: 'pair.upload-too-small', schema: 'pairUploadRequest', input: { size: 15 }, issues: ['too_small@size'] },
  { name: 'pair.upload-fraction', schema: 'pairUploadRequest', input: { size: 100.5 }, issues: ['invalid_type@size'] },
  { name: 'pair.upload-url', schema: 'pairUploadResponse', input: { url: 'https://r2.example/b/k?X-Amz-Signature=ab', key: ID, exp: T1 }, issues: [] },
  { name: 'pair.upload-url-http', schema: 'pairUploadResponse', input: { url: 'http://r2.example/b/k', key: ID, exp: T1 }, issues: ['invalid_format@url'] },
  { name: 'pair.upload-url-dev-path', schema: 'pairUploadResponse', input: { url: `/dev/blob/pair/${ID}/${ID}?m=PUT&n=48&e=1767225600000&s=a_b-C`, key: ID, exp: T1 }, issues: [] },
  { name: 'pair.upload-url-other-path', schema: 'pairUploadResponse', input: { url: `/v1/blob/pair/${ID}?m=PUT`, key: ID, exp: T1 }, issues: ['invalid_format@url'] },
  { name: 'pair.upload-url-dev-host', schema: 'pairUploadResponse', input: { url: '/dev/blob//evilhost/k?m=PUT', key: ID, exp: T1 }, issues: ['invalid_format@url'] },
  { name: 'pair.upload-url-protocol-relative', schema: 'pairUploadResponse', input: { url: '//evil.example/dev/blob/k?m=PUT', key: ID, exp: T1 }, issues: ['invalid_format@url'] },
  { name: 'pair.upload-url-dev-dots', schema: 'pairUploadResponse', input: { url: '/dev/blob/../v1/pair?m=PUT', key: ID, exp: T1 }, issues: ['invalid_format@url'] },
  { name: 'pair.upload-url-dev-no-query', schema: 'pairUploadResponse', input: { url: '/dev/blob/pair/k', key: ID, exp: T1 }, issues: ['invalid_format@url'] },
  { name: 'pair.upload-url-dev-escaped', schema: 'pairUploadResponse', input: { url: '/dev/blob/pair/k?m=PUT&s=%2F', key: ID, exp: T1 }, issues: ['invalid_format@url'] },
  { name: 'pair.poll-waiting', schema: 'pairPollResponse', input: { state: 'waiting', exp: T1 }, issues: [] },
  { name: 'pair.poll-ready', schema: 'pairPollResponse', input: { state: 'ready', payload: sealed }, issues: [] },
  { name: 'pair.poll-ready-bad-payload', schema: 'pairPollResponse', input: { state: 'ready', payload: { ...sealed, phonePk: ID } }, issues: ['invalid_format@payload.phonePk'] },
  { name: 'pair.poll-unknown-state', schema: 'pairPollResponse', input: { state: 'gone' }, issues: ['invalid_union@state'] },
  { name: 'pair.status', schema: 'pairStatusRequest', input: { status: 'auth_failed' }, issues: [] },
  { name: 'pair.status-unknown', schema: 'pairStatusRequest', input: { status: 'failed' }, issues: ['invalid_value@status'] },
  { name: 'pair.status-declined', schema: 'pairStatusRequest', input: { status: 'declined' }, issues: [] },
  { name: 'pair.status-match', schema: 'pairStatusRequest', input: { status: 'match' }, issues: [] },
  { name: 'pair.status-no-match', schema: 'pairStatusRequest', input: { status: 'no_match' }, issues: [] },
  { name: 'pair.status-tizen', schema: 'pairStatusRequest', input: { status: 'ok', platform: 'tizen' }, issues: [] },
  { name: 'pair.status-webos', schema: 'pairStatusRequest', input: { status: 'joined', platform: 'webos' }, issues: [] },
  { name: 'pair.status-browser', schema: 'pairStatusRequest', input: { status: 'ok', platform: 'browser' }, issues: ['invalid_value@platform'] },
  { name: 'pair.status-platform-null', schema: 'pairStatusRequest', input: { status: 'ok', platform: null }, issues: ['invalid_value@platform'] },
  { name: 'pair.progress-open', schema: 'pairProgressResponse', input: { state: 'open', exp: T1 }, issues: [] },
  { name: 'pair.progress-open-no-exp', schema: 'pairProgressResponse', input: { state: 'open' }, issues: ['invalid_type@exp'] },
  { name: 'pair.progress-sent', schema: 'pairProgressResponse', input: { state: 'sent' }, issues: [] },
  { name: 'pair.progress-received', schema: 'pairProgressResponse', input: { state: 'received', exp: T1 }, issues: [], output: { state: 'received' } },
  { name: 'pair.progress-done', schema: 'pairProgressResponse', input: { state: 'done', status: 'blocked' }, issues: [] },
  { name: 'pair.progress-done-no-match', schema: 'pairProgressResponse', input: { state: 'done', status: 'no_match' }, issues: [] },
  { name: 'pair.progress-done-webos', schema: 'pairProgressResponse', input: { state: 'done', status: 'ok', platform: 'webos' }, issues: [] },
  { name: 'pair.progress-done-bad-platform', schema: 'pairProgressResponse', input: { state: 'done', status: 'ok', platform: 'Tizen' }, issues: ['invalid_value@platform'] },
  { name: 'pair.progress-done-no-status', schema: 'pairProgressResponse', input: { state: 'done' }, issues: ['invalid_value@status'] },
  { name: 'pair.progress-done-unknown-status', schema: 'pairProgressResponse', input: { state: 'done', status: 'failed' }, issues: ['invalid_value@status'] },
  { name: 'pair.progress-unknown-state', schema: 'pairProgressResponse', input: { state: 'ready' }, issues: ['invalid_union@state'] },
  { name: 'pair.file-url', schema: 'pairFileUrlResponse', input: { url: 'https://r2.example/b/k?X-Amz-Signature=cd', key: ID, exp: T1 }, issues: [] },
  { name: 'pair.file-url-http', schema: 'pairFileUrlResponse', input: { url: 'http://r2.example/b/k', key: ID, exp: T1 }, issues: ['invalid_format@url'] },
  { name: 'pair.file-url-dev-path', schema: 'pairFileUrlResponse', input: { url: `/dev/blob/pair/${ID}/${ID}?m=GET&n=&e=1767225600000&s=x`, key: ID, exp: T1 }, issues: [] },
  { name: 'pair.file-url-no-key', schema: 'pairFileUrlResponse', input: { url: 'https://r2.example/b/k', exp: T1 }, issues: ['invalid_type@key'] },
  {
    name: 'pair.payload-xtream',
    schema: 'pairPayload',
    input: { v: 1, source: { type: 'xtream', server: 'http://panel.example:8080', username: 'user1', password: 'p@ss word' }, name: 'Home', epg: ['https://epg.example/guide.xml.gz'] },
    issues: [],
  },
  { name: 'pair.payload-m3u', schema: 'pairPayload', input: { v: 1, source: { type: 'm3u', url: 'HTTPS://list.example/get.php?a=1&b=2' } }, issues: [] },
  { name: 'pair.payload-file', schema: 'pairPayload', input: { v: 1, source: { type: 'm3u-file', file } }, issues: [] },
  {
    name: 'pair.payload-unknown-fields-dropped',
    schema: 'pairPayload',
    input: { v: 1, source: { type: 'm3u', url: 'http://a.example/l.m3u', later: 1 }, later: true },
    issues: [],
    output: { v: 1, source: { type: 'm3u', url: 'http://a.example/l.m3u' } },
  },
  { name: 'pair.payload-version-2', schema: 'pairPayload', input: { v: 2, source: { type: 'm3u', url: 'http://a.example/l.m3u' } }, issues: ['invalid_value@v'] },
  { name: 'pair.payload-type-unknown', schema: 'pairPayload', input: { v: 1, source: { type: 'stalker', url: 'http://a.example/' } }, issues: ['invalid_union@source.type'] },
  { name: 'pair.payload-password-blank', schema: 'pairPayload', input: { v: 1, source: { type: 'xtream', server: 'http://p.example', username: 'u', password: '  ' } }, issues: ['invalid_format@source.password'] },
  { name: 'pair.payload-ftp', schema: 'pairPayload', input: { v: 1, source: { type: 'm3u', url: 'ftp://a.example/l.m3u' } }, issues: ['invalid_format@source.url'] },
  { name: 'pair.payload-link-space', schema: 'pairPayload', input: { v: 1, source: { type: 'm3u', url: 'http://a.example/my list.m3u' } }, issues: ['invalid_format@source.url'] },
  {
    name: 'pair.payload-five-epg',
    schema: 'pairPayload',
    input: { v: 1, source: { type: 'm3u', url: 'http://a.example/l.m3u' }, epg: ['http://e/1', 'http://e/2', 'http://e/3', 'http://e/4', 'http://e/5'] },
    issues: ['too_big@epg'],
  },
  { name: 'pair.payload-file-empty', schema: 'pairPayload', input: { v: 1, source: { type: 'm3u-file', file: { ...file, size: 0 } } }, issues: ['too_small@source.file.size'] },
  { name: 'pair.payload-file-key-short', schema: 'pairPayload', input: { v: 1, source: { type: 'm3u-file', file: { ...file, fileKey: ID } } }, issues: ['invalid_format@source.file.fileKey'] },

  // The backup (architecture.md §3.2, §3.3 B).
  { name: 'backup.envelope', schema: 'backupEnvelope', input: { v: 1, kdf: 'scrypt-15-8-1', nonce: NONCE, ct: CT_17 }, issues: [] },
  { name: 'backup.envelope-longest', schema: 'backupEnvelope', input: { v: 1, kdf: 'scrypt-15-8-1', nonce: NONCE, ct: 'c'.repeat(BACKUP_CT_MAX_CHARS - (BACKUP_CT_MAX_CHARS % 4)) }, issues: [] },
  {
    name: 'backup.envelope-too-long',
    schema: 'backupEnvelope',
    input: { v: 1, kdf: 'scrypt-15-8-1', nonce: NONCE, ct: 'c'.repeat(BACKUP_CT_MAX_CHARS + 4 - (BACKUP_CT_MAX_CHARS % 4)) },
    issues: ['too_big@ct'],
  },
  { name: 'backup.envelope-kdf', schema: 'backupEnvelope', input: { v: 1, kdf: 'scrypt-14-8-1', nonce: NONCE, ct: CT_17 }, issues: ['invalid_value@kdf'] },
  { name: 'backup.envelope-version', schema: 'backupEnvelope', input: { v: '1', kdf: 'scrypt-15-8-1', nonce: NONCE, ct: CT_17 }, issues: ['invalid_value@v'] },
  { name: 'backup.envelope-nonce-short', schema: 'backupEnvelope', input: { v: 1, kdf: 'scrypt-15-8-1', nonce: 'n'.repeat(31), ct: CT_17 }, issues: ['invalid_format@nonce'] },
  { name: 'backup.envelope-no-ct', schema: 'backupEnvelope', input: { v: 1, kdf: 'scrypt-15-8-1', nonce: NONCE }, issues: ['invalid_type@ct'] },
  { name: 'backup.lookup-id', schema: 'lookupId', input: KEY_2, issues: [] },
  { name: 'backup.lookup-id-31', schema: 'lookupId', input: `${'x'.repeat(41)}A`, issues: ['invalid_format@'] },

  // The licence (RELAY step 70a, ADR-016): the TV's requests, the household's, the store's, the signed token.
  { name: 'licence.check', schema: 'licenceCheckRequest', input: { ...tv, platform: 'webos', appVersion: '1.1.0' }, issues: [] },
  {
    name: 'licence.check-fields-dropped',
    schema: 'licenceCheckRequest',
    input: { ...tv, platform: 'tizen', appVersion: '1.1.0', country: 'AE', deviceId: 'DUID-123', lookupId: KEY },
    issues: [],
    output: { ...tv, platform: 'tizen', appVersion: '1.1.0' },
  },
  { name: 'licence.check-no-trial', schema: 'licenceCheckRequest', input: { ...tv, platform: 'webos', appVersion: '1.1.0', trial: false }, issues: [] },
  { name: 'licence.check-store-country', schema: 'licenceCheckRequest', input: { ...tv, platform: 'tizen', appVersion: '1.1.0', storeCountry: 'SA' }, issues: [] },
  { name: 'licence.check-store-country-lower', schema: 'licenceCheckRequest', input: { ...tv, platform: 'tizen', appVersion: '1.1.0', storeCountry: 'sa' }, issues: ['invalid_format@storeCountry'] },
  { name: 'licence.check-store-country-long', schema: 'licenceCheckRequest', input: { ...tv, platform: 'tizen', appVersion: '1.1.0', storeCountry: 'SAU' }, issues: ['invalid_format@storeCountry'] },
  { name: 'licence.check-agreed', schema: 'licenceCheckRequest', input: { ...tv, platform: 'webos', appVersion: '1.1.0', agreed: { version: '2026-12-16', lang: 'ar', at: 1_797_000_000_000 }, abroad: { version: '2026-12-16', lang: 'en', at: 0 } }, issues: [] },
  { name: 'licence.check-agreed-version', schema: 'licenceCheckRequest', input: { ...tv, platform: 'webos', appVersion: '1.1.0', agreed: { version: '2026-12', lang: 'ar', at: 5 } }, issues: ['invalid_format@agreed.version'] },
  { name: 'licence.check-agreed-lang', schema: 'licenceCheckRequest', input: { ...tv, platform: 'webos', appVersion: '1.1.0', agreed: { version: '2026-12-16', lang: 'de', at: 5 } }, issues: ['invalid_value@agreed.lang'] },
  { name: 'licence.check-abroad-time', schema: 'licenceCheckRequest', input: { ...tv, platform: 'webos', appVersion: '1.1.0', abroad: { version: '2026-12-16', lang: 'en', at: -1 } }, issues: ['too_small@abroad.at'] },
  { name: 'licence.check-trial-text', schema: 'licenceCheckRequest', input: { ...tv, platform: 'webos', appVersion: '1.1.0', trial: 'no' }, issues: ['invalid_type@trial'] },
  { name: 'licence.check-secret-short', schema: 'licenceCheckRequest', input: { ...tv, secret: ID, platform: 'webos', appVersion: '1.1.0' }, issues: ['invalid_format@secret'] },
  { name: 'licence.check-tv-id-panel', schema: 'licenceCheckRequest', input: { ...tv, tvId: PANEL, platform: 'webos', appVersion: '1.1.0' }, issues: ['invalid_format@tvId'] },
  { name: 'licence.check-no-version', schema: 'licenceCheckRequest', input: { ...tv, platform: 'webos' }, issues: ['invalid_type@appVersion'] },
  { name: 'licence.check-browser', schema: 'licenceCheckRequest', input: { ...tv, platform: 'browser', appVersion: '1.1.0' }, issues: [] },
  { name: 'licence.check-platform-unknown', schema: 'licenceCheckRequest', input: { ...tv, platform: 'zetaos', appVersion: '1.1.0' }, issues: ['invalid_value@platform'] },
  { name: 'licence.check-platform-android', schema: 'licenceCheckRequest', input: { ...tv, platform: 'android', appVersion: '1.1.0' }, issues: [] },
  { name: 'licence.redeem', schema: 'licenceRedeemRequest', input: { ...tv, ...client, code: '7K3M9QZT2W4X' }, issues: [] },
  { name: 'licence.redeem-code-short', schema: 'licenceRedeemRequest', input: { ...tv, ...client, code: '7K3M9QZT2W4' }, issues: ['invalid_format@code'] },
  { name: 'licence.redeem-code-with-u', schema: 'licenceRedeemRequest', input: { ...tv, ...client, code: '7K3M9QZT2W4U' }, issues: ['invalid_format@code'] },
  { name: 'licence.redeem-code-lower', schema: 'licenceRedeemRequest', input: { ...tv, ...client, code: '7k3m9qzt2w4x' }, issues: ['invalid_format@code'] },
  { name: 'licence.redeem-no-platform', schema: 'licenceRedeemRequest', input: { ...tv, appVersion: '1.1.0', code: '7K3M9QZT2W4X' }, issues: ['invalid_value@platform'] },
  { name: 'licence.redeem-browser', schema: 'licenceRedeemRequest', input: { ...tv, platform: 'browser', appVersion: '1.1.0', code: '7K3M9QZT2W4X' }, issues: [] },
  { name: 'licence.redeem-code-dashed', schema: 'licenceRedeemRequest', input: { ...tv, ...client, code: '7K3M-9QZT-2W4X' }, issues: ['invalid_format@code'] },
  { name: 'licence.household', schema: 'householdSeatRequest', input: { ...tv, ...client, ...household, label }, issues: [] },
  { name: 'licence.household-no-version', schema: 'householdSeatRequest', input: { ...tv, platform: 'tizen', ...household, label }, issues: ['invalid_type@appVersion'] },
  { name: 'licence.household-platform-unknown', schema: 'householdSeatRequest', input: { ...tv, ...client, platform: 'zetaos', ...household, label }, issues: ['invalid_value@platform'] },
  { name: 'licence.household-no-label', schema: 'householdSeatRequest', input: { ...tv, ...client, ...household }, issues: ['invalid_type@label'] },
  { name: 'licence.household-label-plain', schema: 'householdSeatRequest', input: { ...tv, ...client, ...household, label: 'Living room' }, issues: ['invalid_type@label'] },
  { name: 'licence.household-label-ct-15', schema: 'householdSeatRequest', input: { ...tv, ...client, ...household, label: { nonce: NONCE, ct: 'c'.repeat(20) } }, issues: ['too_small@label.ct'] },
  {
    name: 'licence.household-label-longest',
    schema: 'householdSeatRequest',
    input: { ...tv, ...client, ...household, label: { nonce: NONCE, ct: 'c'.repeat(SEAT_LABEL_CT_MAX_CHARS - (SEAT_LABEL_CT_MAX_CHARS % 4)) } },
    issues: [],
  },
  {
    name: 'licence.household-label-too-long',
    schema: 'householdSeatRequest',
    input: { ...tv, ...client, ...household, label: { nonce: NONCE, ct: 'c'.repeat(SEAT_LABEL_CT_MAX_CHARS + 4 - (SEAT_LABEL_CT_MAX_CHARS % 4)) } },
    issues: ['too_big@label.ct'],
  },
  { name: 'licence.household-auth-short', schema: 'householdSeatRequest', input: { ...tv, ...client, ...household, auth: ID, label }, issues: ['invalid_format@auth'] },
  { name: 'licence.seats', schema: 'seatListRequest', input: { ...tv, ...household }, issues: [] },
  { name: 'licence.seats-no-auth', schema: 'seatListRequest', input: { ...tv, householdId: KEY_2 }, issues: ['invalid_type@auth'] },
  { name: 'licence.seat-remove', schema: 'seatRemoveRequest', input: { ...tv, ...household, seat: ID }, issues: [] },
  { name: 'licence.seat-remove-32', schema: 'seatRemoveRequest', input: { ...tv, ...household, seat: KEY }, issues: ['invalid_format@seat'] },
  { name: 'licence.seat-list', schema: 'seatListResponse', input: { seats: [seat, { ...seat, self: false }] }, issues: [] },
  { name: 'licence.seat-list-empty', schema: 'seatListResponse', input: { seats: [] }, issues: [] },
  { name: 'licence.seat-list-five', schema: 'seatListResponse', input: { seats: [seat, seat, seat, seat, seat] }, issues: [] },
  { name: 'licence.seat-list-six', schema: 'seatListResponse', input: { seats: [seat, seat, seat, seat, seat, seat] }, issues: ['too_big@seats'] },
  { name: 'licence.seat-list-no-self', schema: 'seatListResponse', input: { seats: [{ seat: ID, label, addedAt: T0, seenAt: T1 }] }, issues: ['invalid_type@seats.0.self'] },
  { name: 'licence.seat-list-covered', schema: 'seatListResponse', input: { seats: [{ ...seat, covered: true }, { ...seat, self: false, covered: false }] }, issues: [] },
  { name: 'licence.seat-list-covered-text', schema: 'seatListResponse', input: { seats: [{ ...seat, covered: 'yes' }] }, issues: ['invalid_type@seats.0.covered'] },
  { name: 'licence.seat-remove-capped', schema: 'seatRemoveRefusal', input: { error: 'conflict', until: T1 }, issues: [] },
  { name: 'licence.seat-remove-capped-no-until', schema: 'seatRemoveRefusal', input: { error: 'conflict' }, issues: ['invalid_type@until'] },
  { name: 'licence.seat-remove-capped-other', schema: 'seatRemoveRefusal', input: { error: 'not_found', until: T1 }, issues: ['invalid_value@error'] },
  { name: 'licence.seat-remove-capped-fraction', schema: 'seatRemoveRefusal', input: { error: 'conflict', until: T1 + 0.5 }, issues: ['invalid_type@until'] },
  { name: 'licence.purchase-samsung', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'AE', store: 'samsung', product: 'one', receipt: 'DPI2027011012345' }, issues: [] },
  { name: 'licence.purchase-fake', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'AE', store: 'fake', product: 'home', receipt: 'fake-1_A' }, issues: [] },
  { name: 'licence.purchase-upgrade', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'AE', store: 'samsung', product: 'upgrade', receipt: 'DPI2027011012346' }, issues: [] },
  // Step 90b1: the pass is a voucher kind only, and `lifetime` is Home's old name: neither is sold.
  { name: 'licence.purchase-pass', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'AE', store: 'samsung', product: 'pass', receipt: 'r1' }, issues: ['invalid_value@product'] },
  { name: 'licence.purchase-lifetime', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'AE', store: 'fake', product: 'lifetime', receipt: 'r1' }, issues: ['invalid_value@product'] },
  { name: 'licence.purchase-paymentwall', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'AE', store: 'paymentwall', product: 'one', receipt: 'b1493096790' }, issues: ['invalid_value@store'] },
  { name: 'licence.purchase-no-platform', schema: 'purchaseRequest', input: { ...tv, appVersion: '1.1.0', ...household, country: 'AE', store: 'fake', product: 'one', receipt: 'fake-1_A' }, issues: ['invalid_value@platform'] },
  { name: 'licence.purchase-product-unknown', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'AE', store: 'samsung', product: 'monthly', receipt: 'r1' }, issues: ['invalid_value@product'] },
  { name: 'licence.purchase-receipt-slash', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'AE', store: 'samsung', product: 'one', receipt: 'a/b' }, issues: ['invalid_format@receipt'] },
  { name: 'licence.purchase-receipt-host', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'AE', store: 'samsung', product: 'one', receipt: 'panel-1.example' }, issues: ['invalid_format@receipt'] },
  { name: 'licence.purchase-receipt-longest', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'AE', store: 'samsung', product: 'one', receipt: 'r'.repeat(128) }, issues: [] },
  { name: 'licence.purchase-receipt-too-long', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'AE', store: 'samsung', product: 'one', receipt: 'r'.repeat(129) }, issues: ['invalid_format@receipt'] },
  { name: 'licence.purchase-receipt-empty', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'AE', store: 'samsung', product: 'one', receipt: '' }, issues: ['invalid_format@receipt'] },
  // The TV's own country (step 71c1: Samsung's calls need it, "retrieved from the TV").
  { name: 'licence.purchase-no-country', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, store: 'samsung', product: 'one', receipt: 'r1' }, issues: ['invalid_type@country'] },
  { name: 'licence.purchase-country-lower', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'ae', store: 'samsung', product: 'one', receipt: 'r1' }, issues: ['invalid_format@country'] },
  { name: 'licence.purchase-country-name', schema: 'purchaseRequest', input: { ...tv, ...client, ...household, country: 'UAE', store: 'fake', product: 'one', receipt: 'r1' }, issues: ['invalid_format@country'] },
  // Samsung's lists' CheckValues (step 76a1): the product list for the TV's country, the household's purchase list by page.
  { name: 'licence.samsung-products', schema: 'samsungListRequest', input: { ...tv, country: 'AE', list: 'products' }, issues: [] },
  { name: 'licence.samsung-purchases', schema: 'samsungListRequest', input: { ...tv, ...household, country: 'US', list: 'purchases', page: 1 }, issues: [] },
  { name: 'licence.samsung-purchases-last-page', schema: 'samsungListRequest', input: { ...tv, ...household, country: 'US', list: 'purchases', page: 20 }, issues: [] },
  {
    name: 'licence.samsung-products-fields-dropped',
    schema: 'samsungListRequest',
    input: { ...tv, ...household, ...client, country: 'AE', list: 'products', page: 2 },
    issues: [],
    output: { ...tv, country: 'AE', list: 'products' },
  },
  { name: 'licence.samsung-purchases-page-0', schema: 'samsungListRequest', input: { ...tv, ...household, country: 'US', list: 'purchases', page: 0 }, issues: ['too_small@page'] },
  { name: 'licence.samsung-purchases-page-21', schema: 'samsungListRequest', input: { ...tv, ...household, country: 'US', list: 'purchases', page: 21 }, issues: ['too_big@page'] },
  { name: 'licence.samsung-purchases-page-half', schema: 'samsungListRequest', input: { ...tv, ...household, country: 'US', list: 'purchases', page: 1.5 }, issues: ['invalid_type@page'] },
  { name: 'licence.samsung-purchases-page-text', schema: 'samsungListRequest', input: { ...tv, ...household, country: 'US', list: 'purchases', page: '1' }, issues: ['invalid_type@page'] },
  { name: 'licence.samsung-purchases-no-page', schema: 'samsungListRequest', input: { ...tv, ...household, country: 'US', list: 'purchases' }, issues: ['invalid_type@page'] },
  { name: 'licence.samsung-purchases-no-auth', schema: 'samsungListRequest', input: { ...tv, householdId: KEY_2, country: 'US', list: 'purchases', page: 1 }, issues: ['invalid_type@auth'] },
  { name: 'licence.samsung-products-country-lower', schema: 'samsungListRequest', input: { ...tv, country: 'ae', list: 'products' }, issues: ['invalid_format@country'] },
  { name: 'licence.samsung-products-no-country', schema: 'samsungListRequest', input: { ...tv, list: 'products' }, issues: ['invalid_type@country'] },
  { name: 'licence.samsung-products-secret-short', schema: 'samsungListRequest', input: { ...tv, secret: ID, country: 'AE', list: 'products' }, issues: ['invalid_format@secret'] },
  { name: 'licence.samsung-list-unknown', schema: 'samsungListRequest', input: { ...tv, country: 'AE', list: 'availability' }, issues: ['invalid_union@list'] },
  { name: 'licence.samsung-list-none', schema: 'samsungListRequest', input: { ...tv, country: 'AE' }, issues: ['invalid_union@list'] },
  { name: 'licence.samsung-key', schema: 'samsungListResponse', input: { appId: '3201911019876', zone: 'PRD', checkValue: 'R4dBBjAxbWOuFba0Yya4dSg1VBCby9XHeoff8NtaEuA=' }, issues: [] },
  { name: 'licence.samsung-key-dev', schema: 'samsungListResponse', input: { appId: 'Lablo_App-1.0', zone: 'DEV', checkValue: `${'+/'.repeat(21)}A=` }, issues: [] },
  { name: 'licence.samsung-key-zone-dummy', schema: 'samsungListResponse', input: { appId: '3201911019876', zone: 'DUMMY', checkValue: 'R4dBBjAxbWOuFba0Yya4dSg1VBCby9XHeoff8NtaEuA=' }, issues: ['invalid_value@zone'] },
  { name: 'licence.samsung-key-app-id-host', schema: 'samsungListResponse', input: { appId: 'panel.example/app', zone: 'PRD', checkValue: 'R4dBBjAxbWOuFba0Yya4dSg1VBCby9XHeoff8NtaEuA=' }, issues: ['invalid_format@appId'] },
  { name: 'licence.samsung-key-base64url', schema: 'samsungListResponse', input: { appId: '3201911019876', zone: 'PRD', checkValue: 'R4dBBjAxbWOuFba0Yya4dSg1VBCby9XHeoff8NtaEuA' }, issues: ['invalid_format@checkValue'] },
  { name: 'licence.samsung-key-64-bytes', schema: 'samsungListResponse', input: { appId: '3201911019876', zone: 'PRD', checkValue: `${'A'.repeat(86)}==` }, issues: ['invalid_format@checkValue'] },
  // Step 90b1: the TV that is about to pay at Paymentwall, for its household (no store: the pingback names it).
  { name: 'licence.payment-start', schema: 'paymentStartRequest', input: { ...tv, ...household }, issues: [] },
  {
    name: 'licence.payment-start-fields-dropped',
    schema: 'paymentStartRequest',
    input: { ...tv, ...household, ...client, store: 'paymentwall', product: 'home' },
    issues: [],
    output: { ...tv, ...household, product: 'home' },
  },
  // Step 90c1: the product, when the TV knows it (the server checks an upgrade's One); a product no store sells is refused.
  { name: 'licence.payment-start-upgrade', schema: 'paymentStartRequest', input: { ...tv, ...household, product: 'upgrade' }, issues: [] },
  { name: 'licence.payment-start-pass', schema: 'paymentStartRequest', input: { ...tv, ...household, product: 'pass' }, issues: ['invalid_value@product'] },
  { name: 'licence.payment-start-no-auth', schema: 'paymentStartRequest', input: { ...tv, householdId: KEY_2 }, issues: ['invalid_type@auth'] },
  { name: 'licence.payment-start-no-tv', schema: 'paymentStartRequest', input: { ...household, tvId: KEY }, issues: ['invalid_type@secret'] },
  { name: 'licence.payment-start-short-id', schema: 'paymentStartRequest', input: { ...tv, ...household, householdId: ID }, issues: ['invalid_format@householdId'] },
  // Step 87f1: a household's mail link.
  { name: 'licence.token-response', schema: 'licenceTokenResponse', input: { doc: '{"v":1}', sig: SIG }, issues: [] },
  { name: 'licence.token-response-sig-short', schema: 'licenceTokenResponse', input: { doc: '{"v":1}', sig: KEY }, issues: ['invalid_format@sig'] },
  { name: 'licence.token-response-doc-too-long', schema: 'licenceTokenResponse', input: { doc: 'x'.repeat(2049), sig: SIG }, issues: ['too_big@doc'] },
  { name: 'licence.token-trial', schema: 'licenceTokenDoc', input: trialToken, issues: [] },
  { name: 'licence.token-pass', schema: 'licenceTokenDoc', input: { ...token, state: 'licensed', licence: { kind: 'pass', until: T0 + 365 * DAY }, seats: 2 }, issues: [] },
  { name: 'licence.token-home', schema: 'licenceTokenDoc', input: { ...token, state: 'licensed', licence: { kind: 'home' }, seats: 5 }, issues: [] },
  { name: 'licence.token-one', schema: 'licenceTokenDoc', input: { ...token, state: 'licensed', licence: { kind: 'one' }, seats: 3 }, issues: [] },
  // Step 90b1: `lifetime`, Home's old name, is gone from the token.
  { name: 'licence.token-lifetime', schema: 'licenceTokenDoc', input: { ...token, state: 'licensed', licence: { kind: 'lifetime' }, seats: 5 }, issues: ['invalid_union@licence.kind'] },
  { name: 'licence.token-locked', schema: 'licenceTokenDoc', input: { ...token, state: 'locked' }, issues: [] },
  { name: 'licence.token-exempt', schema: 'licenceTokenDoc', input: { ...token, state: 'exempt' }, issues: [] },
  {
    name: 'licence.token-fields-dropped',
    schema: 'licenceTokenDoc',
    input: { ...token, state: 'exempt', trialEnds: T1, licence: { kind: 'home' }, deviceId: 'DUID-123' },
    issues: [],
    output: { ...token, state: 'exempt' },
  },
  {
    name: 'licence.token-home-until-dropped',
    schema: 'licenceTokenDoc',
    input: { ...token, state: 'licensed', licence: { kind: 'home', until: T1 } },
    issues: [],
    output: { ...token, state: 'licensed', licence: { kind: 'home' } },
  },
  { name: 'licence.token-trial-no-end', schema: 'licenceTokenDoc', input: { ...token, state: 'trial' }, issues: ['invalid_type@trialEnds'] },
  { name: 'licence.token-licensed-no-licence', schema: 'licenceTokenDoc', input: { ...token, state: 'licensed' }, issues: ['invalid_type@licence'] },
  { name: 'licence.token-pass-no-until', schema: 'licenceTokenDoc', input: { ...token, state: 'licensed', licence: { kind: 'pass' } }, issues: ['invalid_type@licence.until'] },
  { name: 'licence.token-licence-kind-unknown', schema: 'licenceTokenDoc', input: { ...token, state: 'licensed', licence: { kind: 'monthly' } }, issues: ['invalid_union@licence.kind'] },
  { name: 'licence.token-state-unknown', schema: 'licenceTokenDoc', input: { ...token, state: 'grace' }, issues: ['invalid_union@state'] },
  { name: 'licence.token-version-2', schema: 'licenceTokenDoc', input: { ...trialToken, v: 2 }, issues: ['invalid_value@v'] },
  { name: 'licence.token-seats-six', schema: 'licenceTokenDoc', input: { ...trialToken, seats: 6 }, issues: ['too_big@seats'] },
  { name: 'licence.token-seats-negative', schema: 'licenceTokenDoc', input: { ...trialToken, seats: -1 }, issues: ['too_small@seats'] },
  { name: 'licence.token-tv-hash-short', schema: 'licenceTokenDoc', input: { ...trialToken, tvIdHash: ID }, issues: ['invalid_format@tvIdHash'] },
  { name: 'licence.token-expires-at-now', schema: 'licenceTokenDoc', input: { ...trialToken, expiresAt: T0 }, issues: ['custom@expiresAt'] },
  { name: 'licence.token-expires-in-31-days', schema: 'licenceTokenDoc', input: { ...trialToken, expiresAt: T0 + 31 * DAY }, issues: [] },
  { name: 'licence.token-expires-too-late', schema: 'licenceTokenDoc', input: { ...trialToken, expiresAt: T0 + 31 * DAY + 1 }, issues: ['custom@expiresAt'] },

  // Telemetry (architecture.md §3.4).
  { name: 'telemetry.batch', schema: 'telemetryBatch', input: { installId: ID, platform: 'tizen', appVersion: '1.0.12', events: [event, { kind: 'later' }] }, issues: [] },
  { name: 'telemetry.batch-empty', schema: 'telemetryBatch', input: { installId: ID, platform: 'tizen', appVersion: '1.0.12', events: [] }, issues: ['too_small@events'] },
  { name: 'telemetry.batch-platform', schema: 'telemetryBatch', input: { installId: ID, platform: 'zetaos', appVersion: '1.0.12', events: [event] }, issues: ['invalid_value@platform'] },
  { name: 'telemetry.batch-android', schema: 'telemetryBatch', input: { installId: ID, platform: 'android', appVersion: '1.1.0', events: [event] }, issues: [] },
  { name: 'telemetry.batch-version', schema: 'telemetryBatch', input: { installId: ID, platform: 'webos', appVersion: '1.0', events: [event] }, issues: ['invalid_format@appVersion'] },
  { name: 'telemetry.batch-version-long', schema: 'telemetryBatch', input: { installId: ID, platform: 'webos', appVersion: '1234.0.0', events: [event] }, issues: ['invalid_format@appVersion'] },
  { name: 'telemetry.batch-install-id', schema: 'telemetryBatch', input: { installId: KEY, platform: 'webos', appVersion: '1.0.0', events: [event] }, issues: ['invalid_format@installId'] },
  { name: 'telemetry.app-start', schema: 'telemetryEvent', input: { kind: 'app_start', at: T0, tier: 'low', coldStartMs: 4200, catalog: '10k+' }, issues: [] },
  { name: 'telemetry.ingest', schema: 'telemetryEvent', input: { kind: 'ingest_done', at: T0, source: 'epg', ms: 61000, bytes: '1M+', items: '100k+' }, issues: [] },
  {
    name: 'telemetry.play-ok',
    schema: 'telemetryEvent',
    input: { kind: 'play_result', at: T0, engine: 'avplay', container: 'ts', mode: 'live', ttffMs: 1800, error: null },
    issues: [],
  },
  // Step 100a: Android's native player.
  { name: 'telemetry.play-exo', schema: 'telemetryEvent', input: { kind: 'play_result', at: T0, engine: 'exo', container: 'ts', mode: 'live', ttffMs: 1200, error: null }, issues: [] },
  { name: 'telemetry.play-engine-unknown', schema: 'telemetryEvent', input: { kind: 'play_result', at: T0, engine: 'zetaplay', container: 'ts', mode: 'live', ttffMs: 1200, error: null }, issues: ['invalid_value@engine'] },
  {
    name: 'telemetry.play-error',
    schema: 'telemetryEvent',
    input: { kind: 'play_result', at: T0, engine: 'html5', container: 'hls', mode: 'catchup', ttffMs: null, error: { kind: 'http', code: 'MEDIA_ERR_NETWORK', status: 403 } },
    issues: [],
  },
  { name: 'telemetry.stall', schema: 'telemetryEvent', input: event, issues: [] },
  { name: 'telemetry.epg-match', schema: 'telemetryEvent', input: { kind: 'epg_match', at: T0, rate: '75-99' }, issues: [] },
  {
    name: 'telemetry.capability',
    schema: 'telemetryEvent',
    input: { kind: 'capability', at: T0, model: 'UE43NU7400', firmware: 'T-KTM2AKUC-1490.4', chromium: 56, probes: { mse: true, 'hevc.main10': false, maxTextureSize: 4096 } },
    issues: [],
  },
  { name: 'telemetry.crash', schema: 'telemetryEvent', input: { kind: 'crash', at: T0, where: 'worker', stack: 'TypeError: x is undefined\n at a (main.js:1:2)' }, issues: [] },
  {
    name: 'telemetry.unknown-fields-dropped',
    schema: 'telemetryEvent',
    input: { ...event, url: 'http://secret.example/', name: 'A channel' },
    issues: [],
    output: event,
  },
  { name: 'telemetry.kind-unknown', schema: 'telemetryEvent', input: { kind: 'later', at: T0 }, issues: ['invalid_union@kind'] },
  { name: 'telemetry.rate-unknown', schema: 'telemetryEvent', input: { kind: 'epg_match', at: T0, rate: '80' }, issues: ['invalid_value@rate'] },
  { name: 'telemetry.tier-unknown', schema: 'telemetryEvent', input: { kind: 'app_start', at: T0, tier: 'mid', coldStartMs: 1, catalog: '0' }, issues: ['invalid_value@tier'] },
  {
    name: 'telemetry.container-unknown',
    schema: 'telemetryEvent',
    input: { kind: 'play_result', at: T0, engine: 'html5', container: 'dash', mode: 'vod', ttffMs: 900, error: null },
    issues: ['invalid_value@container'],
  },
  { name: 'telemetry.bucket-unknown', schema: 'telemetryEvent', input: { kind: 'ingest_done', at: T0, source: 'm3u', ms: 10, bytes: '2k', items: '0' }, issues: ['invalid_value@bytes'] },
  { name: 'telemetry.model-url', schema: 'telemetryEvent', input: { kind: 'capability', at: T0, model: 'http://x.example', firmware: '1', chromium: null, probes: {} }, issues: ['invalid_format@model'] },
  { name: 'telemetry.error-code-url', schema: 'telemetryEvent', input: { kind: 'play_result', at: T0, engine: 'mse', container: 'other', mode: 'vod', ttffMs: null, error: { kind: 'app', code: 'see http://x' } }, issues: ['invalid_format@error.code'] },
  {
    name: 'telemetry.error-code-host-port',
    schema: 'telemetryEvent',
    input: { kind: 'play_result', at: T0, engine: 'html5', container: 'ts', mode: 'live', ttffMs: null, error: { kind: 'network', code: 'cdn.example:8080' } },
    issues: ['invalid_format@error.code'],
  },
  { name: 'telemetry.stack-too-long', schema: 'telemetryEvent', input: { kind: 'crash', at: T0, where: 'main', stack: 'x'.repeat(4001) }, issues: ['too_big@stack'] },
  { name: 'telemetry.attempts-fraction', schema: 'telemetryEvent', input: { ...event, attempts: 1.5 }, issues: ['invalid_type@attempts'] },
  // The setup funnel (step 63a): a step and its time, nothing else.
  { name: 'telemetry.funnel', schema: 'telemetryEvent', input: { kind: 'funnel', at: T0, step: 'first_play' }, issues: [] },
  { name: 'telemetry.funnel-step-unknown', schema: 'telemetryEvent', input: { kind: 'funnel', at: T0, step: 'later' }, issues: ['invalid_value@step'] },
  {
    name: 'telemetry.funnel-fields-dropped',
    schema: 'telemetryEvent',
    input: { kind: 'funnel', at: T0, step: 'first_source', url: 'http://user:pass@panel.example:8080/get.php', host: 'panel.example', name: 'A channel' },
    issues: [],
    output: { kind: 'funnel', at: T0, step: 'first_source' },
  },
  // A one-time tip's answer (step 96i6): the tip's id and the answer, from fixed lists.
  { name: 'telemetry.tip', schema: 'telemetryEvent', input: { kind: 'tip', at: T0, id: 'kids-after-pin', answer: 'show' }, issues: [] },
  { name: 'telemetry.tip-id-unknown', schema: 'telemetryEvent', input: { kind: 'tip', at: T0, id: 'new-1.1.0', answer: 'ok' }, issues: ['invalid_value@id'] },
  { name: 'telemetry.tip-answer-unknown', schema: 'telemetryEvent', input: { kind: 'tip', at: T0, id: 'whats-new', answer: 'timeout' }, issues: ['invalid_value@answer'] },
  // The relay (step 77a): a room's id and end, and the relay's own notice.
  { name: 'relay.open', schema: 'relayOpenResponse', input: { room: ID, exp: T0 }, issues: [] },
  { name: 'relay.open-fields-dropped', schema: 'relayOpenResponse', input: { room: ID, exp: T0, seat: 'tv' }, issues: [], output: { room: ID, exp: T0 } },
  { name: 'relay.open-room-32-bytes', schema: 'relayOpenResponse', input: { room: KEY, exp: T0 }, issues: ['invalid_format@room'] },
  { name: 'relay.open-no-exp', schema: 'relayOpenResponse', input: { room: ID }, issues: ['invalid_type@exp'] },
  { name: 'relay.notice-peer', schema: 'relayNotice', input: { t: 'state', peer: true, exp: T1 }, issues: [] },
  { name: 'relay.notice-alone', schema: 'relayNotice', input: { t: 'state', peer: false, exp: T1 }, issues: [] },
  { name: 'relay.notice-kind-unknown', schema: 'relayNotice', input: { t: 'frame', peer: true, exp: T1 }, issues: ['invalid_value@t'] },
  { name: 'relay.notice-peer-text', schema: 'relayNotice', input: { t: 'state', peer: 'yes', exp: T1 }, issues: ['invalid_type@peer'] },
  { name: 'relay.notice-exp-fraction', schema: 'relayNotice', input: { t: 'state', peer: false, exp: T1 + 0.5 }, issues: ['invalid_type@exp'] },
  // The phone's bodies inside sealed frames (step 77b2): each kind, and a refusal per field.
  { name: 'relay.phone-hello', schema: 'relayPhoneBody', input: { k: 'hello', n: 1, v: 1, lang: 'ar', np: KEY }, issues: [] },
  { name: 'relay.phone-hello-fields-dropped', schema: 'relayPhoneBody', input: { k: 'hello', n: 1, v: 1, lang: 'en', np: KEY, name: 'My phone' }, issues: [], output: { k: 'hello', n: 1, v: 1, lang: 'en', np: KEY } },
  { name: 'relay.phone-hello-np-16-bytes', schema: 'relayPhoneBody', input: { k: 'hello', n: 1, v: 1, lang: 'ar', np: ID }, issues: ['invalid_format@np'] },
  { name: 'relay.phone-hello-lang-upper', schema: 'relayPhoneBody', input: { k: 'hello', n: 1, v: 1, lang: 'AR', np: KEY }, issues: ['invalid_format@lang'] },
  { name: 'relay.phone-hello-lang-three', schema: 'relayPhoneBody', input: { k: 'hello', n: 1, v: 1, lang: 'ara', np: KEY }, issues: ['invalid_format@lang'] },
  { name: 'relay.phone-hello-no-np', schema: 'relayPhoneBody', input: { k: 'hello', n: 1, v: 1, lang: 'ar' }, issues: ['invalid_type@np'] },
  { name: 'relay.phone-hello-v-0', schema: 'relayPhoneBody', input: { k: 'hello', n: 1, v: 0, lang: 'ar', np: KEY }, issues: ['too_small@v'] },
  { name: 'relay.phone-key', schema: 'relayPhoneBody', input: { k: 'key', n: 2, key: 'DIGIT_7' }, issues: [] },
  { name: 'relay.phone-key-unknown', schema: 'relayPhoneBody', input: { k: 'key', n: 2, key: 'POWER' }, issues: ['invalid_value@key'] },
  // The phone's sound buttons (step 96x): the TV's hello lists the ones it takes, by any short name.
  { name: 'relay.phone-sound', schema: 'relayPhoneBody', input: { k: 'sound', n: 2, op: 'mute' }, issues: [] },
  { name: 'relay.phone-sound-op-unknown', schema: 'relayPhoneBody', input: { k: 'sound', n: 2, op: 'bass' }, issues: ['invalid_value@op'] },
  { name: 'relay.phone-sound-no-op', schema: 'relayPhoneBody', input: { k: 'sound', n: 2 }, issues: ['invalid_value@op'] },
  { name: 'relay.phone-n-0', schema: 'relayPhoneBody', input: { k: 'key', n: 0, key: 'OK' }, issues: ['too_small@n'] },
  { name: 'relay.phone-n-over-32-bits', schema: 'relayPhoneBody', input: { k: 'key', n: 4294967296, key: 'OK' }, issues: ['too_big@n'] },
  { name: 'relay.phone-n-fraction', schema: 'relayPhoneBody', input: { k: 'key', n: 1.5, key: 'OK' }, issues: ['invalid_type@n'] },
  { name: 'relay.phone-n-missing', schema: 'relayPhoneBody', input: { k: 'play', key: XKEY }, issues: ['invalid_type@n'] },
  { name: 'relay.phone-text', schema: 'relayPhoneBody', input: { k: 'text', n: 3, f: 2, text: AR, done: false }, issues: [] },
  { name: 'relay.phone-text-empty', schema: 'relayPhoneBody', input: { k: 'text', n: 3, f: 2, text: '', done: true }, issues: [] },
  { name: 'relay.phone-text-kept', schema: 'relayPhoneBody', input: { k: 'text', n: 3, f: 2, text: null, done: true }, issues: [] },
  { name: 'relay.phone-text-no-f', schema: 'relayPhoneBody', input: { k: 'text', n: 3, text: 'a', done: false }, issues: ['invalid_type@f'] },
  { name: 'relay.phone-text-too-long', schema: 'relayPhoneBody', input: { k: 'text', n: 3, f: 2, text: 'u'.repeat(2049), done: false }, issues: ['too_big@text'] },
  { name: 'relay.phone-text-no-done', schema: 'relayPhoneBody', input: { k: 'text', n: 3, f: 2, text: 'a' }, issues: ['invalid_type@done'] },
  { name: 'relay.phone-search', schema: 'relayPhoneBody', input: { k: 'search', n: 4, query: 'news', kinds: ['live', 'movie'], from: 0 }, issues: [] },
  { name: 'relay.phone-search-any-kind', schema: 'relayPhoneBody', input: { k: 'search', n: 4, query: AR, from: 200 }, issues: [] },
  { name: 'relay.phone-search-blank', schema: 'relayPhoneBody', input: { k: 'search', n: 4, query: '   ', from: 0 }, issues: ['invalid_format@query'] },
  { name: 'relay.phone-search-too-long', schema: 'relayPhoneBody', input: { k: 'search', n: 4, query: 'q'.repeat(101), from: 0 }, issues: ['too_big@query'] },
  { name: 'relay.phone-search-kinds-empty', schema: 'relayPhoneBody', input: { k: 'search', n: 4, query: 'news', kinds: [], from: 0 }, issues: ['too_small@kinds'] },
  { name: 'relay.phone-search-kinds-four', schema: 'relayPhoneBody', input: { k: 'search', n: 4, query: 'news', kinds: ['live', 'movie', 'series', 'live'], from: 0 }, issues: ['too_big@kinds'] },
  { name: 'relay.phone-search-kind-unknown', schema: 'relayPhoneBody', input: { k: 'search', n: 4, query: 'news', kinds: ['radio'], from: 0 }, issues: ['invalid_value@kinds.0'] },
  { name: 'relay.phone-search-from-negative', schema: 'relayPhoneBody', input: { k: 'search', n: 4, query: 'news', from: -1 }, issues: ['too_small@from'] },
  { name: 'relay.phone-play', schema: 'relayPhoneBody', input: { k: 'play', n: 5, key: MKEY }, issues: [] },
  { name: 'relay.phone-play-key-unknown-kind', schema: 'relayPhoneBody', input: { k: 'play', n: 5, key: 'x:src1:radio:1' }, issues: ['invalid_format@key'] },
  { name: 'relay.phone-lineup-sources', schema: 'relayPhoneBody', input: { k: 'lineup', n: 6, of: { t: 'sources' }, from: 0 }, issues: [] },
  { name: 'relay.phone-lineup-groups', schema: 'relayPhoneBody', input: { k: 'lineup', n: 6, of: { t: 'groups', src: 'src1' }, from: 0 }, issues: [] },
  { name: 'relay.phone-lineup-groups-no-src', schema: 'relayPhoneBody', input: { k: 'lineup', n: 6, of: { t: 'groups' }, from: 0 }, issues: ['invalid_type@of.src'] },
  { name: 'relay.phone-lineup-group-no-name', schema: 'relayPhoneBody', input: { k: 'lineup', n: 6, of: { t: 'group', src: 'src1', name: '' }, from: 400 }, issues: [] },
  { name: 'relay.phone-lineup-list', schema: 'relayPhoneBody', input: { k: 'lineup', n: 6, of: { t: 'list', id: 'fav' }, from: 0 }, issues: [] },
  { name: 'relay.phone-lineup-scope-unknown', schema: 'relayPhoneBody', input: { k: 'lineup', n: 6, of: { t: 'channels' }, from: 0 }, issues: ['invalid_union@of.t'] },
  { name: 'relay.phone-lineup-src-space', schema: 'relayPhoneBody', input: { k: 'lineup', n: 6, of: { t: 'groups', src: 'a b' }, from: 0 }, issues: ['invalid_format@of.src'] },
  { name: 'relay.phone-lineup-group-name-long', schema: 'relayPhoneBody', input: { k: 'lineup', n: 6, of: { t: 'group', src: 'src1', name: 'g'.repeat(257) }, from: 0 }, issues: ['too_big@of.name'] },
  { name: 'relay.phone-lineup-list-id-long', schema: 'relayPhoneBody', input: { k: 'lineup', n: 6, of: { t: 'list', id: 'l'.repeat(33) }, from: 0 }, issues: ['too_big@of.id'] },
  { name: 'relay.phone-lineup-list-id-empty', schema: 'relayPhoneBody', input: { k: 'lineup', n: 6, of: { t: 'list', id: '' }, from: 0 }, issues: ['too_small@of.id'] },
  { name: 'relay.phone-edit-favourite-add', schema: 'relayPhoneBody', input: phoneEdit('favourite', { op: 'add', list: 'fav', key: XKEY }), issues: [] },
  { name: 'relay.phone-edit-new-list', schema: 'relayPhoneBody', input: phoneEdit('favourite', { op: 'newList', id: 'l2', name: null }), issues: [] },
  { name: 'relay.phone-edit-list-name-long', schema: 'relayPhoneBody', input: phoneEdit('favourite', { op: 'rename', list: 'fav', name: 'n'.repeat(41) }), issues: ['too_big@edit.change.name'] },
  { name: 'relay.phone-edit-move-negative', schema: 'relayPhoneBody', input: phoneEdit('favourite', { op: 'move', list: 'fav', key: XKEY, to: -1 }), issues: ['too_small@edit.change.to'] },
  { name: 'relay.phone-edit-group-move', schema: 'relayPhoneBody', input: phoneEdit('group', { op: 'move', group: GROUP, to: 3 }), issues: [] },
  { name: 'relay.phone-edit-group-order', schema: 'relayPhoneBody', input: phoneEdit('group', { op: 'order', groups: [GROUP] }), issues: ['invalid_union@edit.change.op'] },
  { name: 'relay.phone-edit-channel-number-none', schema: 'relayPhoneBody', input: phoneEdit('channel', { op: 'number', key: XKEY, number: null }), issues: [] },
  { name: 'relay.phone-edit-channel-number-over', schema: 'relayPhoneBody', input: phoneEdit('channel', { op: 'number', key: XKEY, number: 10000 }), issues: ['too_big@edit.change.number'] },
  { name: 'relay.phone-edit-channel-number-0', schema: 'relayPhoneBody', input: phoneEdit('channel', { op: 'number', key: XKEY, number: 0 }), issues: ['too_small@edit.change.number'] },
  { name: 'relay.phone-edit-channel-name-long', schema: 'relayPhoneBody', input: phoneEdit('channel', { op: 'rename', key: XKEY, name: 'c'.repeat(61) }), issues: ['too_big@edit.change.name'] },
  { name: 'relay.phone-edit-channel-name-none', schema: 'relayPhoneBody', input: phoneEdit('channel', { op: 'rename', key: XKEY, name: null }), issues: [] },
  { name: 'relay.phone-edit-channel-lock', schema: 'relayPhoneBody', input: phoneEdit('channel', { op: 'lock', key: XKEY }), issues: ['invalid_union@edit.change.op'] },
  { name: 'relay.phone-edit-kind-unknown', schema: 'relayPhoneBody', input: phoneEdit('parental', { op: 'pin', pin: '1234' }), issues: ['invalid_union@edit.kind'] },
  { name: 'relay.phone-bye', schema: 'relayPhoneBody', input: { k: 'bye' }, issues: [] },
  { name: 'relay.phone-kind-of-the-tv', schema: 'relayPhoneBody', input: { k: 'ack', re: 1 }, issues: ['invalid_union@k'] },
  // The TV's bodies (step 77b2).
  { name: 'relay.tv-hello', schema: 'relayTvBody', input: { k: 'hello', v: 1, lang: 'en' }, issues: [] },
  { name: 'relay.tv-hello-no-lang', schema: 'relayTvBody', input: { k: 'hello', v: 1 }, issues: ['invalid_type@lang'] },
  { name: 'relay.tv-hello-sound', schema: 'relayTvBody', input: { k: 'hello', v: 1, lang: 'en', sound: ['up', 'down', 'mute'] }, issues: [] },
  { name: 'relay.tv-hello-sound-later-name', schema: 'relayTvBody', input: { k: 'hello', v: 1, lang: 'en', sound: ['mute', 'surround'] }, issues: [] },
  { name: 'relay.tv-hello-sound-name-long', schema: 'relayTvBody', input: { k: 'hello', v: 1, lang: 'en', sound: ['s'.repeat(17)] }, issues: ['too_big@sound.0'] },
  { name: 'relay.tv-hello-sound-nine', schema: 'relayTvBody', input: { k: 'hello', v: 1, lang: 'en', sound: ['1', '2', '3', '4', '5', '6', '7', '8', '9'] }, issues: ['too_big@sound'] },
  { name: 'relay.tv-ack', schema: 'relayTvBody', input: { k: 'ack', re: 1 }, issues: [] },
  { name: 'relay.tv-ack-locked', schema: 'relayTvBody', input: { k: 'ack', re: 4294967295, why: 'locked' }, issues: [] },
  { name: 'relay.tv-ack-why-unknown', schema: 'relayTvBody', input: { k: 'ack', re: 2, why: 'nope' }, issues: ['invalid_value@why'] },
  { name: 'relay.tv-ack-re-0', schema: 'relayTvBody', input: { k: 'ack', re: 0 }, issues: ['too_small@re'] },
  { name: 'relay.tv-results', schema: 'relayTvBody', input: { k: 'results', re: 4, total: 1, from: 0, rows: [{ ...item, fav: true, edited: true }] }, issues: [] },
  { name: 'relay.tv-results-group', schema: 'relayTvBody', input: { k: 'results', re: 4, total: 1234, from: 50, rows: [{ ...item, group: AR }] }, issues: [] },
  { name: 'relay.tv-results-group-long', schema: 'relayTvBody', input: { k: 'results', re: 4, total: 1, from: 0, rows: [{ ...item, group: 'g'.repeat(257) }] }, issues: ['too_big@rows.0.group'] },
  { name: 'relay.tv-results-group-not-text', schema: 'relayTvBody', input: { k: 'results', re: 4, total: 1, from: 0, rows: [{ ...item, group: 7 }] }, issues: ['invalid_type@rows.0.group'] },
  { name: 'relay.tv-results-source-row', schema: 'relayTvBody', input: { k: 'results', re: 4, total: 1, from: 0, rows: [{ ...item, t: 'source' }] }, issues: ['invalid_value@rows.0.t'] },
  { name: 'relay.tv-lineup-source', schema: 'relayTvBody', input: lineupPage({ t: 'source', src: 'src1', name: 'Home' }), issues: [] },
  { name: 'relay.tv-lineup-group', schema: 'relayTvBody', input: lineupPage({ t: 'group', src: 'src1', name: AR, count: 40, hidden: true, locked: true }), issues: [] },
  { name: 'relay.tv-lineup-list', schema: 'relayTvBody', input: lineupPage({ t: 'list', id: 'fav', name: null, count: 0 }), issues: [] },
  { name: 'relay.tv-lineup-item', schema: 'relayTvBody', input: lineupPage({ ...item, hidden: true, locked: true }), issues: [] },
  { name: 'relay.tv-lineup-row-unknown', schema: 'relayTvBody', input: lineupPage({ t: 'channel', key: XKEY }), issues: ['invalid_union@rows.0.t'] },
  { name: 'relay.tv-lineup-flag-false', schema: 'relayTvBody', input: lineupPage({ ...item, hidden: false }), issues: ['invalid_value@rows.0.hidden'] },
  { name: 'relay.tv-lineup-count-negative', schema: 'relayTvBody', input: lineupPage({ t: 'group', src: 'src1', name: 'News', count: -1 }), issues: ['too_small@rows.0.count'] },
  { name: 'relay.tv-lineup-group-no-count', schema: 'relayTvBody', input: lineupPage({ t: 'group', src: 'src1', name: 'News' }), issues: ['invalid_type@rows.0.count'] },
  { name: 'relay.tv-lineup-item-num-0', schema: 'relayTvBody', input: lineupPage({ ...item, num: 0 }), issues: ['too_small@rows.0.num'] },
  { name: 'relay.tv-lineup-item-kind-unknown', schema: 'relayTvBody', input: lineupPage({ ...item, kind: 'radio' }), issues: ['invalid_value@rows.0.kind'] },
  { name: 'relay.tv-lineup-list-name-blank', schema: 'relayTvBody', input: lineupPage({ t: 'list', id: 'fav', name: '  ', count: 1 }), issues: ['invalid_format@rows.0.name'] },
  { name: 'relay.tv-lineup-total-negative', schema: 'relayTvBody', input: { k: 'lineup', re: 6, total: -1, from: 0, rows: [] }, issues: ['too_small@total'] },
  { name: 'relay.tv-field', schema: 'relayTvBody', input: { k: 'field', f: 1, input: 'url', label: 'Server address', value: 'http://a.example/get.php', max: 2048 }, issues: [] },
  { name: 'relay.tv-field-none', schema: 'relayTvBody', input: { k: 'field', f: 2, input: 'none', label: '', value: '', max: 0 }, issues: [] },
  { name: 'relay.tv-field-f-0', schema: 'relayTvBody', input: { k: 'field', f: 0, input: 'text', label: '', value: '', max: 40 }, issues: ['too_small@f'] },
  { name: 'relay.tv-field-label-too-long', schema: 'relayTvBody', input: { k: 'field', f: 1, input: 'text', label: 'l'.repeat(257), value: '', max: 40 }, issues: ['too_big@label'] },
  { name: 'relay.tv-field-input-unknown', schema: 'relayTvBody', input: { k: 'field', f: 1, input: 'email', label: '', value: '', max: 40 }, issues: ['invalid_value@input'] },
  { name: 'relay.tv-field-max-over', schema: 'relayTvBody', input: { k: 'field', f: 1, input: 'text', label: '', value: '', max: 2049 }, issues: ['too_big@max'] },
  { name: 'relay.tv-field-value-too-long', schema: 'relayTvBody', input: { k: 'field', f: 1, input: 'text', label: '', value: 'v'.repeat(2049), max: 2048 }, issues: ['too_big@value'] },
  { name: 'relay.tv-bye', schema: 'relayTvBody', input: { k: 'bye' }, issues: [] },
  { name: 'relay.tv-kind-of-the-phone', schema: 'relayTvBody', input: { k: 'key', n: 1, key: 'OK' }, issues: ['invalid_union@k'] },
  { name: 'relay.tv-not-an-object', schema: 'relayTvBody', input: 'bye', issues: ['invalid_type@'] },
  // Sync across TVs (step 80b1, ADR-018 §D): the envelope, the pull and the push, each with the seat list's proof.
  { name: 'sync.envelope', schema: 'syncEnvelope', input: envelope, issues: [] },
  { name: 'sync.envelope-empty-section', schema: 'syncEnvelope', input: { ...envelope, ct: CT_16 }, issues: [] },
  { name: 'sync.envelope-longest', schema: 'syncEnvelope', input: { ...envelope, ct: 'c'.repeat(SYNC_CT_MAX_CHARS - (SYNC_CT_MAX_CHARS % 4)) }, issues: [] },
  { name: 'sync.envelope-too-long', schema: 'syncEnvelope', input: { ...envelope, ct: 'c'.repeat(SYNC_CT_MAX_CHARS + 4 - (SYNC_CT_MAX_CHARS % 4)) }, issues: ['too_big@ct'] },
  { name: 'sync.envelope-shorter-than-a-tag', schema: 'syncEnvelope', input: { ...envelope, ct: 'c'.repeat(20) }, issues: ['too_small@ct'] },
  { name: 'sync.envelope-version-2', schema: 'syncEnvelope', input: { ...envelope, v: 2 }, issues: ['invalid_value@v'] },
  { name: 'sync.envelope-backup-kdf-dropped', schema: 'syncEnvelope', input: { ...envelope, kdf: 'scrypt-15-8-1' }, issues: [], output: envelope },
  { name: 'sync.envelope-nonce-short', schema: 'syncEnvelope', input: { ...envelope, nonce: 'n'.repeat(31) }, issues: ['invalid_format@nonce'] },
  { name: 'sync.pull', schema: 'syncPullRequest', input: { ...tv, ...household, have: { [S0]: 3, [S1]: 1 } }, issues: [] },
  { name: 'sync.pull-first', schema: 'syncPullRequest', input: { ...tv, ...household, have: {} }, issues: [] },
  { name: 'sync.pull-sixteen', schema: 'syncPullRequest', input: { ...tv, ...household, have: slots(16, 1) }, issues: [] },
  { name: 'sync.pull-seventeen', schema: 'syncPullRequest', input: { ...tv, ...household, have: slots(17, 1) }, issues: ['custom@have'] },
  { name: 'sync.pull-no-household', schema: 'syncPullRequest', input: { ...tv, have: {} }, issues: ['invalid_type@householdId', 'invalid_type@auth'] },
  { name: 'sync.pull-no-tv', schema: 'syncPullRequest', input: { ...household, have: {} }, issues: ['invalid_type@tvId', 'invalid_type@secret'] },
  { name: 'sync.pull-have-0', schema: 'syncPullRequest', input: { ...tv, ...household, have: { [S0]: 0 } }, issues: [`too_small@have.${S0}`] },
  { name: 'sync.pull-have-fraction', schema: 'syncPullRequest', input: { ...tv, ...household, have: { [S0]: 1.5 } }, issues: [`invalid_type@have.${S0}`] },
  { name: 'sync.pull-slot-a-name', schema: 'syncPullRequest', input: { ...tv, ...household, have: { fav: 1 } }, issues: ['invalid_key@have.fav'] },
  { name: 'sync.pulled', schema: 'syncPullResponse', input: { now: T1, floor: 0, slots: { [S0]: { rev: 3, at: T0, envelope }, [S1]: { rev: 1, at: T0 } } }, issues: [] },
  { name: 'sync.pulled-nothing', schema: 'syncPullResponse', input: { now: T1, floor: 0, slots: {} }, issues: [] },
  { name: 'sync.pulled-swept', schema: 'syncPullResponse', input: { now: T1, floor: 2147483647, slots: {} }, issues: [] },
  { name: 'sync.pulled-floor-negative', schema: 'syncPullResponse', input: { now: T1, floor: -1, slots: {} }, issues: ['too_small@floor'] },
  { name: 'sync.pulled-floor-over', schema: 'syncPullResponse', input: { now: T1, floor: 2147483648, slots: {} }, issues: ['too_big@floor'] },
  { name: 'sync.pulled-floor-half', schema: 'syncPullResponse', input: { now: T1, floor: 1.5, slots: {} }, issues: ['invalid_type@floor'] },
  { name: 'sync.pulled-no-floor', schema: 'syncPullResponse', input: { now: T1, slots: {} }, issues: ['invalid_type@floor'] },
  { name: 'sync.pulled-rev-0', schema: 'syncPullResponse', input: { now: T1, floor: 0, slots: { [S0]: { rev: 0, at: T0 } } }, issues: [`too_small@slots.${S0}.rev`] },
  { name: 'sync.pulled-rev-over', schema: 'syncPullResponse', input: { now: T1, floor: 0, slots: { [S0]: { rev: 2147483648, at: T0 } } }, issues: [`too_big@slots.${S0}.rev`] },
  { name: 'sync.pulled-no-now', schema: 'syncPullResponse', input: { floor: 0, slots: {} }, issues: ['invalid_type@now'] },
  { name: 'sync.pulled-no-at', schema: 'syncPullResponse', input: { now: T1, floor: 0, slots: { [S0]: { rev: 2 } } }, issues: [`invalid_type@slots.${S0}.at`] },
  { name: 'sync.push', schema: 'syncPushRequest', input: { ...tv, ...household, slots: { [S0]: { base: 0, envelope }, [S1]: { base: 4, envelope } } }, issues: [] },
  { name: 'sync.push-sixteen', schema: 'syncPushRequest', input: { ...tv, ...household, slots: slots(16, { base: 1, envelope }) }, issues: [] },
  { name: 'sync.push-seventeen', schema: 'syncPushRequest', input: { ...tv, ...household, slots: slots(17, { base: 1, envelope }) }, issues: ['custom@slots'] },
  { name: 'sync.push-nothing', schema: 'syncPushRequest', input: { ...tv, ...household, slots: {} }, issues: ['custom@slots'] },
  { name: 'sync.push-no-auth', schema: 'syncPushRequest', input: { ...tv, householdId: KEY_2, slots: { [S0]: { base: 0, envelope } } }, issues: ['invalid_type@auth'] },
  { name: 'sync.push-no-envelope', schema: 'syncPushRequest', input: { ...tv, ...household, slots: { [S0]: { base: 0 } } }, issues: [`invalid_type@slots.${S0}.envelope`] },
  { name: 'sync.push-base-negative', schema: 'syncPushRequest', input: { ...tv, ...household, slots: { [S0]: { base: -1, envelope } } }, issues: [`too_small@slots.${S0}.base`] },
  { name: 'sync.push-base-last', schema: 'syncPushRequest', input: { ...tv, ...household, slots: { [S0]: { base: 2147483647, envelope } } }, issues: [`too_big@slots.${S0}.base`] },
  { name: 'sync.push-envelope-v2', schema: 'syncPushRequest', input: { ...tv, ...household, slots: { [S0]: { base: 0, envelope: { ...envelope, v: 2 } } } }, issues: [`invalid_value@slots.${S0}.envelope.v`] },
  { name: 'sync.pushed', schema: 'syncPushResponse', input: { now: T1, slots: { [S0]: { state: 'stored', rev: 1 }, [S1]: { state: 'conflict', rev: 7 } } }, issues: [] },
  { name: 'sync.pushed-conflict-gone', schema: 'syncPushResponse', input: { now: T1, slots: { [S0]: { state: 'conflict', rev: 0 } } }, issues: [] },
  { name: 'sync.pushed-stored-0', schema: 'syncPushResponse', input: { now: T1, slots: { [S0]: { state: 'stored', rev: 0 } } }, issues: [`too_small@slots.${S0}.rev`] },
  { name: 'sync.pushed-state-unknown', schema: 'syncPushResponse', input: { now: T1, slots: { [S0]: { state: 'saved', rev: 1 } } }, issues: [`invalid_union@slots.${S0}.state`] },
  { name: 'sync.pushed-nothing', schema: 'syncPushResponse', input: { now: T1, slots: {} }, issues: ['custom@slots'] },
];
