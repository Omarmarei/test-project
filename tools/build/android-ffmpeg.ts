/**
 * `pnpm android:ffmpeg [--check]` (RELAY step 101g): builds the Android app's FFmpeg libraries in
 * Docker (`platforms/android/ffmpeg/native/Dockerfile`) into a temporary folder and checks them
 * (`ffmpegLibProblems`: four ABIs, 16 KB pages, LGPL, nothing else needed).
 *
 * - Without `--check`: replaces `platforms/android/ffmpeg/src/main/jniLibs` and `libs.sha256` with the
 *   new build, to commit.
 * - With `--check` (CI's `ffmpeg` job): changes nothing and fails unless the build gives exactly the
 *   committed files, byte for byte: the committed libraries are this folder's build.
 *
 * Needs Docker (Docker Desktop on Windows). The first run downloads the NDK (740 MB).
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FFMPEG_ABIS, FFMPEG_LIBS, FFMPEG_MODULE, FFMPEG_SUMS, ffmpegLibProblems, parseSums } from './src/android-ffmpeg';

const root = path.resolve(import.meta.dirname, '../..');
const check = process.argv.includes('--check');
const out = mkdtempSync(path.join(os.tmpdir(), 'lablo-ffmpeg-'));

try {
  const docker = spawnSync('docker', ['build', '--progress=plain', '--output', `type=local,dest=${out}`, path.join(root, FFMPEG_MODULE, 'native')], {
    stdio: 'inherit',
  });
  if (docker.status !== 0) throw new Error(`docker build failed (${String(docker.status ?? docker.error?.message)})`);
  const sums = readFileSync(path.join(out, 'libs.sha256'), 'utf8');
  rmSync(path.join(out, 'libs.sha256'));
  const problems = ffmpegLibProblems(out, sums);
  if (problems.length > 0) throw new Error(`the build is wrong:\n  ${problems.join('\n  ')}`);
  if (check) {
    const committed = parseSums(readFileSync(path.join(root, FFMPEG_SUMS), 'utf8'));
    const built = parseSums(sums);
    const differ = [...new Set([...committed.keys(), ...built.keys()])]
      .sort()
      .filter((name) => committed.get(name) !== built.get(name))
      .map((name) => `${name}: committed ${committed.get(name) ?? 'none'}, built ${built.get(name) ?? 'none'}`);
    if (differ.length > 0) throw new Error(`the build differs from the committed libraries:\n  ${differ.join('\n  ')}`);
    console.log(`android:ffmpeg --check: the build gives the ${String(built.size)} committed libraries, byte for byte`);
  } else {
    const libs = path.join(root, FFMPEG_LIBS);
    rmSync(libs, { recursive: true, force: true });
    for (const abi of Object.keys(FFMPEG_ABIS)) cpSync(path.join(out, abi), path.join(libs, abi), { recursive: true });
    writeFileSync(path.join(root, FFMPEG_SUMS), sums.replace(/\r\n/g, '\n'));
    console.log(`android:ffmpeg: wrote ${FFMPEG_LIBS} and ${FFMPEG_SUMS}`);
  }
} catch (error) {
  console.error(`android:ffmpeg: ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  rmSync(out, { recursive: true, force: true });
}
