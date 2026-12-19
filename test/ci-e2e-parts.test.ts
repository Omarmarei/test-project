// The e2e's parts in CI (RELAY step 95a, .github/scripts/e2e-parts.mjs): every spec runs in
// exactly one part, each part's files are its config's specs, and the parts that open dist/ build.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Part } from '../.github/scripts/e2e-parts.mjs';
import { commandsFor, PARTS as parts } from '../.github/scripts/e2e-parts.mjs';

const root = join(import.meta.dirname, '..');
const specsIn = (dir: string) =>
  readdirSync(join(root, dir))
    .filter((name) => name.endsWith('.spec.ts'))
    .map((name) => `${dir}/${name}`);

/** playwright.config.ts's chromium specs: what `verify`'s e2e parts must run between them. */
async function chromiumSpecs(): Promise<string[]> {
  const { default: config } = await import('../playwright.config');
  const ignored = config.projects?.find((p) => p.name === 'chromium')?.testIgnore;
  if (!(ignored instanceof RegExp)) throw new Error('expected one testIgnore pattern on the chromium project');
  return specsIn('e2e').filter((file) => !ignored.test(file));
}

/** playwright.web.config.ts's specs, from its text (importing it asks for a database, as in ci-changes.test.ts). */
function webSpecs(): string[] {
  const text = readFileSync(join(root, 'playwright.web.config.ts'), 'utf8');
  const matches = [...text.matchAll(/testMatch: \/((?:\\.|[^/\n])+)\/([a-z]*)/g)].map((m) => new RegExp(m[1] ?? '', m[2]));
  // The `phone` project: every spec in its testDir.
  expect(text).toContain("{ name: 'phone', testDir: 'apps/web/e2e',");
  return [...specsIn('e2e').filter((file) => matches.some((m) => m.test(file))), ...specsIn('apps/web/e2e')];
}

/**
 * What is wrong with how `config`'s parts cover `specs`: a spec in no part, or in two (a file
 * split by title counts once when its parts are one pattern's `grep` and `grepInvert`), or a
 * part's file that isn't one of the specs.
 */
function coverageProblems(specs: readonly string[], config: Part['config']): string[] {
  const mine = Object.entries(parts).filter(([, part]) => part.config === config);
  const problems: string[] = [];
  for (const spec of specs) {
    const holders = mine.filter(([, part]) => part.files.includes(spec));
    const plain = holders.filter(([, part]) => part.grep === undefined && part.grepInvert === undefined);
    const split = holders.filter(([, part]) => part.grep !== undefined || part.grepInvert !== undefined);
    const halves = split.length === 2 && split.some(([, a]) => split.some(([, b]) => a.grep !== undefined && a.grep === b.grepInvert));
    if (holders.length === 0) problems.push(`${spec} is in no part`);
    else if (!(plain.length === 1 && split.length === 0) && !(plain.length === 0 && halves)) problems.push(`${spec} is in ${holders.map(([name]) => name).join(' and ')}`);
  }
  for (const [name, part] of mine) for (const file of part.files) if (!specs.includes(file)) problems.push(`${name} names ${file}, not one of its config's specs`);
  return problems;
}

describe('the e2e parts (step 95a)', () => {
  it('run every chromium spec in exactly one part, and text-fit in two halves by title', async () => {
    const specs = await chromiumSpecs();
    expect(specs.length).toBeGreaterThan(100);
    expect(specs).toContain('e2e/text-fit.spec.ts');
    expect(specs).not.toContain('e2e/live-throttled.spec.ts');
    expect(coverageProblems(specs, 'tv')).toEqual([]);
    // A new spec in no part, a file listed twice, and a stale name are each reported.
    expect(coverageProblems([...specs, 'e2e/new-screen.spec.ts'], 'tv')).toEqual(['e2e/new-screen.spec.ts is in no part']);
    expect(coverageProblems(specs.filter((file) => file !== 'e2e/home.spec.ts'), 'tv')).toEqual(["e2e 3/4 names e2e/home.spec.ts, not one of its config's specs"]);
    expect(parts['text-fit 1/2']?.grep).toBe(parts['text-fit 2/2']?.grepInvert);
  });

  it('run every touch spec in exactly one part, after its chromium files (step 102e1)', async () => {
    const { default: config } = await import('../playwright.config');
    const match = config.projects?.find((p) => p.name === 'touch')?.testMatch;
    if (!(match instanceof RegExp)) throw new Error('expected one testMatch pattern on the touch project');
    const touchSpecs = readdirSync(join(root, 'e2e'))
      .map((name) => `e2e/${name}`)
      .filter((file) => match.test(file));
    expect(touchSpecs).toContain('e2e/touch-kit.touch.ts');
    // No chromium spec is a touch spec, and the reverse.
    expect((await chromiumSpecs()).filter((file) => match.test(file))).toEqual([]);
    const listed = Object.values(parts).flatMap((part) => part.touch ?? []);
    expect([...listed].sort()).toEqual(touchSpecs);
    for (const [name, part] of Object.entries(parts)) {
      if (part.touch === undefined) continue;
      expect(part.config, name).toBe('tv');
      const runs = commandsFor(name) as string[][];
      expect(runs[runs.length - 1]?.slice(2), name).toEqual(['test', '--project=touch', ...part.touch]);
    }
  });

  it("run every e2e:web spec in exactly one part", () => {
    const specs = webSpecs();
    for (const spec of ['e2e/sync-tvs-api.spec.ts', 'e2e/remote-page-api.spec.ts', 'e2e/no-plaintext.spec.ts', 'apps/web/e2e/phone.spec.ts']) expect(specs).toContain(spec);
    expect(specs).not.toContain('e2e/licence-two-tvs.spec.ts');
    expect(coverageProblems(specs, 'web')).toEqual([]);
    // The helper tests (`tv-helpers`) and sync-tvs-api in one part, the remote page in the other.
    expect(parts['web 1/2']?.files).toEqual(expect.arrayContaining(['e2e/phone-remote-api.spec.ts', 'e2e/helper-no-plaintext.spec.ts', 'e2e/sync-tvs-api.spec.ts']));
    expect(parts['web 2/2']?.files).toContain('e2e/remote-page-api.spec.ts');
  });

  it('name each file so that Playwright matches it alone', async () => {
    // Playwright reads each file argument as a case-insensitive pattern searched in the spec's path.
    const candidates = { tv: await chromiumSpecs(), web: webSpecs() };
    for (const [name, part] of Object.entries(parts)) {
      for (const file of part.files) {
        const pattern = new RegExp(file, 'i');
        expect(candidates[part.config].filter((spec) => pattern.test(spec)), `${name}: ${file}`).toEqual([file]);
      }
    }
  });

  it('build the TV apps first in each part whose specs open dist/, and only there', () => {
    const opensDist = (file: string) => /\.\.\/dist\//.test(readFileSync(join(root, file), 'utf8'));
    for (const [name, part] of Object.entries(parts)) {
      const needs = part.config === 'tv' && part.files.some(opensDist);
      expect(part.build === true, name).toBe(needs);
    }
    expect(parts['e2e 1/4']?.files).toEqual(expect.arrayContaining(['e2e/tv-bundle.spec.ts', 'e2e/config-gate.spec.ts', 'e2e/lab.spec.ts', 'e2e/crypto-vectors.spec.ts']));
  });

  it('run Playwright on the part with its config, files and title filter', () => {
    const [build, run] = commandsFor('e2e 1/4') as string[][];
    expect(build).toEqual(['pnpm', 'build:tv']);
    expect(run?.slice(2, 4)).toEqual(['test', '--project=chromium']);
    expect(run?.[1]).toMatch(/@playwright[\\/]test[\\/]cli\.js$/);
    expect(run?.slice(4)).toEqual(parts['e2e 1/4']?.files);
    const textFit = commandsFor('text-fit 2/2') as string[][];
    expect(textFit).toHaveLength(1);
    expect(textFit[0]?.slice(4)).toEqual(['e2e/text-fit.spec.ts', '--grep-invert', '\\((en-US|fr-CA), ']);
    expect((commandsFor('web 2/2') as string[][])[0]?.slice(2, 5)).toEqual(['test', '-c', 'playwright.web.config.ts']);
    expect(() => commandsFor('e2e 1/3')).toThrow(/No e2e part "e2e 1\/3"/);
  });

  it("are the parts ci.yml's matrices run", () => {
    const workflow = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
    const job = (id: string) => new RegExp(`\\n {2}${id}:\\n([\\s\\S]*?)(?=\\n {2}[\\w-]+:\\n|$)`).exec(workflow)?.[1] ?? '';
    const named = (text: string) => [...text.matchAll(/^ {10}- part: (.+)$/gm)].map((m) => m[1]);
    const ofConfig = (config: Part['config']) => Object.keys(parts).filter((name) => parts[name]?.config === config);
    expect(named(job('verify')).filter((name) => name !== 'lint' && name !== 'unit' && name !== 'e2e throttled')).toEqual(ofConfig('tv'));
    expect(named(job('web'))).toEqual(ofConfig('web'));
    for (const id of ['verify', 'web']) expect(job(id)).toContain('run: node .github/scripts/e2e-parts.mjs "$PART"');
  });
});
