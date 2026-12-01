/**
 * The licence on the TV (ADR-016 §A and §E, RELAY step 72a). The licence worker serves it
 * (`licenceHandlers`): the app starts one for each run and ends it after, as the config worker.
 *
 * `run(request)`:
 * - **Who the TV is** (ADR-016 §A, "Decided in step 72a"): chosen at the first run that needs it
 *   and kept in `kv` (`licence.master`), whatever later requests carry. After "Allow" (`secret`
 *   is the device ID) it is the device ID's backup master: the backup's kept one when it is that
 *   ID's, else derived here (scrypt). Otherwise a random 32-byte seed of the TV's own, which the
 *   backup never carries. If it can't be kept, no check is sent (`storage`): a seed that isn't
 *   kept would make a new TV at each run.
 * - **The clock and the first start** (`licence-state.ts`): the floor grows by main's running-time
 *   count (`counted`) and takes a fresh token's `serverNow`; `licence.first` is the trusted time
 *   of the first run.
 * - **The cached state first** (`onCached`): the kept token, verified again against today's
 *   `tokenKeys` and this TV's `tvIdHash`.
 * - **The check:** `POST <base>/v1/licence/check` with exactly `{tvId, secret, platform,
 *   appVersion}` (written by hand: base64url, an enum and a version need no escaping), within
 *   `LICENCE_TIMEOUT_MS` for the whole answer and `LICENCE_ANSWER_MAX_BYTES`. A token is taken
 *   when its signature is good for a listed key, its doc is the protocol's, it is this TV's, and
 *   it is no older than the kept one; on any failure the kept token stays, and the answer says why.
 * - **No licence policy** (no config yet, or none in it): `exempt`, with no check and no key
 *   chosen (nothing could verify a token).
 * - **The household** (step 73a, ADR-016 §B): a run with `household` makes the TV's household
 *   (the Lablo code) and seats it, in place of the check: the kept code (a failed create's, or
 *   one a restore brought) or a new one, its key derived (scrypt) when not kept, both kept in
 *   `kv` (`licence.household`) before anything is sent, so a lost answer retries with the same
 *   household. Then `POST <base>/v1/licence/household` with exactly the check's four fields,
 *   `householdId`, `auth` and the label sealed under the household's label key; its token is
 *   taken as the check's. Every answer says whether a code is kept (`household`); `code()` reads
 *   it, for licence.js to show it. The code and the key never leave the TV.
 *
 * Answers and failures never hold a URL, an id or a secret: the app may log them.
 */
import { deriveBackupMaster, deriveHouseholdKey, fromBase64Url, householdKeys, licenceKeys, newHouseholdCode, randomBytes, sealSeatLabel, toBase64Url, utf8, verifyLicenceToken } from '@lablo/crypto';
import type { LicenceKeys } from '@lablo/crypto';
import type { LicencePlatform, LicenceTokenDoc } from '@lablo/protocol/licence';
import { LICENCE_PLATFORMS, SEAT_LABEL_MAX_BYTES, licenceTokenDocSchema, licenceTokenResponseSchema } from '@lablo/protocol/licence';
import { versionParts } from '@lablo/protocol/rules';
import { BACKUP_MASTER_KEY, readMasterRecord, secretCheck } from './backup-master';
import type { DeriveMaster } from './backup-service';
import type { ByteResponse, ByteTransport } from './bytes';
import type { PolicyLicence } from './config-policy';
import type { HouseholdRecord } from './household-record';
import { LICENCE_HOUSEHOLD_KEY, readHousehold } from './household-record';
import { getValue, transact } from './idb';
import type { LicenceClock, LicenceStatus } from './licence-state';
import { advanceClock, licenceStatus, readLicenceClock, trustedNow } from './licence-state';
import type { RpcContext } from './rpc';
import { STORE } from './schema';
import type { Clock } from './throttle';
import { REAL_CLOCK } from './throttle';

/** `kv`'s key for the licence's master (`LicenceMasterRecord`), chosen once per install. */
export const LICENCE_MASTER_KEY = 'licence.master';
/** `kv`'s key for the last token taken: `{doc, sig}` as the server sent it. */
export const LICENCE_TOKEN_KEY = 'licence.token';
/** `kv`'s key for the clock (`LicenceClock`). */
export const LICENCE_CLOCK_KEY = 'licence.clock';
/** `kv`'s key for the TV's first start (a number: the trusted time of the first run). */
export const LICENCE_FIRST_KEY = 'licence.first';
// The household's `kv` record (step 73a) is household-record.ts's: the backup worker reads it too.
export type { HouseholdRecord } from './household-record';
export { LICENCE_HOUSEHOLD_KEY } from './household-record';

/** How long the check may take, its whole answer read. */
export const LICENCE_TIMEOUT_MS = 10_000;
/** The largest answer read: a token's doc is at most 2048 characters, plus its signature. */
export const LICENCE_ANSWER_MAX_BYTES = 4096;

/** Where the licence's master came from: the device ID's backup master, or a seed of the TV's own. */
export type LicenceSource = 'device' | 'seed';

export interface LicenceMasterRecord {
  source: LicenceSource;
  /** 32 bytes, base64url. */
  master: string;
}

/** One run of the licence worker. */
export interface LicenceRunRequest {
  /** The API's origin, `http(s)://host[:port]`, no path. */
  base: string;
  platform: LicencePlatform;
  /** major.minor.patch. */
  appVersion: string;
  /** The build's app id: with the platform, the backup's scrypt salt. */
  appId: string;
  /** The device ID after "Allow" (the backup's request), else `null`. Only the first run that chooses reads it. */
  secret: string | null;
  /** The config's licence policy for this TV (`ConfigPolicy.licence`), `null` without one. */
  policy: PolicyLicence | null;
  /** The app's running time this install has counted, in ms (main's count). */
  counted: number;
  /**
   * A create (step 73a): the household made, or the kept one, and this TV seated in it under
   * `label` (the TV's brand and model; at most `SEAT_LABEL_MAX_BYTES` of UTF-8), in place of the check.
   */
  household?: { label: string } | null;
}

/**
 * Why the check (or the create) gave no token: no connection, the time limit, a status, 429, a
 * refusal (400, 401, 413; a create with no policy), a 409 (a create: a sixth seat, or the TV seated
 * in another household), a long answer, a bad token, or storage that can't keep the TV's key or
 * its household.
 */
export type LicenceFailure = 'network' | 'timeout' | 'status' | 'rate' | 'refused' | 'conflict' | 'too-large' | 'bad-token' | 'storage';

/** Where the state's token came from: this check, the cache, or none. */
export type LicenceTokenSource = 'fresh' | 'cached' | 'none';

export interface LicenceResult {
  status: LicenceStatus;
  token: LicenceTokenSource;
  /** Why the check gave no token (`null`: a fresh token, or no check sent without a policy). */
  failure: LicenceFailure | null;
  /** A Lablo code is kept (step 73a): this TV made or joined a household, or a restore brought its code. */
  household: boolean;
}

/** Events the licence worker pushes. */
export interface LicenceEvents extends Record<string, unknown> {
  /** The state from the cache, before the check. */
  cached: LicenceResult;
}

export interface LicenceServiceOptions {
  openDb: () => Promise<IDBDatabase>;
  transport: ByteTransport;
  /** The TV's clock and the time limit's (default the real one). */
  clock?: Clock;
  /** The device ID's master (default `deriveBackupMaster`, scrypt). */
  derive?: DeriveMaster;
  /** Default `randomBytes` (the platform's CSPRNG). */
  random?: (length: number) => Uint8Array;
  /** A new Lablo code (default `newHouseholdCode`). */
  newCode?: () => string;
  /** The household key of a code (default `deriveHouseholdKey`, scrypt). */
  deriveHousehold?: (code: string) => Promise<Uint8Array>;
}

type Answer = { failure: null; text: string } | { failure: LicenceFailure };

const ORIGIN = /^https?:\/\/[^/?#\s]+$/i;

function isPolicy(policy: unknown): policy is PolicyLicence {
  if (typeof policy !== 'object' || policy === null) return false;
  const { lockFrom, trialDays, graceDays, tokenKeys } = policy as Partial<PolicyLicence>;
  return (lockFrom === null || typeof lockFrom === 'number') && typeof trialDays === 'number' && typeof graceDays === 'number' && Array.isArray(tokenKeys);
}

/** Whether `label` is text of 1 to `SEAT_LABEL_MAX_BYTES` UTF-8 bytes. */
function isLabel(label: unknown): label is string {
  return typeof label === 'string' && label !== '' && utf8(label).length <= SEAT_LABEL_MAX_BYTES;
}

function checkRequest(request: LicenceRunRequest): void {
  const { base, platform, appVersion, appId, secret, policy, counted, household } = request;
  // (`exec` reads anything that isn't text as text, which never matches.)
  if (ORIGIN.exec(base) === null) throw new TypeError("A licence run's base is the API's http(s) origin");
  if (LICENCE_PLATFORMS.indexOf(platform) === -1) throw new TypeError("A licence run's platform is tizen, webos or browser");
  if (typeof appVersion !== 'string' || versionParts(appVersion) === null) throw new TypeError("A licence run's version is major.minor.patch");
  if (typeof appId !== 'string' || appId === '') throw new TypeError('A licence run needs the app id');
  if (secret !== null && (typeof secret !== 'string' || secret === '')) throw new TypeError("A licence run's secret is a device ID or null");
  if (policy !== null && !isPolicy(policy)) throw new TypeError("A licence run's policy is the config's, or null");
  if (typeof counted !== 'number' || !isFinite(counted) || counted < 0) throw new TypeError("A licence run's count is a time in ms");
  if (household !== undefined && household !== null && (typeof household !== 'object' || !isLabel(household.label))) throw new TypeError("A create's label is text of 1 to 160 bytes");
}

/** The kept master record's bytes, or `null` when it isn't one. */
function readLicenceMaster(record: unknown): Uint8Array | null {
  if (typeof record !== 'object' || record === null) return null;
  const { source, master } = record as Partial<LicenceMasterRecord>;
  if ((source !== 'device' && source !== 'seed') || typeof master !== 'string') return null;
  const bytes = fromBase64Url(master);
  return bytes !== null && bytes.length === 32 ? bytes : null;
}

/** The text's JSON value, `undefined` when it isn't JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * A token (`{doc, sig}`, as sent or as kept) as this TV's verified doc, or `null`: the signature
 * against `tokenKeys` before anything reads the doc, then the protocol's schema and `tvIdHash`.
 */
function readToken(value: unknown, tokenKeys: readonly string[], keys: LicenceKeys): LicenceTokenDoc | null {
  const token = licenceTokenResponseSchema.safeParse(value);
  if (!token.success || !verifyLicenceToken(token.data, tokenKeys)) return null;
  const doc = licenceTokenDocSchema.safeParse(parseJson(token.data.doc));
  return doc.success && doc.data.tvIdHash === keys.tvIdHash ? doc.data : null;
}

/** The kept first start, or `null`. */
function readFirst(value: unknown): number | null {
  return typeof value === 'number' && isFinite(value) ? value : null;
}

export class LicenceService {
  private readonly clock: Clock;
  private readonly derive: DeriveMaster;
  private readonly random: (length: number) => Uint8Array;
  private readonly newCode: () => string;
  private readonly deriveHousehold: (code: string) => Promise<Uint8Array>;

  constructor(private readonly options: LicenceServiceOptions) {
    this.clock = options.clock ?? REAL_CLOCK;
    this.derive = options.derive ?? deriveBackupMaster;
    this.random = options.random ?? randomBytes;
    this.newCode = options.newCode ?? newHouseholdCode;
    this.deriveHousehold = options.deriveHousehold ?? ((code) => deriveHouseholdKey(code));
  }

  /** The kept Lablo code (step 73a), or `null`: licence.js shows it. */
  async code(): Promise<string | null> {
    const db = await this.options.openDb();
    try {
      const kept = readHousehold(await kvValue(db, LICENCE_HOUSEHOLD_KEY));
      return kept === null ? null : kept.code;
    } finally {
      db.close();
    }
  }

  /** One run; see the module's comment. */
  async run(request: LicenceRunRequest, onCached?: (result: LicenceResult) => void): Promise<LicenceResult> {
    checkRequest(request);
    const db = await this.options.openDb();
    try {
      const kept = readLicenceClock(await kvValue(db, LICENCE_CLOCK_KEY));
      let clock = advanceClock(kept, request.counted, null);
      const keptFirst = readFirst(await kvValue(db, LICENCE_FIRST_KEY));
      const first = keptFirst !== null ? keptFirst : trustedNow(clock, this.clock.now());
      const policy = request.policy;
      const create = request.household !== undefined && request.household !== null;
      let token: LicenceTokenDoc | null = null;
      let source: LicenceTokenSource = 'none';
      let failure: LicenceFailure | null = null;
      let fresh: unknown = null;
      let household = readHousehold(await kvValue(db, LICENCE_HOUSEHOLD_KEY)) !== null;
      if (policy !== null) {
        const keys = await this.keys(db, request);
        if (keys !== null) {
          token = readToken(await kvValue(db, LICENCE_TOKEN_KEY), policy.tokenKeys, keys);
          if (token !== null) source = 'cached';
        }
        if (onCached) onCached(this.result(policy, token, first, clock, source, null, household));
        // A create keeps its household first: a code that can't be kept is never sent.
        const made = keys !== null && create ? await this.household(db) : null;
        if (made !== null) household = true;
        if (keys === null || (create && made === null)) {
          failure = 'storage';
        } else {
          const answer = made !== null ? await this.create(request, keys, made, request.household!.label) : await this.check(request, keys);
          if (answer.failure !== null) {
            failure = answer.failure;
          } else {
            const value = parseJson(answer.text);
            const doc = readToken(value, policy.tokenKeys, keys);
            if (doc === null || (token !== null && doc.serverNow < token.serverNow)) {
              failure = 'bad-token';
            } else {
              token = doc;
              source = 'fresh';
              fresh = value;
              clock = advanceClock(clock, request.counted, doc.serverNow);
            }
          }
        }
      } else {
        if (onCached) onCached(this.result(null, null, first, clock, source, null, household));
        // No key could verify the create's token.
        if (create) failure = 'refused';
      }
      await this.keep(db, clock, keptFirst === null ? first : null, fresh);
      return this.result(policy, token, first, clock, source, failure, household);
    } finally {
      db.close();
    }
  }

  private result(policy: PolicyLicence | null, token: LicenceTokenDoc | null, first: number, clock: LicenceClock, source: LicenceTokenSource, failure: LicenceFailure | null, household: boolean): LicenceResult {
    return { status: licenceStatus({ policy, token, first, now: trustedNow(clock, this.clock.now()) }), token: source, failure, household };
  }

  /**
   * The household to create (step 73a): the kept code and key, a kept code's key derived, or a new
   * code; kept before the create is sent. `null` when it can't be kept.
   */
  private async household(db: IDBDatabase): Promise<{ code: string; key: Uint8Array } | null> {
    const kept = readHousehold(await kvValue(db, LICENCE_HOUSEHOLD_KEY));
    if (kept !== null && kept.key !== null) return { code: kept.code, key: kept.key };
    const code = kept !== null ? kept.code : this.newCode();
    const key = await this.deriveHousehold(code);
    const record: HouseholdRecord = { code, key: toBase64Url(key) };
    try {
      await transact(db, STORE.kv, 'readwrite', (tx) => {
        tx.objectStore(STORE.kv).put(record, LICENCE_HOUSEHOLD_KEY);
      });
    } catch {
      return null;
    }
    return { code, key };
  }

  /** The TV's licence keys from the kept master, or one chosen and kept now; `null` when it can't be kept. */
  private async keys(db: IDBDatabase, request: LicenceRunRequest): Promise<LicenceKeys | null> {
    const kept = readLicenceMaster(await kvValue(db, LICENCE_MASTER_KEY));
    if (kept !== null) return licenceKeys(kept);
    let record: LicenceMasterRecord;
    if (request.secret !== null) {
      const check = secretCheck(request.platform, request.appId, request.secret);
      const backup = readMasterRecord(await kvValue(db, BACKUP_MASTER_KEY), check);
      const master = backup !== null ? backup : await this.derive(request.secret, request.platform, request.appId);
      record = { source: 'device', master: toBase64Url(master) };
    } else {
      record = { source: 'seed', master: toBase64Url(this.random(32)) };
    }
    try {
      await transact(db, STORE.kv, 'readwrite', (tx) => {
        tx.objectStore(STORE.kv).put(record, LICENCE_MASTER_KEY);
      });
    } catch {
      return null;
    }
    return licenceKeys(fromBase64Url(record.master)!);
  }

  /** Keeps the clock, the first start (when new) and a fresh token: best effort, the next run tries again. */
  private async keep(db: IDBDatabase, clock: LicenceClock, first: number | null, token: unknown): Promise<void> {
    try {
      await transact(db, STORE.kv, 'readwrite', (tx) => {
        const kv = tx.objectStore(STORE.kv);
        kv.put(clock, LICENCE_CLOCK_KEY);
        if (first !== null) kv.put(first, LICENCE_FIRST_KEY);
        if (token !== null) kv.put(token, LICENCE_TOKEN_KEY);
      });
    } catch {
      // The state answered stands; the next run counts from what was kept.
    }
  }

  /** The check's four fields, as JSON without its closing brace (base64url, an enum and a version need no escaping). */
  private fields(request: LicenceRunRequest, keys: LicenceKeys): string {
    return '{"tvId":"' + keys.tvId + '","secret":"' + keys.secret + '","platform":"' + request.platform + '","appVersion":"' + request.appVersion + '"';
  }

  private check(request: LicenceRunRequest, keys: LicenceKeys): Promise<Answer> {
    return this.post(request.base + '/v1/licence/check', this.fields(request, keys) + '}');
  }

  /** The create (step 73a): the check's fields, the household's id and auth, and the label sealed under its label key. */
  private create(request: LicenceRunRequest, keys: LicenceKeys, made: { code: string; key: Uint8Array }, label: string): Promise<Answer> {
    const household = householdKeys(made.key);
    const sealed = sealSeatLabel(label, household.labelKey);
    const body = this.fields(request, keys) + ',"householdId":"' + household.householdId + '","auth":"' + household.auth + '","label":{"nonce":"' + sealed.nonce + '","ct":"' + sealed.ct + '"}}';
    return this.post(request.base + '/v1/licence/household', body);
  }

  /** The answer text within `LICENCE_TIMEOUT_MS` (Chromium 53 can't abort a fetch: a late answer is cancelled when it comes). */
  private post(url: string, body: string): Promise<Answer> {
    return new Promise<Answer>((resolve) => {
      let settled = false;
      let response: ByteResponse | null = null;
      void this.clock.sleep(LICENCE_TIMEOUT_MS).then(() => {
        if (settled) return;
        settled = true;
        if (response !== null) response.cancel();
        resolve({ failure: 'timeout' });
      });
      void this.exchange(url, body, (opened) => {
        response = opened;
        if (settled) opened.cancel();
      }).then((answer) => {
        // After the time limit this changes nothing: the promise has settled.
        settled = true;
        resolve(answer);
      });
    });
  }

  private async exchange(url: string, body: string, opened: (response: ByteResponse) => void): Promise<Answer> {
    let response: ByteResponse;
    try {
      response = await this.options.transport.get(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    } catch {
      return { failure: 'network' };
    }
    opened(response);
    const status = response.status;
    if (status !== 200) {
      response.cancel();
      return { failure: status === 429 ? 'rate' : status === 409 ? 'conflict' : status === 400 || status === 401 || status === 413 ? 'refused' : 'status' };
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const chunk = await response.read();
        if (chunk === null) break;
        length += chunk.length;
        if (length > LICENCE_ANSWER_MAX_BYTES) {
          response.cancel();
          return { failure: 'too-large' };
        }
        chunks.push(chunk);
      }
    } catch {
      return { failure: 'network' };
    }
    const bytes = new Uint8Array(length);
    let at = 0;
    for (let i = 0; i < chunks.length; i++) {
      bytes.set(chunks[i]!, at);
      at += chunks[i]!.length;
    }
    return { failure: null, text: new TextDecoder('utf-8').decode(bytes) };
  }
}

/** A `kv` value, or `undefined` when it can't be read (a broken record counts as none). */
async function kvValue(db: IDBDatabase, key: string): Promise<unknown> {
  try {
    return await getValue<unknown>(db, STORE.kv, key);
  } catch {
    return undefined;
  }
}

/** The licence worker's RPC methods (licence.worker.ts): `run`, with the cached state as the `cached` event first; `code` (step 73a). */
export function licenceHandlers(options: LicenceServiceOptions) {
  const service = new LicenceService(options);
  return {
    run: (request: LicenceRunRequest, ctx: RpcContext): Promise<LicenceResult> => service.run(request, (cached) => ctx.emit('cached', cached)),
    code: (): Promise<string | null> => service.code(),
  };
}
