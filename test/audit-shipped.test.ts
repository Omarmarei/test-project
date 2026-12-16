// RELAY step 98e2: the check that no known hole reaches what ships (.github/scripts/audit-shipped.mjs),
// on answers shaped like `pnpm list --json` and `pnpm audit --json`, and the actions CI runs.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ALLOWED, packagesOf, SHIPPED, shippedHoles } from '../.github/scripts/audit-shipped.mjs';

const root = join(import.meta.dirname, '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

const site = {
  name: '@lablo/site',
  dependencies: {
    next: { version: '16.0.0', optionalDependencies: { sharp: { version: '0.34.0', dependencies: { semver: { version: '7.8.5' } } } } },
    renamed: { from: 'left-pad', version: '1.0.0' },
    '@lablo/shared': { version: 'link:../../packages/shared' },
  },
};
const shared = { name: '@lablo/shared', dependencies: { fflate: { version: '0.8.3' } } };

const advisory = (module_name: string, versions: readonly string[], github_advisory_id = `GHSA-${module_name}`) => ({
  module_name,
  severity: 'high',
  title: `${module_name} has a hole`,
  patched_versions: '>=9.0.0',
  github_advisory_id,
  findings: versions.map((version) => ({ version })),
});
const report = (...advisories: ReturnType<typeof advisory>[]) => ({ advisories: Object.fromEntries(advisories.map((each, index) => [String(index), each])) });

describe('the packages that ship', () => {
  it('are the projects’ dependencies to the end, optional and renamed ones too, each with a way to it', () => {
    expect([...packagesOf([site, shared])]).toStrictEqual([
      ['next@16.0.0', '@lablo/site > next@16.0.0'],
      ['sharp@0.34.0', '@lablo/site > next@16.0.0 > sharp@0.34.0'],
      ['semver@7.8.5', '@lablo/site > next@16.0.0 > sharp@0.34.0 > semver@7.8.5'],
      ['left-pad@1.0.0', '@lablo/site > left-pad@1.0.0'],
      ['@lablo/shared@link:../../packages/shared', '@lablo/site > @lablo/shared@link:../../packages/shared'],
      ['fflate@0.8.3', '@lablo/shared > fflate@0.8.3'],
    ]);
  });

  it('come from every app but the mock provider, and every package', () => {
    const apps = readdirSync(join(root, 'apps')).filter((app) => app !== 'mock-provider');
    expect([...SHIPPED].sort()).toStrictEqual([...apps.map((app) => `./apps/${app}`), './packages/*'].sort());
  });
});

describe('the holes in what ships', () => {
  const shipped = packagesOf([site, shared]);

  it('are the ones in a shipped package at the version that ships', () => {
    const holes = shippedHoles(report(advisory('semver', ['6.3.1', '7.8.5']), advisory('tar', ['7.5.22']), advisory('fflate', ['0.8.2'])), shipped);
    expect(holes).toStrictEqual([
      {
        id: 'GHSA-semver',
        what: 'semver@7.8.5',
        severity: 'high',
        title: 'semver has a hole',
        fix: '>=9.0.0',
        through: '@lablo/site > next@16.0.0 > sharp@0.34.0 > semver@7.8.5',
      },
    ]);
  });

  it('hold core-js, which the TV build puts into the bundles', () => {
    expect(shippedHoles(report(advisory('core-js', ['3.51.0'])), shipped).map((hole) => hole.through)).toStrictEqual(['the TV build > core-js@3.51.0']);
  });

  it('leave out one allowed by its advisory, and no other', () => {
    const both = report(advisory('semver', ['7.8.5'], 'GHSA-known'), advisory('fflate', ['0.8.3'], 'GHSA-new'));
    expect(shippedHoles(both, shipped, { 'GHSA-known': 'the range is ours' }).map((hole) => hole.id)).toStrictEqual(['GHSA-new']);
    for (const reason of Object.values(ALLOWED)) expect(reason.length).toBeGreaterThan(20);
  });
});

describe('the script', () => {
  // A stand-in pnpm, first on the PATH, that gives `pnpm list` and `pnpm audit` a test's answers.
  let bin = '';
  beforeAll(() => {
    bin = mkdtempSync(join(tmpdir(), 'lablo-audit-'));
    writeFileSync(
      join(bin, 'fake.mjs'),
      "import { readFileSync } from 'node:fs';\nimport { join } from 'node:path';\nconst [command] = process.argv.slice(2);\nprocess.stdout.write(readFileSync(join(import.meta.dirname, `${command}.json`), 'utf8'));\nprocess.exit(command === 'audit' ? 1 : 0);\n",
    );
    writeFileSync(join(bin, 'pnpm.cmd'), '@node "%~dp0fake.mjs" %*\r\n');
    writeFileSync(join(bin, 'pnpm'), '#!/bin/sh\nexec node "$(dirname "$0")/fake.mjs" "$@"\n', { mode: 0o755 });
  });
  afterAll(() => rmSync(bin, { recursive: true, force: true }));

  const many = { name: '@lablo/many', dependencies: Object.fromEntries(Array.from({ length: 60 }, (_, index) => [`package-${index}`, { version: '1.0.0' }])) };
  function run(projects: unknown, audit: string): { status: number | null; out: string } {
    writeFileSync(join(bin, 'list.json'), JSON.stringify(projects));
    writeFileSync(join(bin, 'audit.json'), audit);
    const key = Object.keys(process.env).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH';
    const done = spawnSync(process.execPath, [join(root, '.github/scripts/audit-shipped.mjs')], { encoding: 'utf8', env: { ...process.env, [key]: `${bin}${delimiter}${process.env[key] ?? ''}` } });
    return { status: done.status, out: done.stdout + done.stderr };
  }

  it('fails with the hole, its fix and the way to it', () => {
    const { status, out } = run([site, many], JSON.stringify(report(advisory('semver', ['7.8.5']))));
    expect(out).toContain('semver@7.8.5 (high): semver has a hole. Fixed in >=9.0.0. GHSA-semver\n  @lablo/site > next@16.0.0 > sharp@0.34.0 > semver@7.8.5');
    expect(status).toBe(1);
  });

  it('passes when the only holes are in the tools', () => {
    const { status, out } = run([site, many], JSON.stringify(report(advisory('tar', ['7.5.22']))));
    expect(out).toContain('No known hole in the 65 packages that ship.');
    expect(status).toBe(0);
  });

  it('passes with a warning when npm can’t be asked, and fails when the shipped packages can’t be listed', () => {
    for (const answer of [JSON.stringify({ error: { code: 'pnpm', message: 'fetch failed' } }), '']) {
      const { status, out } = run([site, many], answer);
      expect(out).toContain('::warning title=Known holes not checked::');
      expect(status).toBe(0);
    }
    expect(run([site], JSON.stringify(report())).status).toBe(1);
  });
});

describe('CI', () => {
  it('asks in its lint part', () => {
    expect(read('package.json')).toContain('"audit:shipped": "node .github/scripts/audit-shipped.mjs"');
    expect(read('.github/workflows/ci.yml')).toMatch(/- if: matrix\.part == 'lint'\n {8}run: pnpm audit:shipped\n/);
  });

  it('runs other people’s actions by commit, with the version beside it', () => {
    const files = execFileSync('git', ['ls-files', '.github'], { cwd: root, encoding: 'utf8' }).split('\n').filter((file) => /\.ya?ml$/.test(file));
    const uses = files.flatMap((file) => [...read(file).matchAll(/^\s*(?:- )?uses:\s*(.*)$/gm)].map((match) => `${file}: ${match[1] ?? ''}`));
    expect(uses.length).toBeGreaterThan(40);
    expect(uses.filter((line) => !/: (?:\.\/\.github\/actions\/[\w-]+|[\w-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+)$/.test(line))).toStrictEqual([]);
    // One commit for each action: a bump moves every use of it.
    const pins = new Set(uses.flatMap((line) => /: ([\w-]+\/[\w-]+)(?:\/[\w-]+)?(@\S+ # \S+)$/.exec(line)?.slice(1, 3).join('') ?? []));
    expect(pins.size).toBe(new Set([...pins].map((pin) => pin.split('@')[0])).size);
  });
});
