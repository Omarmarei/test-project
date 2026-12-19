/**
 * `pnpm build:tv`: the production TV build (ADR-003, docs/architecture.md §4).
 *
 * For each TV platform:
 *   1. Bundle apps/tv/src/main.tsx as a Rollup IIFE through Babel (chrome 68) and core-js.
 *      Every `?worker` import is built the same way first and inlined as a Blob URL.
 *   2. ES2019 syntax gate on each worker and on the main bundle (inside bundleIife).
 *   3. Bundle budgets: main's own code ≤ 500 KB (the inlined workers don't count there),
 *      each lazy file's own code ≤ 200 KB, each worker ≤ 150 KB.
 *   (The app and its test copy are split (RELAY steps 35e and 61d): main.js, with a small AMD
 *   loader at its top, settings.js, which main.js loads the first time Settings opens, and ar.js,
 *   fr.js and es.js, the Arabic, French and Spanish catalogs, each loaded before its language's
 *   first screen paints (src/amd-loader.ts). Every module under apps/tv/src/settings/ must be in settings.js,
 *   and each catalog in its own file (src/lazy-files.ts has every lazy file). The lab and the
 *   vectors page stay one file.)
 *   4. Check that no other platform's adapter leaked into the bundle.
 *   5. app.css from the CSS files the bundle imports: postcss-rtlcss, the url() assets copied
 *      to assets/, the Chromium 68 CSS gate (src/css.ts).
 *   6. Stage dist/tv/<platform>/ (index.html, main.js, settings.js, ar.js, app.css, assets, manifest, icons).
 *   7. Package: webOS .ipk via ares-package; Tizen .wgt only with the Tizen CLI and a profile.
 *
 * Each platform is built three times: the app (apps/tv/src/main.tsx -> dist/tv), the app's test
 * copy with the developer screens (-> dist/tv-dev; RELAY step 35b: the hello screen and the
 * galleries behind `?screen=`, which the store build swaps out, `STORE_SWAPS` in src/bundle.ts;
 * never packaged, and only its workers have a budget) and the Lablo Lab
 * (apps/tv/src/lab/lab-main.tsx -> dist/tv-lab, its own app id; RELAY step 15a, src/lab.ts).
 * The three share each worker's build (`workerCache`, keyed by platform). With both platforms, each
 * builds in a child process of its own, side by side (step 95d), and this process builds the vectors.
 * Then once, for both platforms, the crypto vectors page (apps/tv/src/vectors -> dist/tv-vectors:
 * @lablo/crypto's shared vectors through this pipeline, for the old engines; step 29b1, src/vectors.ts).
 *
 * Android (RELAY step 101a, `pnpm build:android`, which is `--platform android`) is built the same way
 * into dist/tv/android, dist/tv-dev/android and dist/tv-lab/android, for Chromium 66 (Android 9's
 * WebView; src/bundle.ts `engineFor`), with a 1920-wide page and no manifest of its own: its
 * package step puts the staged page into the shell's assets and runs Gradle (src/android-package.ts):
 * the app's release `.aab` and `.apk`, and the test copy's and the lab's debug `.apk`.
 *
 * Options: --platform tizen|webos|android (repeatable; default tizen and webos), --target app|dev|lab|vectors
 * (repeatable; default all four), --skip-package.
 * --release: a release build (step 40d): refuses while the legal text is still the draft for counsel
 * (src/legal-gate.ts) or a catalog is still the draft for its native reviewer (src/catalog-gate.ts,
 * step 84c); step 45's checklist runs the same checks.
 * Lab options: --lab-server http://host:port (the mock provider the TV reaches; default this
 * PC's LAN address, port 8080), --lab-version x.y.z (default the app's: raise it to test an
 * update over an installed lab, spike S2), --lab-write-mb N (S2's write test, default 200),
 * --lab-no-auto (wait for "Run all" instead of running at launch).
 * --out <dir>: the staging root of one app build instead of dist/tv (or dist/tv-dev): the app,
 * or `--target dev`. Test only (the old-engine harness self-test, tools/engines):
 * --unsafe-no-polyfills builds without core-js; it requires --out and skips packaging, so an
 * unpolyfilled build can never land in dist/. It builds the app or its test copy only.
 */
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { tvDefines } from '../../tv-defines.config';
import { checkCatalogRelease } from './src/catalog-gate';
import { checkLegalRelease } from './src/legal-gate';
import type { BudgetResult } from './src/budgets';
import { bundleBudgets, formatBudget, kb } from './src/budgets';
import type { BundleResult, LazyChunk } from './src/bundle';
import { LAB_SWAPS, STORE_SWAPS, SyntaxGateError, bundleIife } from './src/bundle';
import { appLazy, lazyProblems } from './src/lazy-files';
import type { CssBuild } from './src/css';
import { ASSET_DIR, buildCss } from './src/css';
import { CssGateError } from './src/css-gate';
import type { LabConfigFile } from './src/lab';
import { checkAcg } from './src/acg';
import { DEFAULT_LAB_WRITE_MB, checkLabServer, labConfigScript, labManifest, lanAddress, renderLabIndexHtml } from './src/lab';
import type { PackageResult } from './src/package';
import { packageTizen, packageWebos } from './src/package';
import { packageAndroid } from './src/android-package';
import type { PolicyOptions } from './src/content-policy';
import type { TvPlatform } from './src/platform-files';
import {
  BOOT_ERROR_SCRIPT,
  BUILD_PLATFORMS,
  TV_PLATFORMS,
  assertAppVersion,
  checkAppinfo,
  checkConfigXml,
  fillCheckout,
  fillTemplate,
  foreignCode,
  renderIndexHtml,
} from './src/platform-files';
import { GATE_ECMA_VERSION, checkSyntax, formatViolation } from './src/syntax-gate';
import { readVectorsJson, renderVectorsIndexHtml, vectorsDataScript } from './src/vectors';

const ROOT = path.resolve(import.meta.dirname, '../..');
const APP_DIR = path.join(ROOT, 'apps/tv');
const DIST_TV = path.join(ROOT, 'dist/tv');
const DIST_DEV = path.join(ROOT, 'dist/tv-dev');
const DIST_LAB = path.join(ROOT, 'dist/tv-lab');
const DIST_VECTORS = path.join(ROOT, 'dist/tv-vectors');
const NATIVE_PROBE = path.join(APP_DIR, 'src/lab/native-probe.js');
const DIST_PACKAGES = path.join(ROOT, 'dist/packages');
/** Set in a platform's child process (step 95d). */
const CHILD_ENV = 'LABLO_BUILD_TV_CHILD';
const MANIFESTS = new Set(['config.xml', 'appinfo.json']);
/**
 * Files shipped next to the CSS assets: the fonts' licence (the SIL Open Font License asks
 * for it to travel with the fonts).
 */
const LICENCES: ReadonlyArray<readonly [string, string]> = [['packages/ui/assets/fonts/OFL.txt', `${ASSET_DIR}/fonts-OFL.txt`]];

/** What each page's content policy depends on (step 99a): the relay's address, and whether the LG sells. */
function pagePolicy(): PolicyOptions {
  const { relayBase, paymentwallKey } = tvDefines('package');
  return { relayBase, paymentwall: paymentwallKey !== null };
}

const rel = (file: string): string => path.relative(ROOT, file).split(path.sep).join('/');

/** The touch app's and the touch kit's CSS files (step 103a1): Android's app.css only. */
const TOUCH_CSS = /^(apps\/tv\/src\/touch\/|apps\/tv\/src\/dev\/touch-kit|packages\/ui\/src\/touch\/)/;

type Target = 'app' | 'dev' | 'lab' | 'vectors';
const TARGETS: readonly Target[] = ['app', 'dev', 'lab', 'vectors'];

interface PlatformReport {
  readonly platform: TvPlatform;
  readonly target: Target;
  /** The staging root the platform's folder is in. */
  readonly outDir: string;
  readonly budgets: readonly BudgetResult[];
  readonly css: { readonly files: number; readonly bytes: number; readonly assets: number };
  readonly packaged: PackageResult | null;
}

interface BuildOptions {
  readonly version: string;
  readonly skipPackage: boolean;
  /** The app's staging root; `dist/tv` unless --out is given. */
  readonly outDir: string;
  /** The test copy's staging root (`dev`); `dist/tv-dev` unless --out is given. */
  readonly devOutDir: string;
  readonly polyfills: boolean;
  /** Each worker's build, shared by the app, its test copy and the lab (`BundleOptions.workerCache`). */
  readonly workerCache: Map<string, BundleResult>;
  /** The lab's settings (its staging root is dist/tv-lab). */
  readonly lab: LabConfigFile;
}

function stage(
  platform: TvPlatform,
  target: Target,
  mainJs: string,
  lazy: readonly LazyChunk[],
  css: CssBuild,
  options: BuildOptions,
): { dir: string; webosApp?: { id: string; version: string } } {
  const lab = target === 'lab';
  const version = lab ? options.lab.version : options.version;
  const dir = path.join(lab ? DIST_LAB : target === 'dev' ? options.devOutDir : options.outDir, platform);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'main.js'), mainJs);
  // The files main.js loads later (step 35e), next to it: the loader asks for `<id>.js` beside the page.
  for (const file of lazy) writeFileSync(path.join(dir, file.fileName), file.code);
  if (lab) {
    writeFileSync(path.join(dir, 'index.html'), renderLabIndexHtml(platform, readFileSync(NATIVE_PROBE, 'utf8')));
    writeFileSync(path.join(dir, 'lab-config.js'), labConfigScript(options.lab));
  } else {
    writeFileSync(path.join(dir, 'index.html'), renderIndexHtml(platform, pagePolicy()));
  }
  writeFileSync(path.join(dir, 'app.css'), css.css);
  for (const asset of css.assets) cpSync(asset.from, path.join(dir, asset.to));
  if (css.assets.length > 0) {
    for (const [from, to] of LICENCES) cpSync(path.join(ROOT, from), path.join(dir, to));
  }

  // Android's manifest is the shell's (platforms/android, a Gradle project), not a file beside the page.
  if (platform === 'android') return { dir };

  // The Partner build declares Samsung Checkout's privileges (step 76a2: `SAMSUNG_CHECKOUT`); the lab never sells.
  const checkout = !lab && tvDefines('package').samsungCheckout;
  const platformDir = path.join(ROOT, 'platforms', platform);
  for (const name of readdirSync(platformDir)) {
    const source = path.join(platformDir, name);
    if (MANIFESTS.has(name)) {
      const versioned = fillTemplate(readFileSync(source, 'utf8'), version);
      const filled = platform === 'tizen' ? fillCheckout(versioned, checkout) : versioned;
      writeFileSync(path.join(dir, name), lab ? labManifest(platform, filled) : filled);
    }
    else cpSync(source, path.join(dir, name), { recursive: true });
  }

  if (platform === 'tizen') {
    checkConfigXml(readFileSync(path.join(dir, 'config.xml'), 'utf8'), version, checkout);
    return { dir };
  }
  const { id, requiredACG } = checkAppinfo(readFileSync(path.join(dir, 'appinfo.json'), 'utf8'), version);
  // Every file the app runs: a luna call in settings.js needs its group as much as one in main.js.
  const acgProblems = checkAcg([mainJs, ...lazy.map((file) => file.code)].join('\n'), requiredACG, { declareBundle: lab });
  if (acgProblems.length > 0) {
    throw new Error(`${lab ? 'lab ' : ''}appinfo.json (webos), requiredACG:\n${acgProblems.map((p) => `  ${p}`).join('\n')}`);
  }
  return { dir, webosApp: { id, version } };
}

async function buildPlatform(platform: TvPlatform, target: Target, options: BuildOptions): Promise<PlatformReport> {
  const label = target === 'lab' ? `lab main.js (${platform})` : target === 'dev' ? `test copy main.js (${platform})` : `main.js (${platform})`;
  const lazyLabel = (fileName: string): string => label.replace('main.js', fileName);
  // The app and its test copy load Settings on first open (step 35e); the lab stays one file.
  const split = target !== 'lab';
  const bundle = await bundleIife({
    input: path.join(APP_DIR, target === 'lab' ? 'src/lab/lab-main.tsx' : 'src/main.tsx'),
    platform,
    label,
    polyfills: options.polyfills,
    devScreens: target === 'dev',
    swaps: target === 'lab' ? STORE_SWAPS.concat(LAB_SWAPS) : STORE_SWAPS,
    workerCache: options.workerCache,
    split,
    lazyLabel,
  });
  const { code } = bundle;

  if (split) {
    const problems = lazyProblems(bundle, appLazy(platform), ROOT);
    if (problems.length > 0) throw new Error(`${label}: each lazy file must hold its own modules (RELAY steps 35e and 61d):\n${problems.map((p) => `  ${p}`).join('\n')}`);
  }

  const budgets = bundleBudgets(label, bundle, (w) => `worker ${rel(w.entry)} (${platform})`, lazyLabel);

  // The test copy never ships: its main.js (the app's and the developer screens') has no budget.
  const over = budgets.filter((b) => !b.ok && !(target === 'dev' && b.kind === 'main'));
  if (over.length > 0) {
    throw new Error(`Bundle budget exceeded:\n${over.map((b) => `  ${formatBudget(b)}`).join('\n')}`);
  }

  for (const file of [{ label, code }, ...bundle.lazy.map((lazy) => ({ label: lazyLabel(lazy.fileName), code: lazy.code }))]) {
    const leaked = foreignCode(platform, file.code);
    if (leaked.length > 0) {
      throw new Error(`${file.label} contains another platform's adapter (${leaked.join(', ')}); check the __PLATFORM__ branches`);
    }
  }

  const css = await buildCss(bundle.css, `${target === 'lab' ? 'lab ' : target === 'dev' ? 'test copy ' : ''}app.css (${platform})`);
  // The touch app's CSS and the touch kit's (step 103a1) are Android's: a TV's app.css holds neither.
  const touchFiles = platform === 'android' ? [] : bundle.css.filter((file) => TOUCH_CSS.test(rel(file)));
  if (touchFiles.length > 0) throw new Error(`app.css (${platform}) holds the touch app's CSS, which only Android's build loads: ${touchFiles.map(rel).join(', ')}`);
  const staged = stage(platform, target, code, bundle.lazy, css, options);
  let packaged: PackageResult | null = null;
  if (platform === 'android') {
    // The test copy is packaged too: the emulator installs it (step 101b).
    if (!options.skipPackage) {
      const kind = target === 'app' ? 'release' : target === 'dev' ? 'test' : 'lab';
      packaged = packageAndroid({ root: ROOT, stageDir: staged.dir, outDir: DIST_PACKAGES, version: target === 'lab' ? options.lab.version : options.version, kind });
    }
  } else if (!options.skipPackage && target !== 'dev') {
    packaged = staged.webosApp ? packageWebos(staged.dir, DIST_PACKAGES, staged.webosApp) : packageTizen(staged.dir, DIST_PACKAGES);
  }
  return {
    platform,
    target,
    outDir: path.dirname(staged.dir),
    budgets,
    css: { files: bundle.css.length, bytes: Buffer.byteLength(css.css, 'utf8'), assets: css.assets.length },
    packaged,
  };
}

/**
 * The crypto vectors page: the page and its inlined worker through bundleIife (Babel chrome 68,
 * core-js, the ES2019 gate), the vectors as a gated classic script. Not packaged, no budget.
 */
async function buildVectors(): Promise<{ mainBytes: number; workerBytes: number; dataBytes: number }> {
  const bundle = await bundleIife({ input: path.join(APP_DIR, 'src/vectors/vectors-main.ts'), platform: 'webos', label: 'vectors main.js' });
  if (bundle.css.length > 0) throw new Error(`the vectors page imports CSS (${bundle.css.map(rel).join(', ')})`);
  const data = vectorsDataScript(readVectorsJson(ROOT));
  const dataViolation = checkSyntax(data, 'vectors vectors.js');
  if (dataViolation !== null) throw new SyntaxGateError(formatViolation(dataViolation));
  rmSync(DIST_VECTORS, { recursive: true, force: true });
  mkdirSync(DIST_VECTORS, { recursive: true });
  writeFileSync(path.join(DIST_VECTORS, 'index.html'), renderVectorsIndexHtml());
  writeFileSync(path.join(DIST_VECTORS, 'main.js'), bundle.code);
  writeFileSync(path.join(DIST_VECTORS, 'vectors.js'), data);
  const workerBytes = bundle.workers.reduce((sum, worker) => sum + Buffer.byteLength(worker.code, 'utf8'), 0);
  return { mainBytes: Buffer.byteLength(bundle.code, 'utf8') - bundle.inlinedBytes, workerBytes, dataBytes: Buffer.byteLength(data, 'utf8') };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      platform: { type: 'string', multiple: true },
      target: { type: 'string', multiple: true },
      'skip-package': { type: 'boolean', default: false },
      release: { type: 'boolean', default: false },
      'lab-server': { type: 'string' },
      'lab-version': { type: 'string' },
      'lab-write-mb': { type: 'string' },
      'lab-no-auto': { type: 'boolean', default: false },
      out: { type: 'string' },
      'unsafe-no-polyfills': { type: 'boolean', default: false },
    },
  });
  if (values.release) {
    const refused = checkLegalRelease(ROOT).concat(checkCatalogRelease(ROOT));
    if (refused.length > 0) throw new Error(['--release refused:'].concat(refused).join('\n  '));
  }
  const polyfills = !values['unsafe-no-polyfills'];
  if (!polyfills && values.out === undefined) {
    throw new Error('--unsafe-no-polyfills is for the old-engine self-test only and needs --out <dir> (never dist/tv)');
  }
  const out = values.out === undefined ? null : path.resolve(values.out);
  if (!polyfills && out !== null && (path.relative(DIST_TV, out) === '' || path.relative(DIST_DEV, out) === '')) {
    throw new Error('--unsafe-no-polyfills must not write to dist/tv or dist/tv-dev');
  }
  const requested = values.platform ?? [...TV_PLATFORMS];
  const unknown = requested.filter((p) => !(BUILD_PLATFORMS as readonly string[]).includes(p));
  if (unknown.length > 0) throw new Error(`unknown --platform ${unknown.join(', ')} (expected tizen, webos or android)`);
  const platforms = requested as TvPlatform[];
  // An --out build (the harness's unpolyfilled copy) is one app build: the app, or its test copy.
  const requestedTargets = values.target ?? (out === null ? [...TARGETS] : ['app']);
  const badTargets = requestedTargets.filter((t) => !(TARGETS as readonly string[]).includes(t));
  if (badTargets.length > 0) throw new Error(`unknown --target ${badTargets.join(', ')} (expected app, dev, lab or vectors)`);
  const targets = TARGETS.filter((t) => requestedTargets.includes(t));
  if (out !== null && (targets.length !== 1 || (targets[0] !== 'app' && targets[0] !== 'dev'))) {
    throw new Error('--out stages one app build: --target app or --target dev');
  }

  const version = (JSON.parse(readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')) as { version: string }).version;
  assertAppVersion(version);

  const bootViolation = checkSyntax(BOOT_ERROR_SCRIPT, 'index.html boot-error script');
  if (bootViolation !== null) throw new SyntaxGateError(formatViolation(bootViolation));
  const probeViolation = checkSyntax(readFileSync(NATIVE_PROBE, 'utf8'), 'lab index.html native probe');
  if (probeViolation !== null) throw new SyntaxGateError(formatViolation(probeViolation));

  const labVersion = values['lab-version'] ?? version;
  assertAppVersion(labVersion);
  const writeMb = values['lab-write-mb'] === undefined ? DEFAULT_LAB_WRITE_MB : Number(values['lab-write-mb']);
  if (!Number.isInteger(writeMb) || writeMb < 1) throw new Error('--lab-write-mb must be a whole number of MB');
  const lab: LabConfigFile = {
    server: checkLabServer(values['lab-server'] ?? `http://${lanAddress(networkInterfaces())}:8080`),
    version: labVersion,
    writeMb,
    autoRun: !values['lab-no-auto'],
  };

  const options: BuildOptions = {
    version,
    // An unpolyfilled build is never packaged.
    skipPackage: values['skip-package'] || !polyfills,
    outDir: out ?? DIST_TV,
    devOutDir: out ?? DIST_DEV,
    polyfills,
    workerCache: new Map(),
    lab,
  };
  // (A platform's child process: its parent printed these.)
  if (process.env[CHILD_ENV] === undefined) {
    console.log(`Lablo TV build ${version}: ${platforms.join(', ')}, ${targets.join(', ')}${polyfills ? '' : ' (UNSAFE: no polyfills, test only)'}`);
    if (targets.includes('lab')) console.log(`Lablo Lab ${lab.version}: results to ${lab.server}${lab.autoRun ? ', runs at launch' : ''}`);
  }

  const appTargets = targets.filter((target) => target !== 'vectors');
  const vectors = targets.includes('vectors')
    ? async (): Promise<void> => {
        const started = Date.now();
        const sizes = await buildVectors();
        console.log(`\n[crypto vectors] built in ${((Date.now() - started) / 1000).toFixed(1)} s, ES${GATE_ECMA_VERSION} gate passed`);
        console.log(`  main.js ${kb(sizes.mainBytes)} + its three workers ${kb(sizes.workerBytes)}, vectors.js ${kb(sizes.dataBytes)}`);
        console.log(`  staged:  ${rel(DIST_VECTORS)}/`);
      }
    : null;

  // Two platforms (step 95d): one child process each, side by side, and the vectors page here meanwhile.
  if (platforms.length > 1 && appTargets.length > 0) {
    const started = Date.now();
    const args = (platform: TvPlatform): string[] => {
      const list = ['--platform', platform];
      for (const target of appTargets) list.push('--target', target);
      for (const name of ['lab-server', 'lab-version', 'lab-write-mb', 'out'] as const) {
        const value = values[name];
        if (value !== undefined) list.push(`--${name}`, value);
      }
      for (const name of ['skip-package', 'lab-no-auto', 'unsafe-no-polyfills'] as const) if (values[name]) list.push(`--${name}`);
      return list;
    };
    const children = platforms.map((platform) => buildInChild(args(platform)));
    let vectorsError: unknown = null;
    try {
      if (vectors !== null) await vectors();
    } catch (error) {
      vectorsError = error;
    }
    let failed = 0;
    for (const child of await Promise.all(children)) {
      process.stdout.write(child.output);
      if (child.code !== 0) failed += 1;
    }
    if (vectorsError !== null) throw vectorsError;
    if (failed > 0) throw new Error(`${failed} of ${platforms.length} platform builds failed (their output is above)`);
    console.log(`\nAll built in ${((Date.now() - started) / 1000).toFixed(1)} s, one process per platform`);
    return;
  }
  for (const target of appTargets) {
    for (const platform of platforms) {
      const started = Date.now();
      printReport(await buildPlatform(platform, target, options), started);
    }
  }
  if (vectors !== null) await vectors();
}

/** This build for one platform in its own process (step 95d): its output, stdout and stderr as they came, and its exit code. */
function buildInChild(args: readonly string[]): Promise<{ readonly output: string; readonly code: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', import.meta.filename, ...args], {
      cwd: ROOT,
      env: { ...process.env, [CHILD_ENV]: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => resolve({ output: Buffer.concat(chunks).toString('utf8'), code: code ?? 1 }));
  });
}

function printReport(report: PlatformReport, started: number): void {
  const platform = report.target === 'lab' ? `lab ${report.platform}` : report.target === 'dev' ? `test copy ${report.platform}` : report.platform;
  console.log(`\n[${platform}] built in ${((Date.now() - started) / 1000).toFixed(1)} s, ES${GATE_ECMA_VERSION} and CSS gates passed`);
  for (const budget of report.budgets) {
    // (The test copy's main.js has no budget: its size, for the record.)
    if (report.target === 'dev' && budget.kind === 'main') console.log(`  size ${budget.label}: ${kb(budget.bytes)} own code (no budget: never shipped)`);
    else console.log(`  ${formatBudget(budget)}`);
  }
  console.log(`  app.css: ${kb(report.css.bytes)} from ${report.css.files} files, ${report.css.assets} assets`);
  console.log(`  staged:  ${rel(path.join(report.outDir, report.platform))}/`);
  if (report.packaged === null) console.log('  package: skipped (--skip-package)');
  else if (report.packaged.ok) console.log(`  package: ${(report.packaged.files ?? [report.packaged.file]).map(rel).join(', ')}`);
  else console.log(`  package: skipped, ${report.packaged.skipped}`);
}

main().catch(
  (error: unknown) => {
    if (error instanceof SyntaxGateError || error instanceof CssGateError) console.error(`\n${error.message}`);
    else console.error(error);
    process.exitCode = 1;
  },
);
