// Which CI jobs a pull request needs, from the files it changes (`.github/workflows/ci.yml`'s
// `changes` job; RELAY steps 40ci and 54). Docs alone run none; the old engines run when the TV
// bundles, their harness or the relay their vectors page runs against can change; media when the
// code its tests play, ingest or serve does;
// web when the backend or the packages it shares with the TV do; relay when the relay or the
// packages it imports do (step 77a); admin when the admin panel or what it imports does (step
// 94a5); verify's TV e2e parts when anything it loads does (step 78ci); the two Android jobs when
// the shell or the web app inside it can change (step 101b).
//
//   node .github/scripts/changes.mjs <file listing the changed paths, one per line>
//
// prints `code=…`, `engines=…`, `media=…`, `web=…`, `relay=…`, `admin=…`, `tv=…` and `android=…` lines (true or false)
// for $GITHUB_OUTPUT.
// `test/ci-changes.test.ts` runs it on recorded pull requests.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/** Files every job depends on: the workspace, the lockfile, the workflow and its scripts. */
const SHARED = /^package\.json$|^pnpm-lock\.yaml$|^pnpm-workspace\.yaml$|^\.github\//;

/** The TV bundles and their harness, and the relay the vectors page's relay run serves (step 77c2b). */
const ENGINES = /^apps\/(tv|relay)\/|^packages\/[^/]+\/src\/|^packages\/crypto\/test\/|^tools\/(engines|build|fonts)\//;

/**
 * What the media job's tests exercise (`pnpm verify:media`, `pnpm bench`, the mock's image): the
 * mock and its media, the scale fixtures and benchmarks, the data layer with what it builds on
 * (core, crypto, protocol), and the player through Chromium (player, platform-api,
 * platform-browser; the TV app's player, prayer (step 69e2b), lab and data folders, and the pages the media specs
 * open). Left to the nightly run: the screens (packages/ui and the rest of apps/tv/src, covered by
 * the chromium e2e) and the TVs' own platforms (platform-tizen, platform-webos, platform-android), which Chromium
 * never runs.
 */
const MEDIA =
  /^apps\/mock-provider\/|^tools\/(fixtures|bench)\/|^packages\/(core|crypto|data|player|platform-api|platform-browser|protocol)\/src\/|^apps\/tv\/src\/(player|prayer|lab|data)\/|^apps\/tv\/(playback|lab)\.html$|^apps\/tv\/vite\.config\.ts$|^vitest\.media\.config\.ts$|^playwright\.config\.ts$/;
/** The media tests and specs themselves. */
const MEDIA_TESTS = /\.media\.test\.ts$|-media\.spec\.ts$/;

/**
 * The TV's pairing against the real API (e2e/pairing-api.spec.ts, step 31c3) runs the TV's dev
 * app and the mock: their sources and the spec's own files count too. The remote page's spec
 * (e2e/remote-page-api.spec.ts, step 77d2) runs the relay under wrangler dev. Every spec `pnpm
 * e2e:web` runs from e2e/ (each `-api` one, the "no plaintext" ones, backup-logins) and each file
 * they load outside the apps and packages (step 80h3: test/ci-changes.test.ts walks their imports).
 */
const WEB =
  /^apps\/(web|tv|mock-provider|relay)\/|^packages\/(protocol|crypto)\/|^packages\/[^/]+\/src\/|^config\/|^vitest\.web\.config\.ts$|^playwright\.web\.config\.ts$|^tv-defines\.config\.ts$|^e2e\/[a-z0-9-]+-api\.spec\.ts$|^e2e\/((relay-|helper-)?no-plaintext|backup-logins)\.spec\.ts$|^e2e\/(relay-wire|no-plaintext|web-rows|remote-relay|api-front|pairing-steps|config-server|onboard|remote-driver|remote-keys|two-tvs|tv-answers|new-tv|settings-rows|parental-steps|live-rows|text-fit|profile-edit|playlist-only|alerts|phone-helpers|helper-phone|fake-samsung-billing|fake-pwsmart|retry-summary-reporter)\.ts$|^tools\/engines\/src\/(pair-phone|pair-server|pair-stand-in|config|licence-stand-in|backup-stand-in)\.ts$/;

/**
 * The relay (step 77a, ADR-017): its app (the worker, its tests and `wrangler dev`'s), the two
 * packages it imports, and the configs of `pnpm test:relay` and `pnpm load:relay` (step 77e); the TV's client (step 77c1) and its
 * worker (step 77c2a), and the phone's client (step 77d1), whose root tests run against it.
 */
const RELAY = /^apps\/relay\/|^packages\/(protocol|crypto)\/|^packages\/data\/src\/relay[-.]|^apps\/web\/src\/remote\/|^test\/[^/]+\.relay\.test\.ts$|^vitest\.relay(-load)?\.config\.ts$/;

/**
 * The admin panel (step 94a5: `pnpm test:admin`, `build:admin` and `e2e:admin`): its app, what it
 * imports from apps/web (`@lablo/web/admin`, which reaches into apps/web/src, and the main
 * database's migrations its role comes from), the two packages apps/web imports, the signed
 * config apps/web reads, its two configs, the retry report its Playwright config loads by path, and
 * tv-defines.config.ts, whose switch keeps the walk's browser off production (step 95h).
 */
const ADMIN =
  /^apps\/admin\/|^apps\/web\/(admin|src|prisma)\/|^apps\/web\/package\.json$|^packages\/(protocol|crypto)\/|^config\/|^vitest\.admin\.config\.ts$|^playwright\.admin\.config\.ts$|^e2e\/retry-summary-reporter\.ts$|^tv-defines\.config\.ts$/;

/**
 * What the TV e2e never loads (step 78ci): `verify`'s e2e parts (step 95a: `e2e 1/4` to `e2e 4/4`, `text-fit 1/2` and `2/2`) and `e2e throttled`
 * (playwright.config.ts's chromium and throttled projects, after `pnpm build:tv`) start only the TV
 * app's Vite, so the backend, the relay and the admin panel (step 94a; its own `admin` job since 94a5); the specs `pnpm e2e:web` runs (`-api`, the two "no
 * plaintext" ones, backup-logins) and the helpers only they import; the media specs (`pnpm
 * verify:media`); unit tests anywhere; the other test runs' configs. Anything else counts, a new
 * folder included, and the shared files too. test/ci-changes.test.ts walks the TV specs' imports
 * and the build's, and fails on a file listed here.
 */
const NOT_TV =
  /^apps\/(web|relay|admin)\/|^e2e\/[a-z0-9-]+-api\.spec\.ts$|^e2e\/((relay-|helper-)?no-plaintext|backup-logins)\.spec\.ts$|^e2e\/(api-front|remote-relay|relay-wire|web-rows)\.ts$|-media\.spec\.ts$|\.test\.tsx?$|^test\/|^vitest(\.[a-z-]+)?\.config\.ts$|^playwright\.(web|admin)\.config\.ts$/;

/**
 * The Android jobs (step 101b: `android` builds, tests and lints the shell; `android-emulator`
 * walks the test copy on the API 28 TV emulator against the mock): the shell, the web app it
 * carries (the TV app, the packages, the build's configs), the build and the walk's harness, and
 * the mock the walk sets up against.
 */
const ANDROID = /^platforms\/android\/|^apps\/(tv|mock-provider)\/|^packages\/[^/]+\/src\/|^tools\/(engines|build|fonts)\/|^tv-(defines|css)\.config\.ts$/;

/**
 * The `ffmpeg` job (step 101g): builds the Android app's FFmpeg libraries again in Docker and
 * compares them with the committed ones, when the build, the libraries, their hashes or the check
 * change.
 */
const FFMPEG = /^platforms\/android\/ffmpeg\/(native\/|libs\.sha256$|src\/main\/jniLibs\/)|^tools\/build\/(src\/)?android-ffmpeg\.ts$/;

/**
 * The jobs `files` (paths from the repository's root) need.
 * @param {readonly string[]} files
 * @returns {{ code: boolean, engines: boolean, media: boolean, web: boolean, relay: boolean, admin: boolean, tv: boolean, android: boolean, ffmpeg: boolean }}
 */
export function jobsFor(files) {
  // Not docs; then not tests either (what ends up in a build or a tool).
  const code = files.filter((f) => !/\.md$|^docs\/|^LICENSE/.test(f));
  const source = code.filter((f) => !/\.test\.tsx?$|^test\/|^e2e\//.test(f));
  /** @type {(list: readonly string[], re: RegExp) => boolean} */
  const any = (list, re) => list.some((f) => SHARED.test(f) || re.test(f));
  return {
    code: code.length > 0,
    engines: any(source, ENGINES),
    media: any(source, MEDIA) || code.some((f) => MEDIA_TESTS.test(f)),
    web: any(code, WEB),
    relay: any(code, RELAY),
    admin: any(code, ADMIN),
    tv: code.some((f) => !NOT_TV.test(f)),
    android: any(source, ANDROID),
    ffmpeg: any(code, FFMPEG),
  };
}

// Run as a script (the test imports it instead).
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const list = process.argv[2];
  if (list === undefined) throw new Error('Usage: node .github/scripts/changes.mjs <file listing the changed paths>');
  const files = readFileSync(list, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const jobs = jobsFor(files);
  for (const [job, needed] of Object.entries(jobs)) process.stdout.write(`${job}=${needed}\n`);
}
