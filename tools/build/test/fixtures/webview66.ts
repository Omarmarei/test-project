// Build fixture (RELAY step 101a): what Android's Chromium 66 target keeps native (Promise, finally,
// URL, URLSearchParams) beside what core-js still fills there (Object.fromEntries, Chromium 73).
async function run(): Promise<string> {
  let settled = 'no';
  await Promise.resolve(1).finally(() => {
    settled = 'yes';
  });
  const url = new URL('https://example.invalid/list?a=1&b=2');
  const params = new URLSearchParams(url.search);
  const pairs = Object.fromEntries([['a', params.get('a') ?? '']]) as Record<string, string>;
  return [settled, url.host, pairs.a].join('|');
}

(globalThis as unknown as { fixture: unknown }).fixture = { run };

// A module, so Babel writes its polyfills as imports (a script would get `require` calls).
export {};
