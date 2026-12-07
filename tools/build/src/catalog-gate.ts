import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The release check of the drafted catalogs (RELAY step 84c): `pnpm build:tv --release` (and step
 * 45's release checklist) refuses to build while a catalog is still the draft that waits for its
 * native reviewer (step 84h), as legal-gate.ts refuses the legal text's draft for counsel.
 *
 * A drafted catalog carries its mark in its own file, `export const CATALOG_DRAFT = true;`; the
 * reviewer's pass sets it to `false`. The file is read as text (this tool imports no workspace
 * package). A catalog joins `DRAFTED_CATALOGS` in the step that drafts it (fr.ts in 84c, es.ts in
 * 84d, the French and Spanish help in 84e1, the website's French and Spanish in 84e2: the site is
 * the TV's buy page and phone remote, so a TV release waits for its review too, as for the legal
 * text they share).
 */

/** The drafted catalogs, from the repo's root. */
export const DRAFTED_CATALOGS: readonly string[] = [
  'apps/tv/src/i18n/fr.ts',
  'apps/tv/src/i18n/es.ts',
  'apps/tv/src/i18n/help-fr.ts',
  'apps/tv/src/i18n/help-es.ts',
  'apps/web/src/phone/catalog-fr.ts',
  'apps/web/src/phone/catalog-es.ts',
];

/** What stops a release in `source` (the catalog `file`'s text); [] when nothing does. */
export function catalogReleaseProblems(file: string, source: string): string[] {
  const flag = /export const CATALOG_DRAFT\s*=\s*(true|false)\s*;/.exec(source);
  if (flag === null) return [`${file} has no \`export const CATALOG_DRAFT = true|false;\``];
  if (flag[1] === 'true') return [`${file} is still the draft for native review (CATALOG_DRAFT is true): the reviewer's pass sets it to false (RELAY step 84h)`];
  return [];
}

/** The check on the repo at `root`: every drafted catalog. */
export function checkCatalogRelease(root: string, files: readonly string[] = DRAFTED_CATALOGS): string[] {
  const problems: string[] = [];
  for (const file of files) problems.push(...catalogReleaseProblems(file, readFileSync(path.join(root, file), 'utf8')));
  return problems;
}
