import path from 'node:path';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Proves eslint.config.js's `createApp` block (RELAY step 102a, PLAN-3 §102): the app's wiring,
 * shared by the TV app and the touch app, draws with the views, the platform and the shape its
 * entry gives, so it never imports the TV's own. Each case lints source text as if it lived at
 * `file`; nothing is written to disk.
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const APP = 'apps/tv/src/create-app.tsx';
const RULE = '@typescript-eslint/no-restricted-imports';

let eslint: ESLint;

beforeAll(() => {
  eslint = new ESLint({ cwd: ROOT });
});

async function lint(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(ROOT, file) });
  if (!result) throw new Error(`no lint result for ${file}`);
  return result.messages.map((m) => `${m.ruleId ?? 'fatal'}: ${m.message}`);
}

describe("createApp imports none of what its entry gives (step 102a)", () => {
  it.each([
    ["import { LiveApp } from './live/LiveApp';\nexport const a = LiveApp;\n", 'the TV live view'],
    ["import { createPlatform } from './platform';\nexport const a = createPlatform;\n", "the build's platform"],
    ["import { createLive, previewBox } from './live/live-state';\nexport const a = [createLive, previewBox];\n", "the TV layout's preview box"],
  ])('refuses %j (%s)', async (code) => {
    const messages = await lint(APP, code);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(new RegExp(`^${RULE}: .*createApp draws with what its entry gives`));
  });

  it("takes their types, and the live screen's state", async () => {
    const code = [
      "import type { LiveAppProps } from './live/LiveApp';",
      "import type { createPlatform } from './platform';",
      "import { createLive } from './live/live-state';",
      'export type A = LiveAppProps | typeof createPlatform;',
      'export const b = createLive;',
      '',
    ].join('\n');
    expect(await lint(APP, code)).toEqual([]);
  });

  it('leaves the entry free to give them (main.tsx)', async () => {
    const code = "import { LiveApp } from './live/LiveApp';\nimport { previewBox } from './live/live-state';\nimport { createPlatform } from './platform';\nexport const a = [LiveApp, previewBox, createPlatform];\n";
    expect(await lint('apps/tv/src/main.tsx', code)).toEqual([]);
  });
});
