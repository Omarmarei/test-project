import { NextRequest } from 'next/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { readAdminEnv } from '../src/server/env';
import type { GateDeps } from '../src/server/gate';
import { ADMIN_HEADERS } from '../src/server/headers';
import { liveGate, proxyWith } from '../src/server/proxy-handler';
import type { TestTeam } from './access-token';
import { EMAIL, goodClaims, newTeam, signToken } from './access-token';
import { GOOD_ENV } from './good-env';

const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);

let team: TestTeam;
let logs: string[];

beforeAll(async () => {
  team = await newTeam();
});

function deps(env: Record<string, string>, dev = false): () => GateDeps {
  logs = [];
  const read = readAdminEnv(env, true);
  return () => ({ env: read, keyFor: read.ok ? async (kid) => (kid === team.kid ? team.publicKey : null) : null, now: () => NOW, dev, log: (line) => logs.push(line) });
}


const request = (path: string, headers: Record<string, string> = {}) => new NextRequest(new URL(path, 'https://joudy.lablo.test'), { headers });

/** The CSP's directives by name. */
function csp(response: Response): Map<string, string> {
  const value = response.headers.get('content-security-policy') ?? '';
  return new Map(value.split(';').map((part) => part.trim().split(/\s+/)).map(([name, ...rest]) => [name ?? '', rest.join(' ')]));
}

function expectAdminHeaders(response: Response): void {
  for (const [name, value] of Object.entries(ADMIN_HEADERS)) expect(response.headers.get(name), name).toBe(value);
  const directives = csp(response);
  expect(directives.get('default-src')).toBe("'none'");
  expect(directives.get('frame-ancestors')).toBe("'none'");
  expect(directives.get('base-uri')).toBe("'none'");
  expect(directives.get('object-src')).toBe("'none'");
  expect(directives.get('script-src')).toMatch(/^'nonce-[A-Za-z0-9+/]{22}==' 'strict-dynamic'$/);
}

describe('the proxy (RELAY step 94a1)', () => {
  it('answers 403 to a request with no Access token: a page, a static file, a POST, the bare vercel.app host', async () => {
    const proxy = proxyWith(deps(GOOD_ENV));
    for (const req of [request('/'), request('/_next/static/chunks/main.js'), request('/setup'), new NextRequest('https://lablo-admin.vercel.app/', { method: 'POST' })]) {
      const response = await proxy(req);
      expect(response.status, req.url).toBe(403);
      expect(await response.text()).toBe('Forbidden\n');
      expectAdminHeaders(response);
    }
    expect(logs).toEqual(Array(4).fill('admin gate 403 missing'));
  });

  it('answers 403 to a token that fails a check, and logs only the reason word', async () => {
    const proxy = proxyWith(deps(GOOD_ENV));
    const token = await signToken(team, goodClaims(NOW, { email: 'someone@else.test' }));
    const response = await proxy(request('/', { 'cf-access-jwt-assertion': token }));
    expect(response.status).toBe(403);
    expect(await response.text()).toBe('Forbidden\n');
    expect(logs).toEqual(['admin gate 403 email']);
  });

  it('answers 503 to everything while the env is wrong, even with a good token', async () => {
    const proxy = proxyWith(deps({ ...GOOD_ENV, LABLO_LICENCE_KEY: 'x' }));
    const token = await signToken(team, goodClaims(NOW));
    const response = await proxy(request('/', { 'cf-access-jwt-assertion': token }));
    expect(response.status).toBe(503);
    expect(await response.text()).toBe('The admin panel is not set up.\n');
    expectAdminHeaders(response);
    expect(logs).toEqual(['admin gate 503 env']);
  });

  it("lets Omar's token through with the headers, a fresh nonce each time, and the app's own request headers replaced", async () => {
    const proxy = proxyWith(deps(GOOD_ENV));
    const token = await signToken(team, goodClaims(NOW));
    const forged = { 'cf-access-jwt-assertion': token, 'x-nonce': 'forged', 'x-admin-email': 'someone@else.test' };
    const first = await proxy(request('/', forged));
    const second = await proxy(request('/', forged));
    for (const response of [first, second]) {
      expect(response.status).toBe(200);
      expect(response.headers.get('x-middleware-next')).toBe('1');
      expectAdminHeaders(response);
      // What the page will read (NextResponse.next's request headers).
      expect(response.headers.get('x-middleware-request-x-admin-email')).toBe(EMAIL);
      const nonce = response.headers.get('x-middleware-request-x-nonce');
      expect(nonce).not.toBe('forged');
      expect(csp(response).get('script-src')).toBe(`'nonce-${nonce}' 'strict-dynamic'`);
      expect(response.headers.get('x-middleware-request-content-security-policy')).toBe(response.headers.get('content-security-policy'));
    }
    expect(first.headers.get('x-middleware-request-x-nonce')).not.toBe(second.headers.get('x-middleware-request-x-nonce'));
    expect(logs).toEqual([]);
  });

  it("adds 'unsafe-eval' to the scripts only in development", async () => {
    const token = await signToken(team, goodClaims(NOW));
    const dev = await proxyWith(deps(GOOD_ENV, true))(request('/', { 'cf-access-jwt-assertion': token }));
    expect(csp(dev).get('script-src')).toMatch(/'strict-dynamic' 'unsafe-eval'$/);
  });

  it("builds its live dependencies once from the process's env: 503 with nothing set", async () => {
    const proxy = proxyWith(liveGate({ VERCEL: '1' }, () => undefined));
    expect((await proxy(request('/'))).status).toBe(503);
  });

  it('logs a wrong env once, by the names of its problems and never a value (leg 489: Vercel answered 503 with no clue)', async () => {
    const lines: string[] = [];
    // The owner's login pasted as DATABASE_URL, and a TOTP key with a space after it.
    const env = { ...GOOD_ENV, VERCEL: '1', DATABASE_URL: 'postgresql://neondb_owner:hunter2-secret@ep-main-1234-pooler.eu-central-1.aws.neon.example/neondb', LABLO_ADMIN_TOTP_KEY: `${'ab'.repeat(32)} ` };
    const proxy = proxyWith(liveGate(env, (line) => lines.push(line)));
    expect((await proxy(request('/'))).status).toBe(503);
    expect((await proxy(request('/login'))).status).toBe(503);
    const envLines = lines.filter((line) => line.startsWith('admin env: '));
    expect(envLines).toEqual(['admin env: DATABASE_URL must log in as lablo_admin; LABLO_ADMIN_TOTP_KEY is not 64 hex characters']);
    expect(lines.join('\n')).not.toMatch(/hunter2|neondb_owner|abab/);
    // A good env logs nothing at start.
    const quiet: string[] = [];
    proxyWith(liveGate({ ...GOOD_ENV, VERCEL: '1' }, (line) => quiet.push(line)));
    expect(quiet).toEqual([]);
  });
});
