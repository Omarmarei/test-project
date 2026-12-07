import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DRAFT_PHRASES, LEGAL_DIR, LEGAL_FILE, checkLegalRelease, draftPhraseProblems, legalReleaseProblems, legalTextFiles } from './legal-gate';

/**
 * The release check of the legal text (RELAY step 40d): a build with `--release` (and step 45's
 * checklist) refuses while the text is still the draft for counsel.
 */

const FINAL = [
  '/** A header comment that says Draft for counsel and before launch. */',
  "export const LEGAL_DRAFT = false;",
  "export const LEGAL_DRAFT_MARK = { en: 'Draft for counsel', ar: 'x' };",
  "const TEXT = 'Counsel wrote this.';",
  '',
].join('\n');

describe('the legal release check', () => {
  it('passes counsel\'s final text: the flag false, no placeholder, the draft mark only defined', () => {
    expect(legalReleaseProblems(FINAL)).toEqual([]);
  });

  it('refuses a draft: the flag still true', () => {
    const problems = legalReleaseProblems(FINAL.replace('= false', '= true'));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('still the draft for counsel');
    expect(problems[0]).toContain(LEGAL_FILE);
  });

  it('refuses a file with no flag, and a flag written another way', () => {
    expect(legalReleaseProblems('const x = 1;')[0]).toContain('has no `export const LEGAL_DRAFT = true|false;`');
    expect(legalReleaseProblems(FINAL.replace('LEGAL_DRAFT = false', 'LEGAL_DRAFT: boolean = false'))[0]).toContain('has no');
  });

  it('takes the flag with other spacing', () => {
    expect(legalReleaseProblems(FINAL.replace('LEGAL_DRAFT = false', 'LEGAL_DRAFT=false'))).toEqual([]);
    expect(legalReleaseProblems(FINAL.replace('LEGAL_DRAFT = false', 'LEGAL_DRAFT  =  true'))).toHaveLength(1);
  });

  it('refuses each placeholder sentence that waits for counsel, even with the flag false', () => {
    for (const phrase of DRAFT_PHRASES) {
      const problems = legalReleaseProblems(`${FINAL}const P = 'It ${phrase} here.';\n`);
      expect(problems, phrase).toHaveLength(1);
      expect(problems[0], phrase).toContain(`"${phrase}"`);
    }
    expect(DRAFT_PHRASES).toEqual([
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
    ]);
  });

  it('finds a phrase whatever its case, as a sentence starts it (step 84e3)', () => {
    expect(draftPhraseProblems('x/legal-fr.ts', "const T = 'Avant le lancement, rien.';")).toEqual(['x/legal-fr.ts still says "avant le lancement": a placeholder that waits for counsel']);
    expect(draftPhraseProblems('x/legal-es.ts', "const T = 'ANTES DEL LANZAMIENTO';")).toEqual(['x/legal-es.ts still says "antes del lanzamiento": a placeholder that waits for counsel']);
    expect(draftPhraseProblems('x/legal-fr.ts', "const T = 'ébauche pour révision juridique';")).toHaveLength(1);
    expect(draftPhraseProblems('x/legal-ar.ts', "const T = 'في النص النهائي';")).toHaveLength(1);
  });

  it('names the flag and every phrase at once', () => {
    const problems = legalReleaseProblems(`${FINAL.replace('= false', '= true')}const P = 'before launch, will be named, Draft for counsel';\n`);
    expect(problems).toHaveLength(4);
  });

  it("reads every language's file, the tests aside (step 84e1: the text is in parts)", () => {
    expect(LEGAL_FILE).toBe(`${LEGAL_DIR}legal-common.ts`);
    expect(legalTextFiles(['legal.ts', 'legal-en.ts', 'legal.test.ts', 'legal-common.ts', 'rules.ts', 'legal-fr.ts', 'legal-en.test.ts', 'legal-ar.ts'])).toEqual(['legal-ar.ts', 'legal-common.ts', 'legal-en.ts', 'legal-fr.ts', 'legal.ts']);
    expect(draftPhraseProblems('x/legal-fr.ts', "const T = 'It will be named here.';")).toEqual(['x/legal-fr.ts still says "will be named": a placeholder that waits for counsel']);
    expect(draftPhraseProblems('x/legal-fr.ts', '// will be named\nconst T = 1;')).toEqual([]);
  });

  it("refuses a placeholder in any language's file of a repo, the flag false, and passes the final text", () => {
    const root = mkdtempSync(path.join(tmpdir(), 'legal-gate-'));
    try {
      mkdirSync(path.join(root, LEGAL_DIR), { recursive: true });
      const write = (name: string, text: string): void => writeFileSync(path.join(root, LEGAL_DIR, name), text);
      write('legal-common.ts', FINAL);
      write('legal-en.ts', "const T = 'Counsel wrote this.';\n");
      write('legal.test.ts', "const T = 'It will be named in a test, which is no text.';\n");
      write('rules.ts', "const T = 'before launch, not legal text';\n");
      expect(checkLegalRelease(root)).toEqual([]);
      write('legal-fr.ts', "const T = 'Le texte, avant le lancement.';\n");
      expect(checkLegalRelease(root)).toEqual([`${LEGAL_DIR}legal-fr.ts still says "avant le lancement": a placeholder that waits for counsel`]);
      write('legal-common.ts', FINAL.replace('= false', '= true'));
      expect(checkLegalRelease(root)).toHaveLength(2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('judges the real files as they are: refused exactly while LEGAL_DRAFT is true', () => {
    const root = path.resolve(import.meta.dirname, '../../..');
    const source = readFileSync(path.join(root, LEGAL_FILE), 'utf8');
    const draft = /export const LEGAL_DRAFT = true;/.test(source);
    const problems = checkLegalRelease(root);
    expect(problems.length > 0).toBe(draft);
    if (draft) expect(problems[0]).toContain('still the draft for counsel');
    // The draft text carries its placeholders in every language, so a flag flipped alone still fails.
    const flipped = problems.filter((p) => !p.includes('still the draft for counsel'));
    if (draft) {
      expect(flipped).toContain(`${LEGAL_DIR}legal-en.ts still says "before launch": a placeholder that waits for counsel`);
      expect(flipped).toContain(`${LEGAL_DIR}legal-en.ts still says "will be named": a placeholder that waits for counsel`);
      // Step 84e3: each language's own placeholders, the law and court one and the "before launch" ones.
      for (const [lang, phrases] of [
        ['ar', ['قبل الإطلاق', 'النص النهائي']],
        ['fr', ['avant le lancement', 'texte final']],
        ['es', ['antes del lanzamiento', 'texto final']],
      ] as const) {
        for (const phrase of phrases) expect(flipped).toContain(`${LEGAL_DIR}legal-${lang}.ts still says "${phrase}": a placeholder that waits for counsel`);
      }
    }
    expect(legalReleaseProblems(source.replace('LEGAL_DRAFT = true', 'LEGAL_DRAFT = false'))).toEqual([]);
  });

  it('stops `build:tv --release` before it builds anything while the text is a draft', () => {
    const root = path.resolve(import.meta.dirname, '../../..');
    const draft = /export const LEGAL_DRAFT = true;/.test(readFileSync(path.join(root, LEGAL_FILE), 'utf8'));
    // A release of final text builds for real (minutes): only the refusal is run here.
    if (!draft) return;
    const run = spawnSync(process.execPath, ['--import', 'tsx', path.join(root, 'tools/build/build-tv.ts'), '--release', '--target', 'vectors', '--skip-package'], { cwd: root, encoding: 'utf8', timeout: 120_000 });
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain('--release refused');
    expect(run.stderr).toContain('still the draft for counsel');
    // It stopped first: nothing of the vectors page was built by this run.
    expect(run.stdout).not.toContain('crypto vectors] built');
  }, 150_000);
});
