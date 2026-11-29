/**
 * The blob store on Cloudflare R2, through its S3 API (RELAY step 65a; architecture.md §3.2).
 * Path-style requests to one origin, `https://<account>.r2.cloudflarestorage.com/<bucket>/<key>`
 * (services.ts builds it from `R2_ACCOUNT_ID`), signed with SigV4 (sigv4.ts):
 *
 * - `put`, `get` and `delete` are the server's own requests (the backup's envelope), header-signed
 *   over the body's SHA-256;
 * - `presignPut` and `presignGet` only sign: the phone PUTs the encrypted M3U file and the TV GETs
 *   it, straight from R2. A presigned PUT signs `content-length`, so R2 refuses another size.
 *
 * One of the two files the outbound-network lint lets call `fetch` (eslint.config.js
 * `FETCH_ALLOWED_RULES`): only at its own origin (service-request.ts checks each URL), never a
 * URL from a client (keys are the server's own, `isBlobKey`). The contract suite
 * (apps/web/test/contract/) runs it against an S3 server that checks signatures, and against R2
 * when its env is set.
 */
import { checkKey, checkSize, checkTtl, type BlobStore, type PresignedRequest } from './blob-store';
import { drain, originOf, serviceRequest, ServiceError } from './service-request';
import { presign, signHeaders, type SigV4Key } from './sigv4';

export interface S3Endpoint {
  /** `https://<account>.r2.cloudflarestorage.com`, or a stand-in's `http://127.0.0.1:<port>` in tests. */
  readonly origin: string;
  readonly bucket: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

export interface R2BlobStoreOptions {
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
  readonly timeoutMs?: number;
}

/** How long one of the server's own requests to R2 may take (a backup envelope is a few MB at most). */
export const R2_TIMEOUT_MS = 10_000;

/** R2's bucket names: 3 to 63 lower-case letters, digits and hyphens, a letter or digit at each end. */
export const R2_BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
/** An access key or secret: printable, no spaces, at most 256 characters. */
export const R2_KEY_PART = /^[\x21-\x7e]{1,256}$/;

/** What `ping` asks for (step 65b): a key no route writes (`health/` is nobody's prefix), so R2 answers NoSuchKey. */
export const PING_KEY = 'health/ping';

/**
 * Whether a 404 is S3's `NoSuchBucket` rather than `NoSuchKey` (both 404 at R2): a misnamed
 * bucket must fail, not look empty. Read from the error's code only; a body that doesn't arrive
 * counts as no object, as before.
 */
async function noBucket(response: Response): Promise<boolean> {
  try {
    return (await response.text()).includes('<Code>NoSuchBucket</Code>');
  } catch {
    return false;
  }
}

export class R2BlobStore implements BlobStore {
  private readonly origin: string;
  private readonly bucket: string;
  private readonly key: SigV4Key;
  private readonly send: typeof fetch;
  private readonly now: () => number;
  private readonly timeoutMs: number;

  constructor(endpoint: S3Endpoint, options: R2BlobStoreOptions = {}) {
    if (originOf(endpoint.origin) !== endpoint.origin) throw new RangeError('the endpoint is an origin');
    if (!R2_BUCKET.test(endpoint.bucket)) throw new RangeError('not a bucket name');
    if (!R2_KEY_PART.test(endpoint.accessKeyId) || !R2_KEY_PART.test(endpoint.secretAccessKey)) throw new RangeError('not an access key');
    this.origin = endpoint.origin;
    this.bucket = endpoint.bucket;
    this.key = { accessKeyId: endpoint.accessKeyId, secretAccessKey: endpoint.secretAccessKey, region: 'auto', service: 's3' };
    this.send = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
    this.timeoutMs = options.timeoutMs ?? R2_TIMEOUT_MS;
  }

  put(key: string, bytes: Uint8Array): Promise<void> {
    checkKey(key);
    return this.request('PUT', key, bytes).then(async (response) => {
      await drain(response);
      if (response.status !== 200) throw new ServiceError(`R2_HTTP_${response.status}`);
    });
  }

  get(key: string): Promise<Uint8Array | null> {
    checkKey(key);
    return this.request('GET', key).then(async (response) => {
      if (response.status === 200) return new Uint8Array(await response.arrayBuffer());
      if (response.status === 404) return this.noObject(response);
      await drain(response);
      throw new ServiceError(`R2_HTTP_${response.status}`);
    });
  }

  delete(key: string): Promise<void> {
    checkKey(key);
    return this.request('DELETE', key).then(async (response) => {
      // S3 answers 204 whether or not there was an object; a 404 for the object is as good.
      if (response.status === 404) {
        await this.noObject(response);
        return;
      }
      await drain(response);
      if (response.status !== 204 && response.status !== 200) throw new ServiceError(`R2_HTTP_${response.status}`);
    });
  }

  /**
   * Whether R2 answers and lets this key in (`GET /v1/health`, step 65b): a signed GET of
   * `PING_KEY`. A 200 or a 404 for the object is up (reachable, and the signature accepted);
   * `NoSuchBucket`, a 403 (a wrong or revoked key) and the rest reject.
   */
  ping(): Promise<void> {
    return this.request('GET', PING_KEY).then(async (response) => {
      if (response.status === 404) {
        await this.noObject(response);
        return;
      }
      await drain(response);
      if (response.status !== 200) throw new ServiceError(`R2_HTTP_${response.status}`);
    });
  }

  presignPut(key: string, size: number, ttlMs: number): Promise<PresignedRequest> {
    checkKey(key);
    checkSize(size);
    checkTtl(ttlMs);
    return Promise.resolve(this.presigned('PUT', key, ttlMs, { 'content-length': String(size) }));
  }

  presignGet(key: string, ttlMs: number): Promise<PresignedRequest> {
    checkKey(key);
    checkTtl(ttlMs);
    return Promise.resolve(this.presigned('GET', key, ttlMs));
  }

  /** A 404's meaning: null for no object; `R2_NO_BUCKET` when the bucket itself isn't there. */
  private async noObject(response: Response): Promise<null> {
    if (await noBucket(response)) throw new ServiceError('R2_NO_BUCKET');
    return null;
  }

  private path(key: string): string {
    return `/${this.bucket}/${key}`;
  }

  /** Signed in the second `now` falls in, for the ttl's whole seconds: it expires that much after the second's start. */
  private presigned(method: 'PUT' | 'GET', key: string, ttlMs: number, headers?: Readonly<Record<string, string>>): PresignedRequest {
    const at = this.now();
    const seconds = Math.floor(ttlMs / 1000);
    const url = presign({ method, origin: this.origin, path: this.path(key) }, at, seconds, this.key, headers);
    return { method, url, expiresAt: Math.floor(at / 1000) * 1000 + seconds * 1000 };
  }

  private request(method: 'PUT' | 'GET' | 'DELETE', key: string, body?: Uint8Array): Promise<Response> {
    const path = this.path(key);
    const headers = signHeaders({ method, origin: this.origin, path }, body ?? new Uint8Array(0), this.now(), this.key);
    // A Uint8Array is a fetch body; TypeScript's DOM types want it over an ArrayBuffer (as backup.ts casts).
    return serviceRequest('R2', this.send, this.origin, `${this.origin}${path}`, { method, headers, body: body as Uint8Array<ArrayBuffer> | undefined }, this.timeoutMs);
  }
}
