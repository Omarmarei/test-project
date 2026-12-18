import path from 'node:path';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Proves the architectural lint rules in eslint.config.js actually fire.
 * Each case lints source text as if it lived at `file` (nothing is written to disk),
 * so `pnpm lint` on the real tree stays clean while these assertions run.
 */
const ROOT = path.resolve(import.meta.dirname, '..');

let eslint: ESLint;

beforeAll(() => {
  eslint = new ESLint({ cwd: ROOT });
});

async function lint(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(ROOT, file) });
  if (!result) throw new Error(`no lint result for ${file}`);
  return result.messages.map((m) => `${m.ruleId ?? 'fatal'}: ${m.message}`);
}

const BOUNDARY = 'boundaries/element-types';

describe('package boundaries (boundaries/element-types)', () => {
  it('rejects the seeded forbidden import: core -> @lablo/ui', async () => {
    const messages = await lint('packages/core/src/forbidden-import.fixture.ts', "import '@lablo/ui';\n");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain(BOUNDARY);
    expect(messages[0]).toContain("File is of type 'core'. Dependency is of type 'ui'");
  });

  it.each([
    ['packages/protocol/src/f.ts', '@lablo/core'],
    ['packages/crypto/src/f.ts', '@lablo/protocol'],
    ['packages/data/src/f.ts', '@lablo/ui'],
    ['packages/data/src/f.ts', '@lablo/player'],
    ['packages/player/src/f.ts', '@lablo/platform-api'],
    ['packages/player/src/f.ts', '@lablo/data'],
    ['packages/ui/src/f.ts', '@lablo/platform-tizen'],
    ['packages/platform-webos/src/f.ts', '@lablo/ui'],
    ['packages/platform-tizen/src/f.ts', '@lablo/data'],
    ['packages/platform-browser/src/f.ts', '@lablo/platform-webos'],
    // The Android adapter (step 101c): an adapter like the others.
    ['packages/platform-android/src/f.ts', '@lablo/ui'],
    ['packages/platform-android/src/f.ts', '@lablo/data'],
    ['packages/platform-android/src/f.ts', '@lablo/platform-webos'],
    ['packages/platform-webos/src/f.ts', '@lablo/platform-android'],
    ['packages/ui/src/f.ts', '@lablo/platform-android'],
    ['packages/platform-api/src/f.ts', '@lablo/ui'],
  ])('rejects %s importing %s', async (file, dep) => {
    const messages = await lint(file, `import '${dep}';\n`);
    expect(messages.some((m) => m.startsWith(BOUNDARY))).toBe(true);
  });

  it.each([
    ['packages/data/src/f.ts', '@lablo/core'],
    ['packages/data/src/f.ts', '@lablo/crypto'],
    ['packages/player/src/f.ts', '@lablo/core'],
    ['packages/ui/src/f.ts', '@lablo/data'],
    ['packages/ui/src/f.ts', '@lablo/platform-api'],
    ['packages/platform-tizen/src/f.ts', '@lablo/platform-api'],
    ['packages/platform-browser/src/f.ts', '@lablo/player'],
    ['packages/platform-android/src/f.ts', '@lablo/platform-api'],
    ['packages/platform-android/src/f.ts', '@lablo/player'],
    ['apps/tv/src/f.ts', '@lablo/platform-android'],
  ])('allows %s importing %s', async (file, dep) => {
    expect(await lint(file, `import '${dep}';\n`)).toEqual([]);
  });

  it('allows platform-api to import player types only (ADR-008)', async () => {
    const file = 'packages/platform-api/src/f.ts';
    expect(await lint(file, "import type {} from '@lablo/player';\n")).toEqual([]);
    const valueImport = await lint(file, "import * as player from '@lablo/player';\nexport { player };\n");
    expect(valueImport.some((m) => m.startsWith(BOUNDARY))).toBe(true);
  });

  it('rejects deep imports that bypass a package entry point', async () => {
    const messages = await lint('packages/ui/src/f.ts', "import '../../core/package.json';\n");
    expect(messages.some((m) => m.startsWith('boundaries/entry-point'))).toBe(true);
  });

  it('allows the data workers as entry points, and nothing else in data', async () => {
    const file = 'apps/tv/src/f.ts';
    for (const worker of ['query', 'ingest', 'epg', 'config', 'pair', 'backup', 'telemetry', 'extras', 'licence', 'relay']) {
      expect(await lint(file, `import W from '@lablo/data/${worker}.worker?worker';\nexport { W };\n`)).toEqual([]);
    }
    const deep = await lint(file, "import { serveRpc } from '../../../packages/data/src/rpc';\nexport { serveRpc };\n");
    expect(deep.some((m) => m.startsWith('boundaries/entry-point'))).toBe(true);
    const deepWorker = await lint(file, "import W from '../../../packages/data/src/rpc?worker';\nexport { W };\n");
    expect(deepWorker.some((m) => m.startsWith('boundaries/entry-point'))).toBe(true);
  });

  it("allows crypto's vector checks and its backup code as entry points, and nothing else in crypto", async () => {
    for (const file of ['apps/tv/src/f.ts', 'tools/engines/src/f.ts']) {
      expect(await lint(file, "import { checkVectors } from '@lablo/crypto/check-vectors';\nexport { checkVectors };\n")).toEqual([]);
    }
    expect(await lint('apps/tv/src/f.ts', "import { readBackupCode } from '@lablo/crypto/backup-code';\nexport { readBackupCode };\n")).toEqual([]);
    const deep = await lint('apps/tv/src/f.ts', "import { toHex } from '../../../packages/crypto/src/test-support';\nexport { toHex };\n");
    expect(deep.some((m) => m.startsWith('boundaries/entry-point'))).toBe(true);
    // Still nothing internal from inside crypto.
    const inward = await lint('packages/crypto/src/f.ts', "import '@lablo/core';\n");
    expect(inward.some((m) => m.startsWith(BOUNDARY))).toBe(true);
  });

  it("allows core's QR checks, its QR encoder (step 78w4b2a) and sync's merge (step 80c) as entry points, and nothing else in core but its index", async () => {
    for (const file of ['apps/tv/src/f.ts', 'tools/engines/src/f.ts']) {
      expect(await lint(file, "import { checkQr } from '@lablo/core/check-qr';\nexport { checkQr };\n")).toEqual([]);
    }
    expect(await lint('apps/tv/src/f.ts', "import { encodeQr } from '@lablo/core/qr';\nexport { encodeQr };\n")).toEqual([]);
    expect(await lint('packages/data/src/f.ts', "import { mergeSection } from '@lablo/core/sync-merge';\nexport { mergeSection };\n")).toEqual([]);
    const deep = await lint('apps/tv/src/f.ts', "import { hash53 } from '../../../packages/core/src/hash';\nexport { hash53 };\n");
    expect(deep.some((m) => m.startsWith('boundaries/entry-point'))).toBe(true);
  });

  it("allows protocol's samples, its scrubber and telemetry's buckets as entry points, and nothing else in protocol", async () => {
    for (const file of ['apps/tv/src/f.ts', 'tools/engines/src/f.ts', 'apps/web/src/f.ts']) {
      expect(await lint(file, "import { checkSamples } from '@lablo/protocol/check-samples';\nexport { checkSamples };\n")).toEqual([]);
      expect(await lint(file, "import { scrubText } from '@lablo/protocol/scrub';\nexport { scrubText };\n")).toEqual([]);
      expect(await lint(file, "import { countBucket } from '@lablo/protocol/telemetry-buckets';\nexport { countBucket };\n")).toEqual([]);
      // The relay's bodies (step 77b2): the TV's companion worker and the phone page.
      expect(await lint(file, "import { readTvBody } from '@lablo/protocol/relay-frames';\nexport { readTvBody };\n")).toEqual([]);
      // Sync (step 80b1): the pull's and push's schemas, and the limits without zod for the TV's sync worker.
      expect(await lint(file, "import { syncPushRequestSchema } from '@lablo/protocol/sync';\nexport { syncPushRequestSchema };\n")).toEqual([]);
      expect(await lint(file, "import { SYNC_PULL_MS } from '@lablo/protocol/sync-limits';\nexport { SYNC_PULL_MS };\n")).toEqual([]);
    }
    const deep = await lint('apps/tv/src/f.ts', "import { SAMPLES } from '../../../packages/protocol/src/samples';\nexport { SAMPLES };\n");
    expect(deep.some((m) => m.startsWith('boundaries/entry-point'))).toBe(true);
    // Still nothing internal from inside protocol.
    const inward = await lint('packages/protocol/src/f.ts', "import '@lablo/crypto';\n");
    expect(inward.some((m) => m.startsWith(BOUNDARY))).toBe(true);
  });
});

describe('the admin panel (RELAY step 94a1, decision 21)', () => {
  const ADMIN = 'apps/admin/src/server/f.ts';

  it("reaches the backend only through @lablo/web/admin, and protocol and crypto through their entries", async () => {
    expect(await lint(ADMIN, "import { findVoucher } from '@lablo/web/admin';\nexport { findVoucher };\n")).toEqual([]);
    expect(await lint(ADMIN, "import { findVoucher } from '../../../web/admin/index';\nexport { findVoucher };\n")).toEqual([]);
    expect(await lint(ADMIN, "import { voucherCode } from '@lablo/protocol';\nexport { voucherCode };\n")).toEqual([]);
    expect(await lint(ADMIN, "import { householdKeys } from '@lablo/crypto';\nexport { householdKeys };\n")).toEqual([]);
  });

  it("refuses any other file of the backend: its server modules, the CLI's files, its generated client", async () => {
    for (const deep of ['../../../web/src/server/licence', '../../../web/admin/licence-admin', '../../../web/admin/licence-cli', '../../../web/src/generated/prisma/client']) {
      const messages = await lint(ADMIN, `import * as m from '${deep}';\nexport { m };\n`);
      expect(messages.some((m) => m.startsWith('boundaries/entry-point')), deep).toBe(true);
    }
  });

  it('refuses the TV side: core, data, ui, player and the platforms', async () => {
    for (const dep of ['@lablo/core', '@lablo/data', '@lablo/ui', '@lablo/player', '@lablo/platform-api', '@lablo/platform-browser']) {
      const messages = await lint(ADMIN, `import '${dep}';\n`);
      expect(messages.some((m) => m.startsWith(BOUNDARY)), dep).toBe(true);
    }
  });

  it('is imported by no other app or package', async () => {
    for (const file of ['apps/web/src/server/f.ts', 'apps/web/admin/f.ts', 'apps/tv/src/f.ts', 'apps/relay/src/f.ts', 'packages/data/src/f.ts', 'tools/engines/src/f.ts']) {
      const target = path.posix.relative(path.posix.dirname(file), 'apps/admin/src/server/access');
      const messages = await lint(file, `import * as m from '${target}';\nexport { m };\n`);
      expect(messages.some((m) => m.startsWith(BOUNDARY)), file).toBe(true);
    }
  });
});

describe('platform globals (no-restricted-globals / no-restricted-properties)', () => {
  it.each([
    ['packages/core/src/f.ts', 'export const a = typeof tizen;\n', 'no-restricted-globals'],
    ['packages/ui/src/f.ts', 'export const a = typeof webapis;\n', 'no-restricted-globals'],
    ['packages/player/src/f.ts', 'export const a = window.webOS;\n', 'no-restricted-properties'],
    ['packages/platform-browser/src/f.ts', 'export const a = typeof PalmSystem;\n', 'no-restricted-globals'],
    ['packages/platform-tizen/src/f.ts', 'export const a = typeof webOS;\n', 'no-restricted-globals'],
    ['packages/platform-webos/src/f.ts', 'export const a = globalThis.tizen;\n', 'no-restricted-properties'],
    ['apps/tv/src/f.ts', 'export const a = typeof PalmServiceBridge;\n', 'no-restricted-globals'],
    ['apps/tv/src/f.ts', 'export const a = window.PalmServiceBridge;\n', 'no-restricted-properties'],
    // The Android shell's bridge (step 101c): only platform-android, which may touch no other TV's.
    ['apps/tv/src/f.ts', 'export const a = typeof LabloShell;\n', 'no-restricted-globals'],
    ['packages/ui/src/f.ts', 'export const a = window.LabloShell;\n', 'no-restricted-properties'],
    ['packages/platform-webos/src/f.ts', 'export const a = globalThis.LabloShell;\n', 'no-restricted-properties'],
    ['packages/platform-tizen/src/f.ts', 'export const a = typeof LabloShell;\n', 'no-restricted-globals'],
    ['packages/platform-browser/src/f.ts', 'export const a = self.LabloShell;\n', 'no-restricted-properties'],
    ['packages/platform-android/src/f.ts', 'export const a = window.PalmSystem;\n', 'no-restricted-properties'],
    ['packages/platform-android/src/f.ts', 'export const a = typeof tizen;\n', 'no-restricted-globals'],
  ])('rejects %s: %s', async (file, code, rule) => {
    const messages = await lint(file, code);
    expect(messages.some((m) => m.startsWith(rule))).toBe(true);
  });

  it.each([
    ['packages/platform-tizen/src/f.ts', 'export const a = typeof tizen + typeof webapis;\n'],
    ['packages/platform-webos/src/f.ts', 'export const a = typeof webOS + typeof PalmSystem + typeof PalmServiceBridge;\n'],
    ['packages/platform-android/src/f.ts', 'export const a = typeof LabloShell + typeof window.LabloShell;\n'],
    // The shell's own debug probe page (step 100c).
    ['platforms/android/app/src/debug/assets/probe/f.js', 'export const a = typeof LabloShell;\n'],
  ])('allows %s to use its own platform globals', async (file, code) => {
    expect(await lint(file, code)).toEqual([]);
  });
});
