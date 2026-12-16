import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * No text becomes markup or code (RELAY step 98e1). The website, the panel and the TV app put
 * texts on the screen through React and Preact, which write them as text; a playlist's names, a
 * provider's answers and what people type never become HTML. This test keeps it so.
 *
 * The scan: each tracked source file of the apps and the packages (ts, tsx, js, html), their
 * tests and e2e left out. A use that is safe goes into `ALLOWED` with its reason.
 */

/** What turns text into markup or code, as it is written in a source file. */
const RAW: readonly (readonly [name: string, pattern: RegExp])[] = [
  ['dangerouslySetInnerHTML', /\bdangerouslySetInnerHTML\b/],
  ['innerHTML or outerHTML', /\b(?:inner|outer)HTML\b/],
  ['insertAdjacentHTML', /\binsertAdjacentHTML\b/],
  ['setHTML', /\bsetHTML(?:Unsafe)?\s*\(/],
  ['document.write', /\bdocument\s*\.\s*write(?:ln)?\b/],
  ['createContextualFragment', /\bcreateContextualFragment\b/],
  ['parseFromString', /\bparseFromString\b/],
  ['srcdoc', /\bsrcdoc\b/i],
  ['eval', /\beval\s*\(/],
  ['Function', /\bnew\s+Function\s*\(/],
  ['a timer given text', /\bset(?:Timeout|Interval)\s*\(\s*['"`]/],
  ['a javascript: address', /['"`]\s*javascript:/i],
];

/** `file: name` of each use that is safe, with its reason. */
const ALLOWED: ReadonlyMap<string, string> = new Map<string, string>();

const ROOT = path.resolve(import.meta.dirname, '..');
const SCANNED = /^(?:apps|packages)\/.+\.(?:ts|tsx|js|mjs|html)$/;
const TESTS = /(?:^|\/)(?:test|e2e)\/|\.test\.tsx?$/;

/** Each use in `text`: its line and what it is. */
function rawIn(text: string): { line: number; name: string }[] {
  return text.split('\n').flatMap((line, i) => RAW.filter(([, pattern]) => pattern.test(line)).map(([name]) => ({ line: i + 1, name })));
}

/** The tracked files the scan reads. */
function scannedFiles(): string[] {
  const tracked = execFileSync('git', ['ls-files', '-z', '--', 'apps', 'packages'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return tracked.split('\0').filter((file) => SCANNED.test(file) && !TESTS.test(file));
}

/** A tracked file's text (empty once deleted from the working tree). */
function readTracked(file: string): string {
  try {
    return readFileSync(path.join(ROOT, file), 'utf8');
  } catch {
    return '';
  }
}

describe('raw HTML (RELAY step 98e1)', () => {
  it('finds each way of writing it', () => {
    const uses: readonly (readonly [string, string])[] = [
      ['<p dangerouslySetInnerHTML={{ __html: name }} />', 'dangerouslySetInnerHTML'],
      ['box.innerHTML = name;', 'innerHTML or outerHTML'],
      ["box['outerHTML'] = name;", 'innerHTML or outerHTML'],
      ["box.insertAdjacentHTML('beforeend', name);", 'insertAdjacentHTML'],
      ['box.setHTMLUnsafe(name);', 'setHTML'],
      ['box.setHTML(name);', 'setHTML'],
      ['document.write(name);', 'document.write'],
      ['document.writeln(name);', 'document.write'],
      ['range.createContextualFragment(name);', 'createContextualFragment'],
      ["new DOMParser().parseFromString(name, 'text/html');", 'parseFromString'],
      ['<iframe srcDoc={name} />', 'srcdoc'],
      ['eval(name);', 'eval'],
      ["new Function('a', name);", 'Function'],
      ["setTimeout('go()', 5);", 'a timer given text'],
      ['setInterval(`go(${name})`, 5);', 'a timer given text'],
      ["href = 'javascript:go()';", 'a javascript: address'],
    ];
    for (const [text, name] of uses) expect(rawIn(`const a = 1;\n${text}`), text).toEqual([{ line: 2, name }]);
    // Each way on the list has an example here.
    expect(new Set(uses.map(([, name]) => name))).toEqual(new Set(RAW.map(([name]) => name)));
  });

  it('leaves other code alone', () => {
    for (const text of ['box.textContent = name;', 'retrieval(name);', 'setTimeout(() => go(), 5);', 'setTimeout(go, 5);', 'stream.write(name);', "type Text = 'text/html';", 'the `new Function` one classic zod uses']) {
      expect(rawIn(text), text).toEqual([]);
    }
  });

  it('finds none in the website, the panel, the TV app and the packages', () => {
    const files = scannedFiles();
    for (const file of ['apps/web/src/phone/PhonePage.tsx', 'apps/admin/src/server/access-keys.ts', 'apps/tv/src/platform.ts', 'apps/tv/index.html', 'packages/ui/src/index.ts', 'packages/protocol/src/check-samples.ts']) {
      expect(files).toContain(file);
    }
    for (const file of files) expect(TESTS.test(file), file).toBe(false);
    const found = files.flatMap((file) => rawIn(readTracked(file)).map(({ line, name }) => ({ use: `${file}: ${name}`, at: `${file}:${line}: ${name}` })));
    expect(found.filter(({ use }) => !ALLOWED.has(use)).map(({ at }) => at)).toEqual([]);
    // An entry whose use is gone is taken off the list.
    for (const use of ALLOWED.keys()) expect(found.map((one) => one.use)).toContain(use);
  });
});
