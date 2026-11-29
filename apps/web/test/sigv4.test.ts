import { describe, expect, it } from 'vitest';
import { amzDate, encodeUri, presign, sha256Hex, signHeaders, type SigV4Key } from '../src/server/sigv4';

/**
 * AWS Signature Version 4 for R2's S3 API (RELAY step 65a), checked against botocore 1.43.85, the
 * AWS SDK's own signer (`python apps/web/test/sigv4-vectors.py` printed every value below). The
 * credentials are made up.
 */
const KEY: SigV4Key = { accessKeyId: 'lablo-test-access', secretAccessKey: 'lablo-test-secret-not-a-real-one', region: 'auto', service: 's3' };
const ORIGIN = 'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com';
const AT = 1_795_955_696_000; // 2026-11-29T12:34:56Z
const PAIR = 'pair/kkkkkkkkkkkkkkkkkkkkkg/Ab-_Ab-_Ab-_Ab-_Ab-_AA';
const hex = (text: string): Uint8Array => Uint8Array.from(text.match(/../g) ?? [], (pair) => parseInt(pair, 16));

describe('header-signed requests (put, get, delete)', () => {
  it.each([
    {
      method: 'PUT',
      key: 'backup/Ab-_09',
      body: '000102faff6c61626c6f',
      sha256: '6aaf0353095f9f569e2e82ce5c529ca8f61a2ee5cc8c29f55a80d5ece2de0b78',
      signature: 'f5d55c0e3e0cb68ec47048e11579b7c5ea96eae24daca8ad49edf3ce805a9c4b',
    },
    {
      method: 'GET',
      key: 'backup/Ab-_09',
      body: '',
      sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      signature: '273c0f9c35143cc45b49069ed57e7384bdae5ef4f6fb372e3be95a36e3d0ee5e',
    },
    {
      method: 'DELETE',
      key: PAIR,
      body: '',
      sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      signature: '3e311c750ed9034e81928f62a8f39233328493f94f0604b6142b1fc1f1ed6ff6',
    },
  ])('$method $key matches botocore', ({ method, key, body, sha256, signature }) => {
    expect(signHeaders({ method, origin: ORIGIN, path: `/lablo-test/${key}` }, hex(body), AT, KEY)).toStrictEqual({
      'x-amz-date': '20261129T123456Z',
      'x-amz-content-sha256': sha256,
      authorization: `AWS4-HMAC-SHA256 Credential=lablo-test-access/20261129/auto/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=${signature}`,
    });
  });

  it('signs the second the request is made in (the milliseconds are dropped)', () => {
    const request = { method: 'GET', origin: ORIGIN, path: '/lablo-test/backup/Ab-_09' };
    expect(signHeaders(request, new Uint8Array(0), AT + 999, KEY)).toStrictEqual(signHeaders(request, new Uint8Array(0), AT, KEY));
    expect(signHeaders(request, new Uint8Array(0), AT + 1000, KEY).authorization).not.toBe(signHeaders(request, new Uint8Array(0), AT, KEY).authorization);
  });

  it('signs the host with its port, as fetch sends it', () => {
    const request = (origin: string) => ({ method: 'GET', origin, path: '/b/backup/x' });
    const a = signHeaders(request('http://127.0.0.1:54330'), new Uint8Array(0), AT, KEY).authorization;
    const b = signHeaders(request('http://127.0.0.1:54331'), new Uint8Array(0), AT, KEY).authorization;
    expect(a).not.toBe(b);
  });
});

describe('presigned URLs', () => {
  const query = (signedHeaders: string, expires: number, signature: string): string =>
    `X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=lablo-test-access%2F20261129%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261129T123456Z&X-Amz-Expires=${expires}&X-Amz-SignedHeaders=${signedHeaders}&X-Amz-Signature=${signature}`;

  it('a PUT of exactly 1,234 bytes, for 10 minutes, matches botocore', () => {
    expect(presign({ method: 'PUT', origin: ORIGIN, path: `/lablo-test/${PAIR}` }, AT, 600, KEY, { 'content-length': '1234' })).toBe(
      `${ORIGIN}/lablo-test/${PAIR}?${query('content-length%3Bhost', 600, '2f6503f046ba6b7edcd39c289912555aa58ff616b1de9a286313031dfebfd740')}`,
    );
  });

  it('a GET for 10 minutes and for 24 hours matches botocore', () => {
    expect(presign({ method: 'GET', origin: ORIGIN, path: `/lablo-test/${PAIR}` }, AT, 600, KEY)).toBe(
      `${ORIGIN}/lablo-test/${PAIR}?${query('host', 600, '99a9da806be06c9d6418a5bf60b0c37292ded70488b1ce355eaad6fad7bfc401')}`,
    );
    expect(presign({ method: 'GET', origin: ORIGIN, path: '/lablo-test/backup/x' }, AT, 86_400, KEY)).toBe(
      `${ORIGIN}/lablo-test/backup/x?${query('host', 86400, 'a01ac2c6aec74b0d62d89f51a76541e66c873916358b318c9810ae8060485c07')}`,
    );
  });

  it('signs a header by its lower-case name and its trimmed value, as botocore does', () => {
    const request = { method: 'PUT', origin: ORIGIN, path: `/lablo-test/${PAIR}` };
    const expected = presign(request, AT, 600, KEY, { 'content-length': '1234' });
    expect(presign(request, AT, 600, KEY, { 'Content-Length': '1234' })).toBe(expected);
    expect(presign(request, AT, 600, KEY, { 'content-length': ' 1234 ' })).toBe(expected);
    expect(presign(request, AT, 600, KEY, { 'content-length': '1235' })).not.toBe(expected);
  });

  it('lives 1 s to 7 days, in whole seconds', () => {
    const request = { method: 'GET', origin: ORIGIN, path: '/lablo-test/backup/x' };
    for (const expires of [0, -1, 1.5, 604_801, Number.NaN]) expect(() => presign(request, AT, expires, KEY)).toThrow(RangeError);
    expect(presign(request, AT, 1, KEY)).toContain('X-Amz-Expires=1&');
    expect(presign(request, AT, 604_800, KEY)).toContain('X-Amz-Expires=604800&');
  });
});

describe('the pieces', () => {
  it('formats the time as SigV4 does, in UTC', () => {
    expect(amzDate(AT)).toBe('20261129T123456Z');
    expect(amzDate(Date.UTC(2027, 0, 2, 3, 4, 5, 678))).toBe('20270102T030405Z');
  });

  it('hashes bytes as lower-case hex SHA-256', () => {
    expect(sha256Hex(new Uint8Array(0))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('encodes as S3 does: unreserved characters kept, the rest as upper-case UTF-8 escapes, slashes kept only in a path', () => {
    expect(encodeUri('AZaz09-_.~', false)).toBe('AZaz09-_.~');
    expect(encodeUri('a b+c=d&e/f', false)).toBe('a%20b%2Bc%3Dd%26e%2Ff');
    expect(encodeUri('/bucket/a b/c', true)).toBe('/bucket/a%20b/c');
    expect(encodeUri("!*'()", false)).toBe('%21%2A%27%28%29');
    expect(encodeUri('é☃', false)).toBe('%C3%A9%E2%98%83');
    expect(encodeUri(String.fromCharCode(9, 10), false)).toBe('%09%0A');
  });
});
