/**
 * The R2 buckets' settings as code (RELAY step 65b; docs/runbooks/web.md "Deploying"): wrangler's
 * JSON files, which `pnpm web:r2-config` writes and step 34 applies with `wrangler r2 bucket
 * lifecycle set` and `wrangler r2 bucket cors set`. Pure: no network, no files (r2-config.ts
 * writes them).
 *
 * - **The pairing bucket** (`R2_BUCKET`, private: presigned URLs only): pairing files and the
 *   contract run's leftovers go a day after upload; the backup's envelopes (`backup/`) stay. CORS
 *   lets the phone page PUT the encrypted file from its own origin, and any origin GET it (the TV
 *   is file:// or its own app's origin).
 * - **The public bucket** (behind Lablo's custom domain): the speed test file and the test stream,
 *   which any TV may GET.
 *
 * Formats (Cloudflare's docs, quoted in the runbook): the lifecycle file is "the request body of
 * the put object lifecycle configuration API"; the CORS file is the CORS API's body, `rules` of
 * `{id, allowed: {origins, methods, headers}, exposeHeaders, maxAgeSeconds}`.
 */

/** A day: pairing files outlive their session by far less. Cloudflare deletes "typically … within 24 hours" after. */
export const EXPIRE_AFTER_S = 86_400;

export interface LifecycleRule {
  readonly id: string;
  readonly enabled: boolean;
  readonly conditions: { readonly prefix: string };
  readonly deleteObjectsTransition: { readonly condition: { readonly type: 'Age'; readonly maxAge: number } };
}

export interface CorsRule {
  readonly id: string;
  readonly allowed: { readonly origins: readonly string[]; readonly methods: readonly ('GET' | 'HEAD' | 'PUT')[]; readonly headers?: readonly string[] };
  readonly exposeHeaders?: readonly string[];
  readonly maxAgeSeconds: number;
}

const expire = (id: string, prefix: string): LifecycleRule => ({
  id,
  enabled: true,
  conditions: { prefix },
  deleteObjectsTransition: { condition: { type: 'Age', maxAge: EXPIRE_AFTER_S } },
});

/** The pairing bucket's lifecycle: `pair/` and `contract/` a day after upload, nothing else. */
export function pairLifecycle(): { readonly rules: readonly LifecycleRule[] } {
  return { rules: [expire('pair-files-after-a-day', 'pair/'), expire('contract-runs-after-a-day', 'contract/')] };
}

/**
 * The pairing bucket's CORS: a PUT from the phone page's origin only (it sends a typeless Blob, so
 * no header needs allowing; the browser sets the signed `content-length`), a GET from any origin,
 * with `content-length` readable (the TV checks the encrypted length before it reads; Chromium 68
 * doesn't expose it across origins on its own).
 */
export function pairCors(pageOrigin: string): { readonly rules: readonly CorsRule[] } {
  return {
    rules: [
      { id: 'phone-upload', allowed: { origins: [pageOriginOf(pageOrigin)], methods: ['PUT'] }, maxAgeSeconds: 3600 },
      { id: 'tv-download', allowed: { origins: ['*'], methods: ['GET'] }, exposeHeaders: ['content-length'], maxAgeSeconds: 3600 },
    ],
  };
}

/** The public bucket's CORS: GET and HEAD from anyone (the desktop app's XHR to the speed file is cross-origin). */
export function publicCors(): { readonly rules: readonly CorsRule[] } {
  return { rules: [{ id: 'tv-test-files', allowed: { origins: ['*'], methods: ['GET', 'HEAD'] }, maxAgeSeconds: 86_400 }] };
}

const ORIGIN_ERROR = '--origin is the phone page’s https origin, as the browser sends it (https://<host>, lower case, no path)';

/** The page's origin exactly as a browser's `Origin` header carries it (CORS compares it whole). */
export function pageOriginOf(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(ORIGIN_ERROR);
  }
  if (parsed.protocol !== 'https:' || parsed.origin !== value) throw new Error(ORIGIN_ERROR);
  return value;
}

/** R2's bucket names (as r2-blob-store.ts takes them). */
const BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

const USAGE = 'usage: pnpm web:r2-config --origin https://<the phone page’s host> --out <dir> [--bucket <R2_BUCKET>] [--public-bucket <name>]';

export interface R2ConfigPlan {
  readonly files: readonly { readonly path: string; readonly text: string }[];
  readonly commands: readonly string[];
}

const FLAGS = ['--origin', '--out', '--bucket', '--public-bucket'] as const;
type Flag = (typeof FLAGS)[number];

/** The files `pnpm web:r2-config` writes, and the wrangler commands that apply and then list them. */
export function planR2Config(args: readonly string[]): R2ConfigPlan {
  const refuse = (problem: string): never => {
    throw new Error(`web:r2-config ${problem}\n${USAGE}`);
  };
  const given = new Map<Flag, string>();
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i]!;
    if (!(FLAGS as readonly string[]).includes(flag)) refuse(`does not know ${flag}`);
    if (given.has(flag as Flag)) refuse(`takes ${flag} once`);
    const value = args[i + 1];
    if (value === undefined) refuse(`needs a value after ${flag}`);
    given.set(flag as Flag, value!);
  }
  const missing = (['--origin', '--out'] as const).filter((flag) => !given.has(flag));
  if (missing.length > 0) refuse(`needs ${missing.join(' and ')}`);
  for (const flag of ['--bucket', '--public-bucket'] as const) {
    const name = given.get(flag);
    if (name !== undefined && !BUCKET.test(name)) refuse(`${flag} is not a bucket name`);
  }
  let origin = '';
  try {
    origin = pageOriginOf(given.get('--origin')!);
  } catch (error) {
    refuse((error as Error).message);
  }
  const out = given.get('--out')!;
  const bucket = given.get('--bucket') ?? '<R2_BUCKET>';
  const publicBucket = given.get('--public-bucket') ?? '<public bucket>';
  const file = (name: string, value: unknown) => ({ path: `${out}/${name}`, text: `${JSON.stringify(value, null, 2)}\n` });
  const files = [file('pair-lifecycle.json', pairLifecycle()), file('pair-cors.json', pairCors(origin)), file('public-cors.json', publicCors())];
  return {
    files,
    commands: [
      `npx wrangler r2 bucket lifecycle set ${bucket} --file ${files[0]!.path}`,
      `npx wrangler r2 bucket cors set ${bucket} --file ${files[1]!.path}`,
      `npx wrangler r2 bucket cors set ${publicBucket} --file ${files[2]!.path}`,
      `npx wrangler r2 bucket lifecycle list ${bucket}`,
      `npx wrangler r2 bucket cors list ${bucket}`,
      `npx wrangler r2 bucket cors list ${publicBucket}`,
    ],
  };
}
