import type * as ChildProcess from 'node:child_process';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANDROID_WEB_ASSETS, androidToolsMissing, androidVersionCode, gradlePlan, insideGitRepo, packageAndroid, releaseKeyProblems } from './android-package';

const real = await vi.importActual<typeof ChildProcess>('node:child_process');
vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof ChildProcess>()),
  spawnSync: vi.fn(),
}));

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'lablo-android-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.mocked(spawnSync).mockReset();
});

/** A folder that exists, for JAVA_HOME and the SDK. */
function folder(name: string): string {
  const at = path.join(dir, name);
  mkdirSync(at, { recursive: true });
  return at;
}

const KEY = { LABLO_ANDROID_KEYSTORE_PASSWORD: 'p1', LABLO_ANDROID_KEY_ALIAS: 'lablo', LABLO_ANDROID_KEY_PASSWORD: 'p2' };

describe("Android's versionCode (step 101a)", () => {
  it('is major × 1,000,000 + minor × 10,000 + patch, rising with every version', () => {
    expect(androidVersionCode('1.1.0')).toBe(1_010_000);
    expect(androidVersionCode('0.0.1')).toBe(1);
    expect(androidVersionCode('255.99.9999')).toBe(255_999_999);
    const order = ['0.9.9999', '1.0.0', '1.0.1', '1.1.0', '1.1.9999', '1.2.0', '1.99.0', '2.0.0'].map(androidVersionCode);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(new Set(order).size).toBe(order.length);
    // Play's ceiling.
    expect(androidVersionCode('255.99.9999')).toBeLessThan(2_100_000_000);
  });

  it('refuses a version it would fold into another', () => {
    for (const bad of ['1.100.0', '1.1.10000', '256.0.0', '1.1', '1.1.0-beta', 'x']) expect(() => androidVersionCode(bad), bad).toThrow(/versionCode/);
  });
});

describe('the release key (step 101a): the owner\'s PC only, never in CI, never in a repository', () => {
  it('names no problem when no key is set: the release build stays unsigned', () => {
    expect(releaseKeyProblems({}, () => true)).toEqual([]);
    expect(releaseKeyProblems({ LABLO_ANDROID_KEYSTORE: '', CI: 'true' }, () => true)).toEqual([]);
  });

  it('takes a key outside every repository, with its alias and passwords', () => {
    const keystore = path.join(folder('keys'), 'release.jks');
    writeFileSync(keystore, 'key');
    expect(releaseKeyProblems({ LABLO_ANDROID_KEYSTORE: keystore, ...KEY }, () => false)).toEqual([]);
    expect(releaseKeyProblems({ LABLO_ANDROID_KEYSTORE: keystore, ...KEY, CI: 'false' }, () => false)).toEqual([]);
  });

  it('refuses it in CI, inside a repository, missing, or without its alias and passwords', () => {
    const keystore = path.join(folder('keys'), 'release.jks');
    writeFileSync(keystore, 'key');
    expect(releaseKeyProblems({ LABLO_ANDROID_KEYSTORE: keystore, ...KEY, CI: 'true' }, () => false)).toEqual([
      "a release key in CI: it signs only on the owner's PC (PLAN-3, step 101a)",
    ]);
    expect(releaseKeyProblems({ LABLO_ANDROID_KEYSTORE: keystore, ...KEY }, (file) => file === keystore)).toEqual([
      `the keystore ${keystore} is inside a git repository: keep it outside every repository`,
    ]);
    const gone = path.join(dir, 'gone.jks');
    expect(releaseKeyProblems({ LABLO_ANDROID_KEYSTORE: gone, ...KEY }, () => false)).toEqual([`the keystore ${gone} does not exist`]);
    expect(releaseKeyProblems({ LABLO_ANDROID_KEYSTORE: keystore, LABLO_ANDROID_KEY_ALIAS: 'lablo' }, () => false)).toEqual([
      'LABLO_ANDROID_KEYSTORE_PASSWORD is not set',
      'LABLO_ANDROID_KEY_PASSWORD is not set',
    ]);
  });

  it('asks git whether the keystore is inside a work tree', () => {
    vi.mocked(spawnSync).mockImplementation(real.spawnSync);
    const repo = folder('repo');
    expect(real.spawnSync('git', ['init', '-q', repo]).status).toBe(0);
    writeFileSync(path.join(repo, 'release.jks'), 'key');
    const outside = path.join(folder('plain'), 'release.jks');
    writeFileSync(outside, 'key');
    expect(insideGitRepo(path.join(repo, 'release.jks'))).toBe(true);
    // (The temp folder is in no repository; the check would mean nothing if it were.)
    expect(insideGitRepo(outside)).toBe(false);
  });
});

describe('the Android tools', () => {
  it('need a JDK and the SDK that exist', () => {
    const java = folder('jdk');
    const sdk = folder('sdk');
    expect(androidToolsMissing({ JAVA_HOME: java, ANDROID_SDK_ROOT: sdk })).toBeNull();
    expect(androidToolsMissing({ JAVA_HOME: java, ANDROID_HOME: sdk })).toBeNull();
    expect(androidToolsMissing({ ANDROID_SDK_ROOT: sdk })).toMatch(/^JAVA_HOME is not set/);
    expect(androidToolsMissing({ JAVA_HOME: path.join(dir, 'none'), ANDROID_SDK_ROOT: sdk })).toMatch(/^JAVA_HOME is not set/);
    expect(androidToolsMissing({ JAVA_HOME: java })).toMatch(/^ANDROID_SDK_ROOT is not set/);
    expect(androidToolsMissing({ JAVA_HOME: java, ANDROID_SDK_ROOT: path.join(dir, 'none') })).toMatch(/^ANDROID_SDK_ROOT is not set/);
  });
});

describe("Gradle's plan", () => {
  it('builds the app as a release .aab and .apk, unsigned without the key', () => {
    expect(gradlePlan('release', true, '1.1.0')).toEqual({
      tasks: [':app:bundleRelease', ':app:assembleRelease'],
      files: [
        { from: 'bundle/release/app-release.aab', to: 'lablo-android-1.1.0.aab' },
        { from: 'apk/release/app-release.apk', to: 'lablo-android-1.1.0.apk' },
      ],
    });
    expect(gradlePlan('release', false, '1.1.0').files).toEqual([
      { from: 'bundle/release/app-release.aab', to: 'lablo-android-1.1.0-unsigned.aab' },
      { from: 'apk/release/app-release-unsigned.apk', to: 'lablo-android-1.1.0-unsigned.apk' },
    ]);
  });

  it('builds the test copy and the lab as debug .apk files', () => {
    expect(gradlePlan('test', false, '1.1.0')).toEqual({ tasks: [':app:assembleDebug'], files: [{ from: 'apk/debug/app-debug.apk', to: 'lablo-android-1.1.0-test.apk' }] });
    expect(gradlePlan('lab', true, '1.2.0').files).toEqual([{ from: 'apk/debug/app-debug.apk', to: 'lablo-android-1.2.0-lab.apk' }]);
  });
});

describe('packageAndroid with a stand-in Gradle', () => {
  /** A repo with the shell's folder, a staged page, and the tools' folders. */
  function setUp(): { root: string; stage: string; out: string; env: Record<string, string> } {
    const root = folder('repo');
    mkdirSync(path.join(root, 'platforms/android/app'), { recursive: true });
    const stage = folder('stage');
    mkdirSync(path.join(stage, 'assets'));
    writeFileSync(path.join(stage, 'index.html'), '<!DOCTYPE html>');
    writeFileSync(path.join(stage, 'main.js'), 'main();');
    writeFileSync(path.join(stage, 'assets/font.woff2'), 'font');
    return { root, stage, out: path.join(dir, 'packages'), env: { JAVA_HOME: folder('jdk'), ANDROID_SDK_ROOT: folder('sdk') } };
  }

  /** Gradle as it behaves: it writes each task's output under app/build/outputs. */
  function standInGradle(root: string, writes: readonly string[], status = 0): void {
    vi.mocked(spawnSync).mockImplementation(((_bin: string, _args: readonly string[]) => {
      for (const file of writes) {
        const at = path.join(root, 'platforms/android/app/build/outputs', file);
        mkdirSync(path.dirname(at), { recursive: true });
        writeFileSync(at, `built ${file}`);
      }
      return { status, stdout: 'gradle said', stderr: '' };
    }) as unknown as typeof spawnSync);
  }

  it("puts the page in the shell's assets, runs Gradle there with the version, and copies the test copy's .apk out", () => {
    const { root, stage, out, env } = setUp();
    // An older bundle in the assets goes first.
    mkdirSync(path.join(root, ANDROID_WEB_ASSETS), { recursive: true });
    writeFileSync(path.join(root, ANDROID_WEB_ASSETS, 'old.js'), 'old');
    standInGradle(root, ['apk/debug/app-debug.apk']);

    const result = packageAndroid({ root, stageDir: stage, outDir: out, version: '1.1.0', kind: 'test', env });
    expect(result).toEqual({ ok: true, file: path.join(out, 'lablo-android-1.1.0-test.apk'), files: [path.join(out, 'lablo-android-1.1.0-test.apk')] });
    expect(readFileSync(path.join(out, 'lablo-android-1.1.0-test.apk'), 'utf8')).toBe('built apk/debug/app-debug.apk');
    expect(readdirSync(path.join(root, ANDROID_WEB_ASSETS)).sort()).toEqual(['assets', 'index.html', 'main.js']);
    expect(readFileSync(path.join(root, ANDROID_WEB_ASSETS, 'assets/font.woff2'), 'utf8')).toBe('font');

    const [bin, args, spawnOptions] = vi.mocked(spawnSync).mock.calls[0] as unknown as [string, string[], { cwd: string; env: Record<string, string> }];
    expect(bin).toBe(process.platform === 'win32' ? '.\\gradlew.bat' : './gradlew');
    expect(args).toEqual([':app:assembleDebug', '-PlabloVersion=1.1.0', '-PlabloVersionCode=1010000', '--console=plain']);
    expect(spawnOptions.cwd).toBe(path.join(root, 'platforms/android'));
    expect(spawnOptions.env.JAVA_HOME).toBe(env.JAVA_HOME);
  });

  it("builds the app's release .aab and .apk, unsigned without the key", () => {
    const { root, stage, out, env } = setUp();
    standInGradle(root, ['bundle/release/app-release.aab', 'apk/release/app-release-unsigned.apk']);
    const result = packageAndroid({ root, stageDir: stage, outDir: out, version: '1.1.0', kind: 'release', env });
    expect(result).toEqual({ ok: true, file: path.join(out, 'lablo-android-1.1.0-unsigned.aab'), files: [path.join(out, 'lablo-android-1.1.0-unsigned.aab'), path.join(out, 'lablo-android-1.1.0-unsigned.apk')] });
    expect((vi.mocked(spawnSync).mock.calls[0]?.[1] as string[]).slice(0, 2)).toEqual([':app:bundleRelease', ':app:assembleRelease']);
  });

  it("refuses the release key in CI before Gradle runs", () => {
    const { root, stage, out, env } = setUp();
    const keystore = path.join(folder('keys'), 'release.jks');
    writeFileSync(keystore, 'key');
    standInGradle(root, ['bundle/release/app-release.aab', 'apk/release/app-release.apk']);
    const build = () => packageAndroid({ root, stageDir: stage, outDir: out, version: '1.1.0', kind: 'release', env: { ...env, ...KEY, LABLO_ANDROID_KEYSTORE: keystore, CI: 'true' }, insideRepo: () => false });
    expect(build).toThrow(/release key can't sign here:\n {2}a release key in CI/);
    expect(spawnSync).not.toHaveBeenCalled();
    expect(existsSync(path.join(root, ANDROID_WEB_ASSETS))).toBe(false);
    // On the owner's PC the same key signs, and the files lose "-unsigned".
    const signed = packageAndroid({ root, stageDir: stage, outDir: out, version: '1.1.0', kind: 'release', env: { ...env, ...KEY, LABLO_ANDROID_KEYSTORE: keystore }, insideRepo: () => false });
    expect(signed.ok && signed.files).toEqual([path.join(out, 'lablo-android-1.1.0.aab'), path.join(out, 'lablo-android-1.1.0.apk')]);
  });

  it('fails when Gradle fails or writes nothing, and leaves no stale output to copy', () => {
    const { root, stage, out, env } = setUp();
    standInGradle(root, [], 1);
    expect(() => packageAndroid({ root, stageDir: stage, outDir: out, version: '1.1.0', kind: 'lab', env })).toThrow(/gradle :app:assembleDebug failed \(exit 1\):\ngradle said/);
    // A debug .apk from an earlier run is deleted before Gradle runs, so a run that writes none fails.
    const stale = path.join(root, 'platforms/android/app/build/outputs/apk/debug/app-debug.apk');
    mkdirSync(path.dirname(stale), { recursive: true });
    writeFileSync(stale, 'yesterday');
    standInGradle(root, []);
    expect(() => packageAndroid({ root, stageDir: stage, outDir: out, version: '1.1.0', kind: 'lab', env })).toThrow('gradle :app:assembleDebug wrote no apk/debug/app-debug.apk');
  });

  it('says so when the wrapper never starts, and keeps the wrapper executable in git (step 101b)', () => {
    const { root, stage, out, env } = setUp();
    vi.mocked(spawnSync).mockImplementation((() => ({ status: null, error: new Error('spawnSync ./gradlew EACCES'), stdout: null, stderr: null })) as unknown as typeof spawnSync);
    expect(() => packageAndroid({ root, stageDir: stage, outDir: out, version: '1.1.0', kind: 'test', env })).toThrow(
      'gradle :app:assembleDebug did not start: spawnSync ./gradlew EACCES (is platforms/android/gradlew executable in git?)',
    );
    // CI's runners start it as `./gradlew`: git must keep its executable bit (a Windows commit drops it unless set by `git update-index --chmod=+x`).
    const listed = real.spawnSync('git', ['ls-files', '-s', 'platforms/android/gradlew'], { cwd: path.resolve(import.meta.dirname, '../../..'), encoding: 'utf8' });
    expect(listed.stdout.split(' ')[0]).toBe('100755');
  });

  it('skips without the tools, and runs nothing', () => {
    const { root, stage, out } = setUp();
    expect(packageAndroid({ root, stageDir: stage, outDir: out, version: '1.1.0', kind: 'test', env: {} })).toEqual({
      ok: false,
      skipped: 'JAVA_HOME is not set to a JDK 17 (see docs/runbooks/android-build.md)',
    });
    expect(spawnSync).not.toHaveBeenCalled();
  });
});
