import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * The release check of the legal text (RELAY step 40d): `pnpm build:tv --release` (and step 45's
 * release checklist, which calls `checkLegalRelease`) refuses to build while the legal text is
 * still the draft for counsel.
 *
 * It reads the files as text (this tool imports no workspace package). Since step 84e1 the text is
 * in parts: `packages/protocol/src/legal-common.ts` holds the flag, `LEGAL_DRAFT`, which must be
 * `false`, and each language has its own file (`legal-en.ts`, `legal-ar.ts`, `legal-fr.ts`,
 * `legal-es.ts`), put together by `legal.ts`. No text in any of them may still carry a placeholder
 * sentence that waits for counsel, in any of the languages (step 84e3: each draft's own words). Counsel's final text removes both; the draft's own mark stays defined in
 * legal-common.ts but is shown only while `LEGAL_DRAFT` is true.
 */

/** The file with the flag, from the repo's root. */
export const LEGAL_FILE = 'packages/protocol/src/legal-common.ts';

/** The folder of the legal text's files (every `legal*.ts` there but the tests). */
export const LEGAL_DIR = 'packages/protocol/src/';

/**
 * Phrases only the draft carries, in each language (the placeholders' words and the draft's mark),
 * matched whatever their case: a final text has none of them.
 */
export const DRAFT_PHRASES: readonly string[] = [
  'before launch',
  'will be named',
  'Draft for counsel',
  'قبل الإطلاق',
  'النص النهائي',
  'مسودة للمراجعة القانونية',
  'avant le lancement',
  'texte final',
  'Ébauche pour révision juridique',
  'antes del lanzamiento',
  'texto final',
  'Borrador para revisión legal',
];

/** The legal text's files among a folder's names, sorted: `legal*.ts` but the tests. */
export function legalTextFiles(names: readonly string[]): string[] {
  return names.filter((name) => name.startsWith('legal') && name.endsWith('.ts') && !name.endsWith('.test.ts')).sort();
}

/** The placeholders `source` (the text of `file`) still carries; [] when none. */
export function draftPhraseProblems(file: string, source: string): string[] {
  // The draft's mark is defined in legal-common.ts: look for the phrases outside its own line and comments.
  const lines = source.split('\n').filter((line) => !/^\s*(\/\*|\*|\/\/)/.test(line) && line.indexOf('LEGAL_DRAFT_MARK') === -1);
  const text = lines.join('\n').toLowerCase();
  return DRAFT_PHRASES.filter((phrase) => text.indexOf(phrase.toLowerCase()) !== -1).map((phrase) => `${file} still says "${phrase}": a placeholder that waits for counsel`);
}

/** What stops a release in `source` (the flag file's text); [] when nothing does. */
export function legalReleaseProblems(source: string): string[] {
  const problems: string[] = [];
  const flag = /export const LEGAL_DRAFT\s*=\s*(true|false)\s*;/.exec(source);
  if (flag === null) problems.push(`${LEGAL_FILE} has no \`export const LEGAL_DRAFT = true|false;\``);
  else if (flag[1] === 'true') problems.push(`${LEGAL_FILE} is still the draft for counsel (LEGAL_DRAFT is true): counsel's text replaces it and sets it to false`);
  return problems.concat(draftPhraseProblems(LEGAL_FILE, source));
}

/** The check on the repo at `root`: the flag, then every legal file's placeholders. */
export function checkLegalRelease(root: string): string[] {
  const problems = legalReleaseProblems(readFileSync(path.join(root, LEGAL_FILE), 'utf8'));
  for (const name of legalTextFiles(readdirSync(path.join(root, LEGAL_DIR)))) {
    const file = `${LEGAL_DIR}${name}`;
    if (file !== LEGAL_FILE) problems.push(...draftPhraseProblems(file, readFileSync(path.join(root, file), 'utf8')));
  }
  return problems;
}
