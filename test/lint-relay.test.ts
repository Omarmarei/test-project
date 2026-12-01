import path from 'node:path';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Proves eslint.config.js's relay block (RELAY step 77a, ADR-017): apps/relay makes no outbound
 * request and logs nothing, and imports only protocol and crypto. Each case lints source text as
 * if it lived at `file`; nothing is written to disk.
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const RELAY = 'apps/relay/src/f.ts';

let eslint: ESLint;

beforeAll(() => {
  eslint = new ESLint({ cwd: ROOT });
});

async function lint(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(ROOT, file) });
  if (!result) throw new Error(`no lint result for ${file}`);
  return result.messages.map((m) => `${m.ruleId ?? 'fatal'}: ${m.message}`);
}

/** The one message a seeded line must raise: its rule, and the ADR-017 text. */
async function rejected(code: string): Promise<string> {
  const messages = await lint(RELAY, code);
  expect(messages).toHaveLength(1);
  const [message] = messages as [string];
  expect(message).toContain('ADR-017');
  return message.slice(0, message.indexOf(':'));
}

describe('apps/relay makes no outbound requests', () => {
  it.each([
    ["export const a = () => fetch('https://provider.example/get.php');\n", 'no-restricted-globals'],
    ["export const a = new WebSocket('wss://x.example');\n", 'no-restricted-globals'],
    ['export const a = new XMLHttpRequest();\n', 'no-restricted-globals'],
    ["export const a = new EventSource('https://x.example');\n", 'no-restricted-globals'],
    ["export const a = () => globalThis.fetch('https://x.example');\n", 'no-restricted-properties'],
    ['export const a = self.WebSocket;\n', 'no-restricted-properties'],
    // require() itself is refused too (no-require-imports adds a second message on a call).
    ['export const a = typeof require;\n', 'no-restricted-globals'],
  ])('rejects %s', async (code, rule) => {
    expect(await rejected(code)).toBe(rule);
  });

  it.each(['node:http', 'https', 'node:net', 'node:tls', 'undici', 'ws'])('rejects importing %s', async (name) => {
    expect(await rejected(`import * as m from '${name}';\nexport { m };\n`)).toBe('no-restricted-imports');
  });

  it('rejects a dynamic import of node:https', async () => {
    expect(await rejected("export const m = () => import('node:https');\n")).toBe('no-restricted-syntax');
  });

  it("allows what the worker uses: its socket pairs, its rooms' stubs, the Web Crypto API", async () => {
    const code = [
      'export const pair = () => new WebSocketPair();',
      'export const stub = (ns: { get(id: string): { fetch(r: Request): Promise<Response> } }, r: Request) => ns.get("x").fetch(r);',
      'export const random = () => crypto.getRandomValues(new Uint8Array(16));',
      '',
    ].join('\n');
    expect(await lint(RELAY, code)).toEqual([]);
  });
});

describe('apps/relay logs nothing', () => {
  it.each(['console.log(room);', 'console.error(new Error("x"));', 'console.info("seat");'])('rejects %s', async (line) => {
    const messages = await lint(RELAY, `export function f(room: string): void {\n  ${line}\n  void room;\n}\n`);
    expect(messages).toEqual([expect.stringMatching(/^no-console: /)]);
  });

  it("covers its unit tests too, and leaves the wrangler dev test (Node) free to fetch and connect", async () => {
    expect(await lint('apps/relay/src/room.test.ts', 'console.log(1);\n')).toEqual([expect.stringMatching(/^no-console: /)]);
    const nodeTest = "export const a = () => fetch('http://127.0.0.1:1/v1/health');\nexport const b = () => new WebSocket('ws://127.0.0.1:1/');\n";
    expect(await lint('apps/relay/test/f.ts', nodeTest)).toEqual([]);
  });
});

describe("apps/relay's imports", () => {
  it.each(['@lablo/protocol', '@lablo/crypto', '@lablo/protocol/relay'])('allows %s', async (name) => {
    expect(await lint(RELAY, `import * as m from '${name}';\nexport { m };\n`)).toEqual([]);
  });

  it.each(['@lablo/core', '@lablo/data', '@lablo/ui', '@lablo/platform-api'])('rejects %s', async (name) => {
    const messages = await lint(RELAY, `import * as m from '${name}';\nexport { m };\n`);
    expect(messages.some((m) => m.startsWith('boundaries/element-types'))).toBe(true);
  });

  it('rejects a deep import into protocol, and the web app importing the relay', async () => {
    const deep = await lint(RELAY, "import { SAMPLES } from '../../../packages/protocol/src/samples';\nexport { SAMPLES };\n");
    expect(deep.some((m) => m.startsWith('boundaries/entry-point'))).toBe(true);
    const web = await lint('apps/web/src/f.ts', "import { handle } from '../../relay/src/http';\nexport { handle };\n");
    expect(web.some((m) => m.startsWith('boundaries/element-types'))).toBe(true);
  });
});
