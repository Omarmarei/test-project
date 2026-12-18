/**
 * The release checklist (RELAY step 45): `pnpm release:check [--no-build]`.
 *
 *   1. legal text is final (legal-gate.ts) and no catalog is still a draft for native review
 *      (catalog-gate.ts, step 84c): the same checks as `build:tv --release`
 *   2. one version: apps/tv/package.json feeds both manifests and About; "What's new" has an entry
 *      for it, its lines in the four catalogs (step 96i5)
 *   3. the store documents: the domain filled in; the form-only placeholders (the test server's
 *      accounts, the reviewers' vouchers, Samsung's test buyer and card) still there, since their
 *      values go in the store's form only; no voucher code in them (step 85b)
 *   4. the signed config lists the countries where Lablo is offered
 *   5. no keys, packages, env files, big files, secrets or LAN addresses are tracked in git
 *   6. unless --no-build: `build:tv --release` (ES2016/CSS gates, bundle budgets, packages),
 *      then the webOS .ipk of this version exists in dist/packages; the Tizen .wgt is reported
 *      (it needs the Tizen CLI on PATH and TIZEN_SIGNING_PROFILE, Omar's certificate profile)
 *
 * It lists every problem, then exits 1 if any. Nothing is deployed or submitted.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { checkCatalogRelease } from './src/catalog-gate';
import { checkLegalRelease } from './src/legal-gate';
import { checkAppinfo, fillTemplate } from './src/platform-files';
import {
  MAX_TRACKED_BYTES,
  contentProblems,
  PACKAGES_DIR,
  offerProblems,
  packageNameProblems,
  SIGNED_CONFIG_FILE,
  storePlaceholderProblems,
  trackedFileProblems,
  versionProblems,
  WHATS_NEW_CATALOGS,
  WHATS_NEW_FILE,
  whatsNewProblems,
} from './src/release-check';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TEXT_FILE = /\.(ts|tsx|js|mjs|cjs|json|md|xml|css|html|yml|yaml|txt|sql|prisma|env|example)$/i;
/** Lock files and the archive carry long hashes, not secrets. */
const SKIP_CONTENT = /(^|\/)(pnpm-lock\.yaml|docs\/relay-archive\.md)$/;

function git(args: string[]): string {
  const run = spawnSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${run.stderr}`);
  return run.stdout;
}

function main(): void {
  const { values } = parseArgs({ options: { 'no-build': { type: 'boolean', default: false } } });
  const problems: string[] = [];
  const notes: string[] = [];
  const read = (rel: string): string => readFileSync(path.join(ROOT, rel), 'utf8');

  problems.push(...checkLegalRelease(ROOT));
  problems.push(...checkCatalogRelease(ROOT));

  const version = (JSON.parse(read('apps/tv/package.json')) as { version: string }).version;
  const tizen = read('platforms/tizen/config.xml');
  const webos = read('platforms/webos/appinfo.json');
  problems.push(...versionProblems(version, tizen, webos));
  problems.push(...whatsNewProblems(version, read(WHATS_NEW_FILE), WHATS_NEW_CATALOGS.map((name) => ({ name, text: read(name) }))));

  problems.push(...offerProblems(read(SIGNED_CONFIG_FILE)));

  const storeDir = path.join(ROOT, 'docs', 'store');
  const storeFiles = readdirSync(storeDir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => ({ name: `docs/store/${name}`, text: readFileSync(path.join(storeDir, name), 'utf8') }));
  problems.push(...storePlaceholderProblems(storeFiles));

  const tracked = git(['ls-files', '-z']).split('\0').filter((f) => f !== '' && existsSync(path.join(ROOT, f)));
  problems.push(...trackedFileProblems(tracked));
  for (const file of tracked) {
    const size = statSync(path.join(ROOT, file)).size;
    if (size > MAX_TRACKED_BYTES && !SKIP_CONTENT.test(file)) problems.push(`${file} is ${(size / 1048576).toFixed(1)} MB (the limit for a tracked file is 5 MB)`);
    else if (TEXT_FILE.test(file) && !SKIP_CONTENT.test(file)) problems.push(...contentProblems(file, read(file)));
  }

  if (!values['no-build']) {
    console.log('build:tv --release ...');
    const started = Date.now();
    const build = spawnSync('pnpm', ['build:tv', '--release'], { cwd: ROOT, stdio: 'inherit', shell: true });
    if (build.status !== 0) problems.push('pnpm build:tv --release failed (see its output above)');
    else {
      const { id } = checkAppinfo(fillTemplate(webos, version), version);
      const dist = path.join(ROOT, PACKAGES_DIR);
      problems.push(...packageNameProblems(existsSync(dist) ? readdirSync(dist) : [], id, version));
      // The .wgt's name carries no version: only one this build wrote counts.
      const wgt = path.join(dist, 'Lablo.wgt');
      const fresh = existsSync(wgt) && statSync(wgt).mtimeMs >= started;
      notes.push(fresh ? `Tizen Lablo.wgt built in ${PACKAGES_DIR}` : 'Tizen Lablo.wgt not built by this run (needs the Tizen CLI on PATH and TIZEN_SIGNING_PROFILE)');
    }
  } else notes.push('build skipped (--no-build): budgets and packages not checked');

  console.log(`\nLablo release check, version ${version}`);
  for (const note of notes) console.log(`  note: ${note}`);
  if (problems.length === 0) {
    console.log('  OK: nothing blocks a release.');
    return;
  }
  console.log(`  ${problems.length} problem(s):`);
  for (const problem of problems) console.log(`   - ${problem}`);
  process.exitCode = 1;
}

main();
