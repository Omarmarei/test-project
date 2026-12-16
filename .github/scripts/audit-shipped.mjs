// No known hole in what ships (RELAY step 98e2; docs/runbooks/repo-guards.md, "Known holes"):
// npm's list of known holes (`pnpm audit`), kept to the packages the shipped code depends on. Ships:
// the TV app, the website, the panel, the relay and every package they share, each with its
// `dependencies` to the end; and core-js, whose polyfills the TV build puts into the bundles.
// The tools, the tests and the mock provider run on our own files only, so a hole there is no
// reason to stop a pull request: `pnpm audit` shows those.
//
//   pnpm audit:shipped
//
// Exits 1 with one line per hole. When npm can't be asked it says so and exits 0: a pull request
// doesn't wait for npm. `test/audit-shipped.test.ts` tests it; CI's lint part runs it.

import { execSync } from 'node:child_process';
import console from 'node:console';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/**
 * @typedef {{ from?: string, version: string, dependencies?: Record<string, Listed>, optionalDependencies?: Record<string, Listed> }} Listed
 *   A package in `pnpm list --json`: `from` is its own name when a dependency renames it.
 * @typedef {{ name: string, dependencies?: Record<string, Listed>, optionalDependencies?: Record<string, Listed> }} Project
 * @typedef {{ module_name: string, severity: string, title: string, patched_versions: string, github_advisory_id: string, findings: readonly { version: string }[] }} Advisory
 * @typedef {{ id: string, what: string, severity: string, title: string, fix: string, through: string }} Hole
 */

/** The workspace packages whose code ships. */
export const SHIPPED = ['./apps/tv', './apps/web', './apps/admin', './apps/relay', './packages/*'];

/** Packages a build tool puts into shipped files. */
export const BUNDLED = ['core-js'];

/**
 * Holes that stay, by advisory, each with why it can't be used here. Only for one with no fixed version.
 * @type {Readonly<Record<string, string>>}
 */
export const ALLOWED = {};

/**
 * Every package the projects depend on, as `name@version`, with the first way to it.
 * @param {readonly Project[]} projects
 * @returns {Map<string, string>}
 */
export function packagesOf(projects) {
  /** @type {Map<string, string>} */
  const found = new Map();
  /**
   * @param {Pick<Project, 'dependencies' | 'optionalDependencies'>} node
   * @param {string} way
   */
  const walk = (node, way) => {
    for (const [name, listed] of Object.entries({ ...node.dependencies, ...node.optionalDependencies })) {
      const key = `${listed.from ?? name}@${listed.version}`;
      const here = `${way} > ${key}`;
      if (!found.has(key)) found.set(key, here);
      walk(listed, here);
    }
  };
  for (const project of projects) walk(project, project.name);
  return found;
}

/**
 * The holes in `shipped` (or in a `BUNDLED` package) that `allowed` doesn't name.
 * @param {{ advisories: Readonly<Record<string, Advisory>> }} report `pnpm audit --json`
 * @param {ReadonlyMap<string, string>} shipped
 * @param {Readonly<Record<string, string>>} [allowed]
 * @returns {Hole[]}
 */
export function shippedHoles(report, shipped, allowed = ALLOWED) {
  /** @type {Hole[]} */
  const holes = [];
  for (const advisory of Object.values(report.advisories)) {
    if (Object.hasOwn(allowed, advisory.github_advisory_id)) continue;
    for (const { version } of advisory.findings) {
      const what = `${advisory.module_name}@${version}`;
      const through = shipped.get(what) ?? (BUNDLED.includes(advisory.module_name) ? `the TV build > ${what}` : undefined);
      if (through === undefined) continue;
      holes.push({ id: advisory.github_advisory_id, what, severity: advisory.severity, title: advisory.title, fix: advisory.patched_versions, through });
    }
  }
  return holes;
}

/**
 * A command's JSON, whatever its exit code (`pnpm audit` exits 1 when it finds something).
 * @param {string} command
 * @returns {unknown}
 */
function json(command) {
  let text;
  try {
    text = execSync(command, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (error) {
    text = String(/** @type {{ stdout?: unknown }} */ (error).stdout ?? '');
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function main() {
  const projects = json(`pnpm list --prod --json --depth Infinity ${SHIPPED.map((path) => `--filter "${path}"`).join(' ')}`);
  const shipped = packagesOf(Array.isArray(projects) ? projects : []);
  // Next, Preact and the rest: an empty list means the question was wrong, not that nothing ships.
  if (shipped.size < 50) {
    console.error(`::error title=The shipped packages can't be listed::pnpm list named ${shipped.size}. Run pnpm install first.`);
    process.exit(1);
  }
  const report = /** @type {{ advisories?: Record<string, Advisory> } | null} */ (json('pnpm audit --prod --json'));
  if (report?.advisories === undefined) {
    console.log('::warning title=Known holes not checked::npm could not be asked for its list of known holes. The next run asks again.');
    return;
  }
  const holes = shippedHoles({ advisories: report.advisories }, shipped);
  for (const hole of holes) console.error(`${hole.what} (${hole.severity}): ${hole.title}. Fixed in ${hole.fix}. ${hole.id}\n  ${hole.through}`);
  if (holes.length > 0) {
    console.error(`${holes.length} known holes in what ships: raise the version, or add it to overrides in pnpm-workspace.yaml (docs/runbooks/repo-guards.md, "Known holes").`);
    process.exit(1);
  }
  console.log(`No known hole in the ${shipped.size} packages that ship.`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
