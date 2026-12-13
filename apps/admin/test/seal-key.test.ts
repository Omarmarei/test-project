import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { adminSealConfigFrom } from '@lablo/web/admin';
import { afterAll, describe, expect, it } from 'vitest';
import { readAdminEnv, SEAL_ENV } from '../src/server/env';
import { newSealKey, sealKeyOutProblem } from '../src/server/seal-key';
import { GOOD_ENV } from './good-env';
import { DEV_PAIR, PROD_PAIR, sealEntry, sealSecret } from './seal-keys';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const outside = mkdtempSync(path.join(tmpdir(), 'lablo-seal-key-'));
/** A path inside the repository the script must refuse (unique, and removed after, in case a broken check wrote it). */
const inside = path.join(ROOT, 'artifacts', `seal-key-test-${process.pid}.json`);
afterAll(() => {
  rmSync(outside, { recursive: true, force: true });
  rmSync(inside, { force: true });
});

describe('pnpm admin:seal-key (RELAY step 94d1)', () => {
  it("makes a pair whose config entry and secret file the panel's env takes together", () => {
    const made = newSealKey(PROD_PAIR);
    expect(made.configEntry).toEqual({ id: sealSecret(PROD_PAIR).id, publicKey: made.publicKey, current: true });
    expect(JSON.parse(made.secretFile)).toEqual([sealEntry(PROD_PAIR)]);
    const config = adminSealConfigFrom({ production: [made.configEntry], dev: { id: sealSecret(DEV_PAIR).id, publicKey: newSealKey(DEV_PAIR).publicKey } });
    expect(readAdminEnv({ ...GOOD_ENV, [SEAL_ENV]: made.secretFile.trim() }, true, config)).toMatchObject({ ok: true, sealKeys: [sealSecret(PROD_PAIR)] });
    expect(newSealKey().id).not.toBe(newSealKey().id);
  });

  it('refuses no --out, a relative one, an existing file and a file inside a git repository', () => {
    const none = (): boolean => false;
    expect(sealKeyOutProblem(undefined, none)).toMatch(/^name the secret file/);
    expect(sealKeyOutProblem('', none)).toMatch(/^name the secret file/);
    expect(sealKeyOutProblem('seal.json', none)).toBe('--out must be an absolute path');
    const file = path.join(outside, 'seal.json');
    expect(sealKeyOutProblem(file, none)).toBeNull();
    expect(sealKeyOutProblem(file, (one) => one === file)).toMatch(/exists already/);
    expect(sealKeyOutProblem(file, (one) => one === path.join(path.dirname(outside), '.git'))).toMatch(/inside a git repository/);
    // The real check, in this repository and in a folder under it.
    expect(sealKeyOutProblem(path.join(ROOT, 'seal.json'), existsSync)).toMatch(/inside a git repository/);
    expect(sealKeyOutProblem(path.join(ROOT, 'apps', 'admin', 'nested', 'seal.json'), existsSync)).toMatch(/inside a git repository/);
  });

  it('writes the secret once, prints only the public half, and never overwrites', () => {
    const run = (out: string): ReturnType<typeof spawnSync> =>
      spawnSync(process.execPath, ['--import', 'tsx', path.join(ROOT, 'apps', 'admin', 'scripts', 'seal-key.ts'), '--out', out], { cwd: ROOT, encoding: 'utf8', timeout: 60_000 });
    const out = path.join(outside, 'made.json');
    const first = run(out);
    expect(first.status, String(first.stderr)).toBe(0);
    const [entry] = JSON.parse(readFileSync(out, 'utf8')) as [{ id: string; secretKey: string }];
    expect(String(first.stdout)).toContain(entry.id);
    expect(String(first.stdout)).not.toContain(entry.secretKey);
    const kept = readFileSync(out, 'utf8');
    const second = run(out);
    expect(second.status).toBe(2);
    expect(String(second.stderr)).toMatch(/exists already/);
    expect(readFileSync(out, 'utf8')).toBe(kept);
    expect(run(inside).status).toBe(2);
    expect(existsSync(inside)).toBe(false);
  });
});
