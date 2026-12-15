import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { COUNSEL_FILE, DRAFTED_CATALOGS, catalogReleaseProblems, checkCatalogRelease, counselProblems } from './catalog-gate';

/**
 * The release check of the drafted catalogs (RELAY step 84c): a build with `--release` (and step
 * 45's checklist) refuses while a catalog is still the draft for its native reviewer (step 84h).
 */

const FILE = 'apps/tv/src/i18n/xx.ts';
const REVIEWED = [
  '/** A header comment that says CATALOG_DRAFT = true. */',
  'export const CATALOG_DRAFT = false;',
  "export const XX = { 'a.b': 'c' };",
  '',
].join('\n');

const ROOT = path.resolve(import.meta.dirname, '../../..');
/** The drafted catalogs whose files still carry the mark, as the repo is now. */
const stillDrafts = (): string[] => DRAFTED_CATALOGS.filter((file) => /export const CATALOG_DRAFT = true;/.test(readFileSync(path.join(ROOT, file), 'utf8')));

describe('the catalogs release check', () => {
  it('names the drafted catalogs: French (84c), Spanish (84d), their help (84e1) and the website in both (84e2)', () => {
    expect(DRAFTED_CATALOGS).toEqual([
      'apps/tv/src/i18n/fr.ts',
      'apps/tv/src/i18n/es.ts',
      'apps/tv/src/i18n/help-fr.ts',
      'apps/tv/src/i18n/help-es.ts',
      'apps/web/src/phone/catalog-fr.ts',
      'apps/web/src/phone/catalog-es.ts',
    ]);
  });

  it('passes a reviewed catalog: the flag false', () => {
    expect(catalogReleaseProblems(FILE, REVIEWED)).toEqual([]);
  });

  it('refuses a draft: the flag still true, naming the file', () => {
    const problems = catalogReleaseProblems(FILE, REVIEWED.replace('CATALOG_DRAFT = false', 'CATALOG_DRAFT = true'));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('still the draft for native review');
    expect(problems[0]).toContain(FILE);
  });

  it('refuses a file with no flag, and a flag written another way', () => {
    expect(catalogReleaseProblems(FILE, "export const XX = { 'a.b': 'c' };")).toEqual([`${FILE} has no \`export const CATALOG_DRAFT = true|false;\``]);
    expect(catalogReleaseProblems(FILE, REVIEWED.replace('CATALOG_DRAFT = false', 'CATALOG_DRAFT: boolean = false'))[0]).toContain('has no');
    expect(catalogReleaseProblems(FILE, REVIEWED.replace('export const CATALOG_DRAFT', 'const CATALOG_DRAFT'))[0]).toContain('has no');
  });

  it('takes the flag with other spacing', () => {
    expect(catalogReleaseProblems(FILE, REVIEWED.replace('CATALOG_DRAFT = false', 'CATALOG_DRAFT=false'))).toEqual([]);
    expect(catalogReleaseProblems(FILE, REVIEWED.replace('CATALOG_DRAFT = false', 'CATALOG_DRAFT  =  true'))).toHaveLength(1);
  });

  it('judges the real files as they are: each catalog is refused while it is the draft', () => {
    const waiting = counselProblems(readFileSync(path.join(ROOT, COUNSEL_FILE), 'utf8'));
    const all = checkCatalogRelease(ROOT);
    // After the catalogs, the words that wait for counsel (step 96y).
    expect(all.slice(all.length - waiting.length)).toEqual(waiting);
    const problems = all.slice(0, all.length - waiting.length);
    expect(problems.map((problem) => problem.slice(0, problem.indexOf(' is still the draft for native review')))).toEqual(stillDrafts());
    expect(checkCatalogRelease(ROOT, [])).toEqual(waiting);
  });

  it('refuses each word that waits for counsel, and a list it can’t read (step 96y)', () => {
    const file = (list: string): string => `/** COUNSEL_PENDING: a comment. */\nexport const COUNSEL_PENDING: readonly string[] = [${list}];\n`;
    expect(counselProblems(file(''))).toEqual([]);
    const problems = counselProblems(file("\n  'a.b',\n  'c.d',\n"));
    expect(problems.map((problem) => problem.split(' ')[0])).toEqual(['a.b', 'c.d']);
    expect(problems[0]).toContain('waits for counsel');
    expect(counselProblems('export const PENDING = [];')[0]).toContain('has no');
  });

  it('stops `build:tv --release` before it builds anything while a catalog is a draft, naming each', () => {
    const drafts = stillDrafts();
    if (drafts.length === 0) return;
    const run = spawnSync(process.execPath, ['--import', 'tsx', path.join(ROOT, 'tools/build/build-tv.ts'), '--release', '--target', 'vectors', '--skip-package'], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain('--release refused');
    for (const file of drafts) expect(run.stderr).toContain(`${file} is still the draft for native review`);
    expect(run.stdout).not.toContain('crypto vectors] built');
  }, 150_000);

  it("is one of `release:check`'s problems while a catalog is a draft, naming each", () => {
    const drafts = stillDrafts();
    if (drafts.length === 0) return;
    const run = spawnSync(process.execPath, ['--import', 'tsx', path.join(ROOT, 'tools/build/release-check.ts'), '--no-build'], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
    expect(run.status).not.toBe(0);
    for (const file of drafts) expect(run.stdout).toContain(`   - ${file} is still the draft for native review`);
  }, 150_000);
});
