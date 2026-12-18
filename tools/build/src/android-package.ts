/**
 * Android's packages (RELAY step 101a, ADR-020): the staged page goes into the shell's assets
 * (`platforms/android/app/src/main/assets/web/`, gitignored), then Gradle builds it.
 *
 * - **The app** (`--target app`): the release build, `bundleRelease` (the `.aab` for Google Play)
 *   and `assembleRelease` (an `.apk` for a box by adb). Signed only when the owner's release key is
 *   named in the environment (`RELEASE_KEY_ENV`), which happens on his PC alone: never in CI, and
 *   the keystore never inside a git repository. Without it both files are unsigned, which proves
 *   the release build and nothing more.
 * - **The test copy and the lab** (`dev`, `lab`): the debug build (`net.lablo.player.dev`), which
 *   the emulator installs. Only a debug build allows mixed content, so tests reach the mock
 *   provider and the local API over http (the shell's `MainActivity`).
 *
 * Gradle needs a JDK 17 and the Android SDK (`JAVA_HOME`, `ANDROID_SDK_ROOT` or `ANDROID_HOME`);
 * without them the package step skips and says why, as Tizen's does without its CLI.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { PackageResult } from './package';

/** The shell's Gradle project. */
export const ANDROID_PROJECT = 'platforms/android';
/** Where the shell reads the page from (`WebViewAssetLoader`, `https://appassets.androidplatform.net/assets/web/`). */
export const ANDROID_WEB_ASSETS = 'platforms/android/app/src/main/assets/web';

/** The environment that names the release key; Gradle reads the four itself (app/build.gradle.kts). */
export const RELEASE_KEY_ENV = ['LABLO_ANDROID_KEYSTORE', 'LABLO_ANDROID_KEYSTORE_PASSWORD', 'LABLO_ANDROID_KEY_ALIAS', 'LABLO_ANDROID_KEY_PASSWORD'] as const;

export type AndroidPackageKind = 'release' | 'test' | 'lab';

/**
 * Play's `versionCode` from the app's `major.minor.patch`: major × 1,000,000 + minor × 10,000 +
 * patch, so it rises with every version (1.1.0 → 1010000). Android caps it at 2,100,000,000; the
 * formula needs minor ≤ 99 and patch ≤ 9,999, tighter than the TVs' 255.255.65535.
 */
export function androidVersionCode(version: string): number {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  const [major, minor, patch] = (match?.slice(1) ?? []).map(Number);
  if (major === undefined || minor === undefined || patch === undefined || major > 255 || minor > 99 || patch > 9999) {
    throw new Error(`apps/tv version "${version}" can't be Android's versionCode: it must be major.minor.patch with major ≤ 255, minor ≤ 99, patch ≤ 9999`);
  }
  return major * 1_000_000 + minor * 10_000 + patch;
}

/**
 * Why the release key in `env` can't sign here (empty: it can, or no key is named and the build
 * stays unsigned). `insideRepo` says whether a file is inside a git work tree.
 */
export function releaseKeyProblems(env: Readonly<Record<string, string | undefined>>, insideRepo: (file: string) => boolean): string[] {
  const keystore = env.LABLO_ANDROID_KEYSTORE;
  if (keystore === undefined || keystore === '') return [];
  const problems: string[] = [];
  if (env.CI !== undefined && env.CI !== '' && env.CI !== 'false') problems.push('a release key in CI: it signs only on the owner\'s PC (PLAN-3, step 101a)');
  for (const name of RELEASE_KEY_ENV.slice(1)) {
    if (env[name] === undefined || env[name] === '') problems.push(`${name} is not set`);
  }
  if (!existsSync(keystore)) problems.push(`the keystore ${keystore} does not exist`);
  else if (insideRepo(keystore)) problems.push(`the keystore ${keystore} is inside a git repository: keep it outside every repository`);
  return problems;
}

/** Whether `file` is inside a git work tree (`git rev-parse` from its folder). */
export function insideGitRepo(file: string): boolean {
  const run = spawnSync('git', ['-C', path.dirname(path.resolve(file)), 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8' });
  return run.status === 0 && run.stdout.trim() === 'true';
}

/** Why Gradle can't run here (null: it can): a JDK and the SDK, by their variables. */
export function androidToolsMissing(env: Readonly<Record<string, string | undefined>>): string | null {
  const java = env.JAVA_HOME;
  const sdk = env.ANDROID_SDK_ROOT ?? env.ANDROID_HOME;
  if (java === undefined || java === '' || !existsSync(java)) return 'JAVA_HOME is not set to a JDK 17 (see docs/runbooks/android-build.md)';
  if (sdk === undefined || sdk === '' || !existsSync(sdk)) return 'ANDROID_SDK_ROOT is not set to the Android SDK (see docs/runbooks/android-build.md)';
  return null;
}

/** Gradle's tasks for a kind, and the files they write (relative to the project's `app/build/outputs`). */
export function gradlePlan(kind: AndroidPackageKind, signed: boolean, version: string): { tasks: string[]; files: Array<{ from: string; to: string }> } {
  if (kind === 'release') {
    const unsigned = signed ? '' : '-unsigned';
    return {
      tasks: [':app:bundleRelease', ':app:assembleRelease'],
      files: [
        { from: 'bundle/release/app-release.aab', to: `lablo-android-${version}${unsigned}.aab` },
        { from: `apk/release/app-release${unsigned}.apk`, to: `lablo-android-${version}${unsigned}.apk` },
      ],
    };
  }
  return { tasks: [':app:assembleDebug'], files: [{ from: 'apk/debug/app-debug.apk', to: `lablo-android-${version}-${kind}.apk` }] };
}

export interface AndroidPackageOptions {
  readonly root: string;
  readonly stageDir: string;
  readonly outDir: string;
  readonly version: string;
  readonly kind: AndroidPackageKind;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly insideRepo?: (file: string) => boolean;
}

/** Builds `kind` with Gradle from the staged page; the first file it names is `file`, all of them are in `outDir`. */
export function packageAndroid(options: AndroidPackageOptions): PackageResult {
  const env = options.env ?? process.env;
  const missing = androidToolsMissing(env);
  if (missing !== null) return { ok: false, skipped: missing };
  const signed = options.kind === 'release' && (env.LABLO_ANDROID_KEYSTORE ?? '') !== '';
  if (options.kind === 'release') {
    const problems = releaseKeyProblems(env, options.insideRepo ?? insideGitRepo);
    if (problems.length > 0) throw new Error(`the Android release key can't sign here:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  }
  const project = path.join(options.root, ANDROID_PROJECT);
  const assets = path.join(options.root, ANDROID_WEB_ASSETS);
  rmSync(assets, { recursive: true, force: true });
  cpSync(options.stageDir, assets, { recursive: true });

  const plan = gradlePlan(options.kind, signed, options.version);
  const outputs = path.join(project, 'app/build/outputs');
  for (const file of plan.files) rmSync(path.join(outputs, file.from), { force: true });
  const args = [...plan.tasks, `-PlabloVersion=${options.version}`, `-PlabloVersionCode=${androidVersionCode(options.version)}`, '--console=plain'];
  // gradlew.bat can't take a `-p` path with spaces (step 100c), so it runs from the project's folder,
  // named with `.\`: cmd doesn't search the current folder when NoDefaultCurrentDirectoryInExePath is set.
  const windows = process.platform === 'win32';
  const run = spawnSync(windows ? '.\\gradlew.bat' : './gradlew', args, { cwd: project, encoding: 'utf8', shell: windows, env: { ...process.env, ...env } });
  // A wrapper that never started (CI's first run, step 101b: `gradlew` without its executable bit
  // in git) has no output at all, only the spawn's error.
  if (run.error !== undefined) throw new Error(`gradle ${plan.tasks.join(' ')} did not start: ${run.error.message} (is platforms/android/gradlew executable in git?)`);
  if (run.status !== 0) {
    throw new Error(`gradle ${plan.tasks.join(' ')} failed (exit ${run.status ?? 'none'}):\n${(run.stdout ?? '').slice(-4000)}\n${(run.stderr ?? '').slice(-4000)}`);
  }
  mkdirSync(options.outDir, { recursive: true });
  const written: string[] = [];
  for (const file of plan.files) {
    const from = path.join(outputs, file.from);
    if (!existsSync(from)) throw new Error(`gradle ${plan.tasks.join(' ')} wrote no ${file.from}`);
    const to = path.join(options.outDir, file.to);
    copyFileSync(from, to);
    written.push(to);
  }
  return { ok: true, file: written[0]!, files: written };
}
