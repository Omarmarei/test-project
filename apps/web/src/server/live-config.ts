/**
 * The live config (RELAY step 94f1; admin-panel.md "Architecture"): what `GET /v1/config` serves
 * and what the licence server decides by. It is the newest `ConfigRelease` that passes the checks
 * below, or the bundled file (`config/config.signed.json`) when that is newer or no release passes.
 *
 * - **A release is used only if** (1) its signature verifies with `config/keys.json`'s production
 *   keys (the dev key too, outside Vercel only), (2) its text parses as a config doc whose times are
 *   the row's, (3) it keeps the trial's days (`LICENCE_TERMS.trialDays`: the terms and the home page
 *   quote them, review line 10), and (4) its `licence.tokenKeys` list the server's licence key, else
 *   every TV would drop its token. A row that fails is skipped with a log line naming the check.
 * - **Expiry is not a check** (review line 1): a TV keeps an expired doc in force and refuses an
 *   older one (`packages/data/src/config-check.ts`), so an expired newest release still decides.
 * - **It never fails** (review line 2): the TVs give the whole answer 3 s. The read is capped at
 *   `LIVE_CONFIG_READ_MS` and shared by the calls that arrive while it runs; any error serves the
 *   last good value at any age, else the bundled file, and is never kept: the next call reads again.
 * - **Kept `LIVE_CONFIG_TTL_MS` per instance**, so a new release reaches every instance within that.
 *
 * Check (4) needs the server's licence key; when the licence setup fails (its routes answer 503
 * then), or outside Vercel with the dev licence key (as `licenceSetupFrom` excepts it), it is not
 * applied, so the TVs still get the newest release's kill rules and blocklist.
 */
import { fromBase64Url, signKeyPairFromSeed, toBase64Url, utf8, verifySignature } from '@lablo/crypto';
import type { ConfigDoc, LicencePolicy, SignedConfig } from '@lablo/protocol';
import { CONFIG_DOC_MAX_CHARS, configDocSchema, signedConfigSchema } from '@lablo/protocol';
import { LICENCE_TERMS } from '@lablo/protocol/legal-common';
import signedFile from '../../../../config/config.signed.json';
import keysFile from '../../../../config/keys.json';
import { db } from './db';
import { errorKind } from './health';
import { isSet, licenceDevSeed, licenceSetup } from './licence-setup';

/** How long an instance keeps what it read. */
export const LIVE_CONFIG_TTL_MS = 60_000;
/** The most a read may take before the last good value (or the bundled file) answers. */
export const LIVE_CONFIG_READ_MS = 1_000;
/** How many of the newest releases a read looks at, so one bad row doesn't hide an older good one. */
export const LIVE_CONFIG_ROWS = 5;

export type LiveConfigSource = 'release' | 'bundled';

export interface LiveConfig {
  /** The doc's exact text and signature, as `/v1/config` answers them. */
  readonly signed: SignedConfig;
  readonly doc: ConfigDoc;
  /** The doc's licence policy; null when it has none (the lock is off on every TV). */
  readonly policy: LicencePolicy | null;
  readonly source: LiveConfigSource;
  /** The release's id; null for the bundled file. */
  readonly releaseId: string | null;
}

/** A `ConfigRelease` row as a read gives it, newest first. */
export interface ConfigReleaseRow {
  readonly id: string;
  readonly doc: string;
  readonly sig: string;
  readonly issuedAt: Date;
  readonly expiresAt: Date;
}

export interface LiveConfigDeps {
  /** The newest `LIVE_CONFIG_ROWS` releases, newest first. */
  readonly releases: () => Promise<readonly ConfigReleaseRow[]>;
  readonly now: () => number;
  /** On Vercel: only the production keys verify a release. */
  readonly production: boolean;
  /** The server's licence public key, or null when check (4) is not applied. */
  readonly licenceKey: () => string | null;
  readonly log: (line: string) => void;
}

/** Why a release was skipped: the check it failed. */
export type ReleaseSkip = 'signature' | 'doc' | 'times' | 'trial-days' | 'token-keys';

function configOf(signed: SignedConfig, source: LiveConfigSource, releaseId: string | null): LiveConfig {
  const doc = configDocSchema.parse(JSON.parse(signed.doc));
  return { signed: { doc: signed.doc, sig: signed.sig }, doc, policy: doc.licence ?? null, source, releaseId };
}

let bundled: LiveConfig | undefined;

/** The bundled file, checked by CI's `sign-config verify` and parsed once. */
export function bundledConfig(): LiveConfig {
  bundled ??= configOf(signedConfigSchema.parse(signedFile), 'bundled', null);
  return bundled;
}

/** The keys a release may be signed with: production's, plus the dev key outside Vercel. */
export function releaseKeys(production: boolean): readonly string[] {
  return production ? keysFile.production : [...keysFile.production, keysFile.dev];
}

function keyBytes(keys: readonly string[]): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (const key of keys) {
    const bytes = fromBase64Url(key);
    if (bytes !== null) out.push(bytes);
  }
  return out;
}

/** A policy's problem: the trial's days changed, or a token key in `tokenKeys` missing from it. */
function policyProblem(policy: LicencePolicy | null, tokenKeys: readonly string[]): 'trial-days' | 'token-keys' | null {
  if (policy === null) return null;
  if (policy.trialDays !== LICENCE_TERMS.trialDays) return 'trial-days';
  return tokenKeys.every((key) => policy.tokenKeys.includes(key)) ? null : 'token-keys';
}

/** The release's config, or the check it failed. */
export function checkRelease(row: ConfigReleaseRow, keys: readonly string[], licenceKey: string | null): LiveConfig | ReleaseSkip {
  const sig = fromBase64Url(row.sig);
  if (sig === null || !verifySignature(utf8(row.doc), sig, keyBytes(keys))) return 'signature';
  let config: LiveConfig;
  try {
    config = configOf({ doc: row.doc, sig: row.sig }, 'release', row.id);
  } catch {
    return 'doc';
  }
  if (config.doc.issuedAt !== row.issuedAt.getTime() || config.doc.expiresAt !== row.expiresAt.getTime()) return 'times';
  return policyProblem(config.policy, licenceKey === null ? [] : [licenceKey]) ?? config;
}

/**
 * The longest upload: the signed file is `{doc, sig}` as JSON, whose escapes can double the doc
 * (a doc is JSON already, so it holds no control character; only `"` and `\` grow).
 */
export const UPLOAD_MAX_CHARS = 2 * CONFIG_DOC_MAX_CHARS + 1024;
/** How far past the server's clock an upload's `issuedAt` may be (a PC clock that runs fast). */
export const UPLOAD_AHEAD_MS = 86_400_000;

/**
 * Why an upload is refused, in the order the checks run: too long, not JSON, not a signed file
 * (`{doc, sig}`), signed with the dev key, signed with no production key, a doc the schema
 * refuses, the trial's days changed, a token key of the bundled file missing, expired, not newer
 * than the live config and the bundled file, issued more than `UPLOAD_AHEAD_MS` ahead.
 */
export type UploadRefusal = 'too-long' | 'not-json' | 'not-signed-file' | 'dev-key' | 'signature' | 'doc' | 'trial-days' | 'token-keys' | 'expired' | 'not-newer' | 'ahead';

/** A `ConfigRelease` row to store, but its id. */
export interface UploadRelease {
  readonly doc: string;
  readonly sig: string;
  readonly issuedAt: Date;
  readonly expiresAt: Date;
  /** The production key that signed it. */
  readonly keyId: string;
}

export type UploadCheck = { readonly ok: true; readonly release: UploadRelease; readonly config: LiveConfig } | { readonly ok: false; readonly refusal: UploadRefusal };

/** The keys an upload may be signed with: `config/keys.json`'s production keys, on Vercel or not. */
export function uploadKeys(): readonly string[] {
  return keysFile.production;
}

const refuse = (refusal: UploadRefusal): UploadCheck => ({ ok: false, refusal });

/**
 * Checks a signed file uploaded to the control room (RELAY step 94g1; admin-panel.md §9,
 * "Publishing" 4) against `live`, the live config as the panel reads it, at `now`. The same
 * checks as `checkRelease` with these differences:
 *
 * - **The production keys only**, never the dev key, even outside Vercel (where `releaseKeys` lets
 *   it verify, for tests and the dev server). `keys` is for tests; the dev key is dropped from it.
 * - **The token keys:** the panel has no `LABLO_LICENCE_KEY`, so it can't name the server's key.
 *   The site refuses to start its licence service unless the bundled file's `tokenKeys` list its
 *   key (`licenceSetupFrom`), so an upload must keep every one of the bundled file's token keys.
 * - **Newer** than the live config and the bundled file: a TV refuses an older doc, and the live
 *   config serves the newest release only when it is newer than the bundled file.
 * - **Not expired, and not issued more than a day ahead** (a far-future `issuedAt` would refuse
 *   every later upload until that day, since signing stamps the PC's clock).
 */
export function checkUpload(text: string, live: LiveConfig, now: number, keys: readonly string[] = uploadKeys()): UploadCheck {
  if (text.length > UPLOAD_MAX_CHARS) return refuse('too-long');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return refuse('not-json');
  }
  const signed = signedConfigSchema.safeParse(raw);
  if (!signed.success) return refuse('not-signed-file');
  const { doc, sig } = signed.data;
  const sigBytes = fromBase64Url(sig);
  const message = utf8(doc);
  const verifiedBy = (key: string): boolean => sigBytes !== null && verifySignature(message, sigBytes, keyBytes([key]));
  const keyId = keys.find((key) => key !== keysFile.dev && verifiedBy(key));
  if (keyId === undefined) return refuse(verifiedBy(keysFile.dev) ? 'dev-key' : 'signature');
  let config: LiveConfig;
  try {
    config = configOf({ doc, sig }, 'release', null);
  } catch {
    return refuse('doc');
  }
  const problem = policyProblem(config.policy, bundledConfig().policy?.tokenKeys ?? []);
  if (problem !== null) return refuse(problem);
  const { issuedAt, expiresAt } = config.doc;
  if (now >= expiresAt) return refuse('expired');
  if (issuedAt <= Math.max(live.doc.issuedAt, bundledConfig().doc.issuedAt)) return refuse('not-newer');
  if (issuedAt > now + UPLOAD_AHEAD_MS) return refuse('ahead');
  return { ok: true, release: { doc, sig, issuedAt: new Date(issuedAt), expiresAt: new Date(expiresAt), keyId }, config };
}

/** The newest release that passes, if it is newer than the bundled file; else the bundled file. */
export function pickConfig(rows: readonly ConfigReleaseRow[], deps: Pick<LiveConfigDeps, 'production' | 'licenceKey' | 'log'>): LiveConfig {
  const fallback = bundledConfig();
  const keys = releaseKeys(deps.production);
  const licenceKey = deps.licenceKey();
  for (const row of rows) {
    if (row.issuedAt.getTime() <= fallback.doc.issuedAt) break;
    const checked = checkRelease(row, keys, licenceKey);
    if (typeof checked !== 'string') return checked;
    deps.log(`live config: release ${row.id} skipped (${checked})`);
  }
  return fallback;
}

interface Kept {
  value?: { config: LiveConfig; at: number };
  reading?: Promise<LiveConfig>;
}

const kept = globalThis as typeof globalThis & { labloLiveConfig?: Kept };

function keptState(): Kept {
  kept.labloLiveConfig ??= {};
  return kept.labloLiveConfig;
}

function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error('the read took too long'), { code: 'LIVE_CONFIG_TIMEOUT' })), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function read(deps: LiveConfigDeps, state: Kept): Promise<LiveConfig> {
  try {
    const config = pickConfig(await within(deps.releases(), LIVE_CONFIG_READ_MS), deps);
    state.value = { config, at: deps.now() };
    return config;
  } catch (error) {
    deps.log(`live config: read failed (${errorKind(error)})`);
    return state.value?.config ?? bundledConfig();
  }
}

/** The live config (see the module's comment); never throws. */
export async function liveConfig(deps: () => LiveConfigDeps = liveConfigDeps): Promise<LiveConfig> {
  const state = keptState();
  let got: LiveConfigDeps;
  try {
    got = deps();
  } catch (error) {
    console.error(`live config: setup failed (${errorKind(error)})`);
    return state.value?.config ?? bundledConfig();
  }
  const now = got.now();
  if (state.value !== undefined && now >= state.value.at && now - state.value.at < LIVE_CONFIG_TTL_MS) return state.value.config;
  state.reading ??= read(got, state).finally(() => {
    state.reading = undefined;
  });
  return state.reading;
}

/** Forgets what this instance kept (tests). */
export function resetLiveConfig(): void {
  delete kept.labloLiveConfig;
}

let devLicenceKey: string | undefined;

/** The server's licence key for check (4), or null (see the module's comment). */
export function licenceKeyForReleases(): string | null {
  try {
    const { signer, production } = licenceSetup();
    devLicenceKey ??= toBase64Url(signKeyPairFromSeed(licenceDevSeed()).publicKey);
    return !production && signer.publicKey === devLicenceKey ? null : signer.publicKey;
  } catch {
    return null;
  }
}

/** The process's dependencies: the database, the clock, Vercel or not, the licence key. */
export function liveConfigDeps(env: Readonly<Record<string, string | undefined>> = process.env): LiveConfigDeps {
  return {
    releases: () =>
      db().configRelease.findMany({
        orderBy: { issuedAt: 'desc' },
        take: LIVE_CONFIG_ROWS,
        select: { id: true, doc: true, sig: true, issuedAt: true, expiresAt: true },
      }),
    now: Date.now,
    production: isSet(env, 'VERCEL'),
    licenceKey: licenceKeyForReleases,
    log: (line) => console.error(line),
  };
}
