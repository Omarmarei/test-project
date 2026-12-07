import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DRAFTED_CATALOGS, catalogReleaseProblems, checkCatalogRelease } from './catalog-gate';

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

describe('the catalogs release check', () => {
  it('names the drafted catalogs: French (84c)', () => {
    expect(DRAFTED_CATALOGS).toEqual(['apps/tv/src/i18n/fr.ts']);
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

  it('judges the real files as they are: French is refused while it is the draft', () => {
    const root = path.resolve(import.meta.dirname, '../../..');
    const draft = /export const CATALOG_DRAFT = true;/.test(readFileSync(path.join(root, 'apps/tv/src/i18n/fr.ts'), 'utf8'));
    const problems = checkCatalogRelease(root);
    expect(problems.length > 0).toBe(draft);
    if (draft) expect(problems[0]).toContain('apps/tv/src/i18n/fr.ts is still the draft for native review');
    expect(checkCatalogRelease(root, [])).toEqual([]);
  });

  it('stops `build:tv --release` before it builds anything while French is a draft', () => {
    const root = path.resolve(import.meta.dirname, '../../..');
    const draft = /export const CATALOG_DRAFT = true;/.test(readFileSync(path.join(root, 'apps/tv/src/i18n/fr.ts'), 'utf8'));
    if (!draft) return;
    const run = spawnSync(process.execPath, ['--import', 'tsx', path.join(root, 'tools/build/build-tv.ts'), '--release', '--target', 'vectors', '--skip-package'], { cwd: root, encoding: 'utf8', timeout: 120_000 });
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain('--release refused');
    expect(run.stderr).toContain('apps/tv/src/i18n/fr.ts is still the draft for native review');
    expect(run.stdout).not.toContain('crypto vectors] built');
  }, 150_000);

  it('is one of `release:check`\'s problems while French is a draft', () => {
    const root = path.resolve(import.meta.dirname, '../../..');
    const draft = /export const CATALOG_DRAFT = true;/.test(readFileSync(path.join(root, 'apps/tv/src/i18n/fr.ts'), 'utf8'));
    if (!draft) return;
    const run = spawnSync(process.execPath, ['--import', 'tsx', path.join(root, 'tools/build/release-check.ts'), '--no-build'], { cwd: root, encoding: 'utf8', timeout: 120_000 });
    expect(run.status).not.toBe(0);
    expect(run.stdout).toContain('   - apps/tv/src/i18n/fr.ts is still the draft for native review');
  }, 150_000);
});
