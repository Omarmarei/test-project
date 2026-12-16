/**
 * The blob store, the rate limiter and the rate-key secret the routes use (RELAY step 31a): one
 * of each per process, kept on `globalThis` like the database client (Next's dev reloads).
 *
 * Which ones (step 65a): R2 (r2-blob-store.ts) when the `R2_*` names are set, Upstash
 * (upstash-rate-limiter.ts) when the `UPSTASH_REDIS_REST_*` names are, the memory fakes otherwise.
 * On Vercel (`VERCEL` set) it refuses unless all of them and `LABLO_RATE_SECRET` are set: a memory
 * store can't serve more than one instance, a memory limiter limits nothing across instances, and
 * a random secret per instance would give each its own keys in the shared limiter. The routes then
 * answer 503 (each catches the throw).
 *
 * The env parsers pin the hosts: R2's is built from the account ID, Upstash's must be an https
 * origin on upstash.io. An error names the variables, never a value.
 */
import { randomBytes } from 'node:crypto';
import type { BlobStore } from './blob-store';
import { MemoryBlobStore } from './blob-store';
import { CallMeter } from './call-meter';
import { LayeredRateLimiter } from './layered-rate-limiter';
import { alertFrom } from './ntfy-alert';
import { R2_BUCKET, R2_KEY_PART, R2BlobStore, type S3Endpoint } from './r2-blob-store';
import { r2Origin } from './r2-origin';
import type { RateLimiter } from './rate-limit';
import { MemoryRateLimiter } from './rate-limit';
import { UPSTASH_TOKEN, UpstashRateLimiter, type UpstashEndpoint } from './upstash-rate-limiter';

export interface Services {
  readonly blobs: BlobStore;
  readonly limiter: RateLimiter;
  /** The secret `rateKey` hashes addresses under. */
  readonly rateSecret: string;
}

type Env = Readonly<Record<string, string | undefined>>;

export const R2_ENV = ['R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'] as const;
export const UPSTASH_ENV = ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'] as const;

/** `a`, `a and b`, `a, b and c`. */
function listed(names: readonly string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const isSet = (env: Env, name: string): boolean => env[name] !== undefined && env[name] !== '';

/** The service's values when all its names are set, null when none is; an error naming the rest when some are. */
function read<const N extends string>(env: Env, service: string, names: readonly N[]): Record<N, string> | null {
  const missing = names.filter((name) => !isSet(env, name));
  if (missing.length === names.length) return null;
  if (missing.length > 0) throw new Error(`${service} needs ${listed(missing)} too`);
  return Object.fromEntries(names.map((name) => [name, env[name]!])) as Record<N, string>;
}

/** `LABLO_RATE_SECRET` when set (at least 32 characters), else a random one for this process. */
export function rateSecretFrom(env: Env): string {
  const secret = env.LABLO_RATE_SECRET;
  if (secret === undefined || secret === '') return randomBytes(32).toString('base64url');
  if (secret.length < 32) throw new Error('LABLO_RATE_SECRET is shorter than 32 characters');
  return secret;
}

/** R2's S3 endpoint from `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`. */
export function r2ConfigFrom(env: Env): S3Endpoint | null {
  const values = read(env, 'R2', R2_ENV);
  if (values === null) return null;
  const origin = r2Origin(values.R2_ACCOUNT_ID);
  if (!R2_BUCKET.test(values.R2_BUCKET)) throw new Error('R2_BUCKET is not a bucket name (3 to 63 lower-case letters, digits and hyphens)');
  for (const name of ['R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'] as const) {
    if (!R2_KEY_PART.test(values[name])) throw new Error(`${name} holds a space or is too long`);
  }
  return {
    origin,
    bucket: values.R2_BUCKET,
    accessKeyId: values.R2_ACCESS_KEY_ID,
    secretAccessKey: values.R2_SECRET_ACCESS_KEY,
  };
}

/** Upstash's REST origin and token from `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. */
export function upstashConfigFrom(env: Env): UpstashEndpoint | null {
  const values = read(env, 'Upstash', UPSTASH_ENV);
  if (values === null) return null;
  const url = values.UPSTASH_REDIS_REST_URL;
  const origin = /^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.upstash\.io\/?$/.exec(url)?.[0].replace(/\/$/, '');
  if (origin === undefined) throw new Error('UPSTASH_REDIS_REST_URL is not an https origin on upstash.io');
  if (!UPSTASH_TOKEN.test(values.UPSTASH_REDIS_REST_TOKEN)) throw new Error('UPSTASH_REDIS_REST_TOKEN holds a space or is too long');
  return { url: origin, token: values.UPSTASH_REDIS_REST_TOKEN };
}

/** The layers in front of `shared`, with the meter that warns before a plan's limit (step 98d2). */
function meteredLimiter(shared: RateLimiter, env: Env): RateLimiter {
  return new LayeredRateLimiter(shared, { meter: new CallMeter({ limiter: shared, alert: alertFrom(env), now: Date.now }) });
}

/** The services for `env`: the real ones whose env is set, the fakes otherwise, and on Vercel only the real ones. */
export function createServices(env: Env): Services {
  const r2 = r2ConfigFrom(env);
  const upstash = upstashConfigFrom(env);
  if (isSet(env, 'VERCEL')) {
    const missing = [...(r2 === null ? R2_ENV : []), ...(upstash === null ? UPSTASH_ENV : []), ...(isSet(env, 'LABLO_RATE_SECRET') ? [] : ['LABLO_RATE_SECRET'])];
    if (missing.length > 0) throw new Error(`on Vercel the services need ${listed(missing)} (RELAY step 34)`);
  }
  return {
    // The memory store's URLs are paths on this origin (`DEV_BLOB_PATH`, RELAY step 31d1): no address to set.
    blobs: r2 === null ? new MemoryBlobStore() : new R2BlobStore(r2),
    // Each instance's own counts stand in front of the shared ones (step 98d1).
    limiter: upstash === null ? new MemoryRateLimiter() : meteredLimiter(new UpstashRateLimiter(upstash), env),
    rateSecret: rateSecretFrom(env),
  };
}

const kept = globalThis as typeof globalThis & { labloServices?: Services };

/** The process's services, made on first use. */
export function services(env: Env = process.env): Services {
  kept.labloServices ??= createServices(env);
  return kept.labloServices;
}

/** Forgets the process's services (tests). */
export function resetServices(): void {
  delete kept.labloServices;
}
