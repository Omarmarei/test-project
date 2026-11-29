import { describe, expect, it } from 'vitest';
import { serviceRequest, ServiceError } from '../src/server/service-request';

/**
 * The adapters' one way out (RELAY step 65a): a request to any origin but the adapter's own is
 * refused before `fetch` is called, whatever URL reached it.
 */
describe('serviceRequest', () => {
  it("refuses a URL off the adapter's origin without calling fetch", async () => {
    const calls: string[] = [];
    const send = ((input: RequestInfo | URL) => {
      calls.push(String(input));
      return Promise.resolve(new Response(null));
    }) as typeof fetch;
    const origin = 'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com';
    for (const url of ['https://provider.example/get.php', `${origin}.evil.example/x`, 'http://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/x', `${origin}:8443/x`]) {
      const error: unknown = await serviceRequest('R2', send, origin, url, {}, 1000).catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(ServiceError);
      expect((error as ServiceError).code).toBe('R2_OTHER_ORIGIN');
    }
    expect(calls).toStrictEqual([]);
    await serviceRequest('UPSTASH', send, origin, `${origin}/bucket/key`, {}, 1000);
    expect(calls).toStrictEqual([`${origin}/bucket/key`]);
  });
});
