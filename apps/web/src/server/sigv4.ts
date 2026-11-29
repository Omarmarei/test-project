/**
 * AWS Signature Version 4, as R2's S3 API takes it (RELAY step 65a): header-signed requests for
 * the server's own reads and writes, and presigned URLs for the phone's upload and the TV's
 * download. Pure: it signs, and never sends anything (r2-blob-store.ts does).
 *
 * By hand on node:crypto rather than an SDK: the AWS SDK and its kin make requests of their own,
 * which the outbound-network lint couldn't see. Checked against botocore, the AWS SDK's signer
 * (apps/web/test/sigv4.test.ts, vectors from apps/web/test/sigv4-vectors.py). S3's rules: the
 * path is encoded once and never normalised, and a presigned URL's payload is `UNSIGNED-PAYLOAD`.
 */
import { createHash, createHmac } from 'node:crypto';

export interface SigV4Key {
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  /** `auto` for R2. */
  readonly region: string;
  /** `s3`. */
  readonly service: string;
}

/** What is signed about a request: its method, its origin (the host header, with any port) and its path, not yet encoded. */
export interface SigV4Request {
  readonly method: string;
  readonly origin: string;
  readonly path: string;
}

const ALGORITHM = 'AWS4-HMAC-SHA256';
const UNSIGNED_PAYLOAD = 'UNSIGNED-PAYLOAD';
/** S3's longest presigned URL: 7 days. */
const MAX_EXPIRES_S = 604_800;

/** `20261129T123456Z`: the second `ms` falls in, in UTC. */
export function amzDate(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function sha256Hex(data: Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/** RFC 3986 as SigV4 wants it: unreserved characters as they are, the rest as upper-case UTF-8 escapes; `/` kept in a path. */
export function encodeUri(value: string, path: boolean): string {
  let out = '';
  for (const byte of new TextEncoder().encode(value)) {
    const char = String.fromCharCode(byte);
    out += /[A-Za-z0-9\-_.~]/.test(char) || (path && char === '/') ? char : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

/** The canonical request's hash, signed under the day's key: the signature's hex. */
function signature(key: SigV4Key, stamp: string, canonicalRequest: string): string {
  const day = stamp.slice(0, 8);
  const scope = `${day}/${key.region}/${key.service}/aws4_request`;
  const toSign = `${ALGORITHM}\n${stamp}\n${scope}\n${sha256Hex(canonicalRequest)}`;
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${key.secretAccessKey}`, day), key.region), key.service), 'aws4_request');
  return createHmac('sha256', signingKey).update(toSign).digest('hex');
}

function credential(key: SigV4Key, stamp: string): string {
  return `${key.accessKeyId}/${stamp.slice(0, 8)}/${key.region}/${key.service}/aws4_request`;
}

/** The headers lower-cased and sorted: the canonical block (each line ending in a newline) and the signed list. */
function canonicalHeaders(headers: Readonly<Record<string, string>>): { block: string; names: string } {
  const entries = Object.entries(headers)
    .map(([name, value]) => [name.toLowerCase(), value.trim().replace(/\s+/g, ' ')] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return { block: entries.map(([name, value]) => `${name}:${value}\n`).join(''), names: entries.map(([name]) => name).join(';') };
}

/** The headers that sign a request with a body (empty for a GET or a DELETE): send them as they are. */
export function signHeaders(request: SigV4Request, body: Uint8Array, at: number, key: SigV4Key): Record<'x-amz-date' | 'x-amz-content-sha256' | 'authorization', string> {
  const stamp = amzDate(at);
  const payload = sha256Hex(body);
  const { block, names } = canonicalHeaders({ host: new URL(request.origin).host, 'x-amz-content-sha256': payload, 'x-amz-date': stamp });
  const canonical = `${request.method}\n${encodeUri(request.path, true)}\n\n${block}\n${names}\n${payload}`;
  return {
    'x-amz-date': stamp,
    'x-amz-content-sha256': payload,
    authorization: `${ALGORITHM} Credential=${credential(key, stamp)}, SignedHeaders=${names}, Signature=${signature(key, stamp, canonical)}`,
  };
}

/**
 * A presigned URL: whoever holds it may make this one request for `expiresSeconds` from the second
 * `at` falls in. `headers` are signed too (the request must carry them as they are: a PUT's
 * `content-length` holds it to one size).
 */
export function presign(request: SigV4Request, at: number, expiresSeconds: number, key: SigV4Key, headers: Readonly<Record<string, string>> = {}): string {
  if (!Number.isInteger(expiresSeconds) || expiresSeconds < 1 || expiresSeconds > MAX_EXPIRES_S) throw new RangeError('a presigned URL lives 1 s to 7 days');
  const stamp = amzDate(at);
  const { block, names } = canonicalHeaders({ ...headers, host: new URL(request.origin).host });
  // In SigV4's order already: sorted by name.
  const query = [
    ['X-Amz-Algorithm', ALGORITHM],
    ['X-Amz-Credential', credential(key, stamp)],
    ['X-Amz-Date', stamp],
    ['X-Amz-Expires', String(expiresSeconds)],
    ['X-Amz-SignedHeaders', names],
  ]
    .map(([name, value]) => `${encodeUri(name!, false)}=${encodeUri(value!, false)}`)
    .join('&');
  const path = encodeUri(request.path, true);
  const canonical = `${request.method}\n${path}\n${query}\n${block}\n${names}\n${UNSIGNED_PAYLOAD}`;
  return `${request.origin}${path}?${query}&X-Amz-Signature=${signature(key, stamp, canonical)}`;
}
