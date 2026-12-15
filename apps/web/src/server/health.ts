/**
 * `GET /v1/health`: is the backend up, and do its database (RELAY step 29a), its blob store and
 * its rate limiter (step 65b) answer? The answer never says why something is down (no message,
 * no host): only up or down for each.
 */

/** Whatever answers a trivial request: the database, the blob store, the limiter, or a fake in the tests. */
export interface HealthProbe {
  ping(): Promise<void>;
}

export type Status = 'up' | 'down';

export interface ServicesStatus {
  blobs: Status;
  limiter: Status;
}

export interface HealthBody extends ServicesStatus {
  ok: boolean;
  db: Status;
}

/** How long each one has to answer before the check says it is down. */
export const HEALTH_TIMEOUT_MS = 2000;

/**
 * How long one instance reuses its answers. The route is public, and each check is a paid R2 read,
 * an Upstash command and a database query: this bounds them to one each per instance every 10 s,
 * whoever asks (the database's too since step 98d1).
 */
export const SERVICES_CHECK_REUSE_MS = 10_000;

function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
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

/** Up when `probe` answers within the time, else down; the log gets what is down and the error's kind. */
export async function check(what: string, probe: () => HealthProbe, timeoutMs = HEALTH_TIMEOUT_MS): Promise<Status> {
  try {
    // Inside the try: building the probe throws when DATABASE_URL is missing, or when the services refuse (Vercel without their env).
    await within(probe().ping(), timeoutMs);
    return 'up';
  } catch (error) {
    // Only the error's kind reaches the log: a driver's message can name the host.
    console.error(`health: ${what} is down (${errorKind(error)})`);
    return 'down';
  }
}

export interface ServicesCheckOptions {
  /** How long an answer is reused after it came (default `SERVICES_CHECK_REUSE_MS`). */
  readonly reuseMs?: number;
  readonly now?: () => number;
  /** Each ping's time (default `HEALTH_TIMEOUT_MS`). */
  readonly timeoutMs?: number;
}

/** `ask`'s answer, reused for `reuseMs` after it came; callers during an ask share it. `ask` never rejects. */
function reused<T>(ask: () => Promise<T>, options: ServicesCheckOptions): () => Promise<T> {
  const reuseMs = options.reuseMs ?? SERVICES_CHECK_REUSE_MS;
  const now = options.now ?? Date.now;
  let last: Promise<T> | null = null;
  let cameAt: number | null = null;
  return () => {
    if (last !== null && (cameAt === null || now() - cameAt < reuseMs)) return last;
    const mine = ask().then((answer) => {
      if (last === mine) cameAt = now();
      return answer;
    });
    last = mine;
    cameAt = null;
    return mine;
  };
}

/** The blob store's and the limiter's status, both pinged at once, the answer reused (`reused`). */
export function servicesCheck(services: () => { readonly blobs: HealthProbe; readonly limiter: HealthProbe }, options: ServicesCheckOptions = {}): () => Promise<ServicesStatus> {
  return reused(async () => {
    const [blobs, limiter] = await Promise.all([
      check('the blob store', () => services().blobs, options.timeoutMs),
      check('the rate limiter', () => services().limiter, options.timeoutMs),
    ]);
    return { blobs, limiter };
  }, options);
}

/** The database's status, the answer reused the same way (step 98d1). */
export function databaseCheck(probe: () => HealthProbe, options: ServicesCheckOptions = {}): () => Promise<Status> {
  return reused(() => check('the database', probe, options.timeoutMs), options);
}

export interface HealthChecks {
  readonly db: () => Promise<Status>;
  readonly services: () => Promise<ServicesStatus>;
}

/** The health answer: 200 when everything is up, 503 otherwise. Never cached. */
export async function health(checks: HealthChecks): Promise<Response> {
  const [db, { blobs, limiter }] = await Promise.all([checks.db(), checks.services()]);
  const ok = db === 'up' && blobs === 'up' && limiter === 'up';
  const body: HealthBody = { ok, db, blobs, limiter };
  return Response.json(body, { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } });
}

/** A Node error's code (ECONNREFUSED), or its class name. */
export function errorKind(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && /^[A-Z0-9_]{1,40}$/.test(code)) return code;
    const name = (error as { name?: unknown }).name;
    if (typeof name === 'string' && /^[A-Za-z]{1,40}$/.test(name)) return name;
  }
  return 'unknown';
}
