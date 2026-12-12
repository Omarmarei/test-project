import path from 'node:path';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Proves the admin panel's outbound rule in eslint.config.js (RELAY step 94a1, decision 21): no
 * request leaves apps/admin except Cloudflare Access's keys, from `access-keys.ts` alone. Each
 * case lints source text as if it lived at `file`.
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const ADMIN = 'apps/admin/src/server/f.ts';
const KEYS = 'apps/admin/src/server/access-keys.ts';

let eslint: ESLint;

beforeAll(() => {
  eslint = new ESLint({ cwd: ROOT });
});

async function lint(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(ROOT, file) });
  if (!result) throw new Error(`no lint result for ${file}`);
  return result.messages.map((m) => `${m.ruleId ?? 'fatal'}: ${m.message}`);
}

/** The one message a seeded line must raise: its rule, with the admin block's text. */
async function rejected(file: string, code: string): Promise<string> {
  const messages = await lint(file, code);
  expect(messages).toHaveLength(1);
  const [message] = messages as [string];
  expect(message).toContain("apps/admin makes no outbound requests except Cloudflare Access's keys");
  return message.slice(0, message.indexOf(':'));
}

describe('apps/admin makes no outbound requests (RELAY step 94a1)', () => {
  it.each([
    ["export const a = () => fetch('https://provider.example/get.php');\n", 'no-restricted-globals'],
    ['export const a = new XMLHttpRequest();\n', 'no-restricted-globals'],
    ["export const a = new WebSocket('wss://x.example');\n", 'no-restricted-globals'],
    ["export const a = new EventSource('https://x.example');\n", 'no-restricted-globals'],
    ["export const a = () => globalThis.fetch('https://x.example');\n", 'no-restricted-properties'],
  ])('rejects the global in a page or server file: %s', async (code, rule) => {
    expect(await rejected(ADMIN, code)).toBe(rule);
    expect(await rejected('apps/admin/src/app/page.tsx', code)).toBe(rule);
    expect(await rejected('apps/admin/src/proxy.ts', code)).toBe(rule);
  });

  it.each(['node:http', 'https', 'node:net', 'node:child_process', 'node:module', 'undici', 'axios', 'ws', 'resend'])('rejects importing %s', async (name) => {
    expect(await rejected(ADMIN, `import * as m from '${name}';\nexport { m };\n`)).toBe('no-restricted-imports');
  });

  it('rejects a dynamic import of a network module, and require()', async () => {
    expect(await rejected(ADMIN, "export const m = () => import('node:https');\n")).toBe('no-restricted-syntax');
    // typescript-eslint's no-require-imports fires too.
    const required = await lint(ADMIN, "export const m = require('node:fs');\n");
    expect(required.some((m) => m.startsWith('no-restricted-globals') && m.includes('No require() in apps/admin'))).toBe(true);
  });

  it("lets access-keys.ts fetch, and nothing else there", async () => {
    expect(await lint(KEYS, "export const a = () => fetch('https://lablo.cloudflareaccess.com/cdn-cgi/access/certs');\n")).toEqual([]);
    expect(await rejected(KEYS, "export const a = new WebSocket('wss://x.example');\n")).toBe('no-restricted-globals');
    expect(await rejected(KEYS, "import * as m from 'node:https';\nexport { m };\n")).toBe('no-restricted-imports');
  });

  it("leaves the admin tests free to call the app over HTTP", async () => {
    expect(await lint('apps/admin/test/f.test.ts', "export const a = () => fetch('http://127.0.0.1:3200/');\n")).toEqual([]);
  });
});
