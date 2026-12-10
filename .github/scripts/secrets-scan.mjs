// What a push or a pull request must not make public (docs/runbooks/repo-guards.md): the lines
// its new commits add, their messages and their author addresses, checked for
// - a value from the local secrets file (`git config lablo.secretsFile`; the hook only, CI has none),
// - a key in a known format (private key, GitHub, AWS, Google, Slack, Resend, `sk-`, a database URL
//   with a password) or a filled `…SECRET=`/`…TOKEN=`/`…KEY=`/`…PASSWORD=` assignment,
// - an IPv4 address outside loopback, TEST-NET and multicast (write a LAN address as 192.168.1.x),
// - an email address outside the example and test domains, lablo.net and GitHub's no-reply,
// - an author or committer address other than GitHub's no-reply,
// - a new `.env` or key file,
// - a doc moved to the private repo Lablo-docs (so the old history can't be pushed back).
// An address, email or assignment that `main` already holds (its files or its commit messages) is
// no new exposure and passes; so does a value listed in `.github/secrets-scan-allow.txt`.
//
//   node .github/scripts/secrets-scan.mjs [--base <rev>] [--secrets-file <path>] <git log revisions…>
//
// e.g. `origin/main..HEAD`; the pre-push hook (.githooks/pre-push) passes `<sha> --not
// --remotes=origin` for a new branch. `--base` defaults to origin/main. Exits 1 with one line per
// problem. A secrets-file value is never printed, only its name.
// `test/secrets-scan.test.ts` tests it, the hook included.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/**
 * @typedef {{ commit: string, file: string, line: number, text: string }} Added
 *   A line a commit adds (`file` and `line` in the new file), or a line of its message (`file` is '').
 * @typedef {{ commit: string, author: string, committer: string, lines: Added[] }} Commit
 * @typedef {{ name: string, value: string }} Secret
 * @typedef {{ secrets: readonly Secret[], allowed: ReadonlySet<string>, isPublic: (value: string) => boolean }} Context
 */

/** Keys in a format nobody writes by accident: never passed for being on main already. */
const KEY_FORMATS = /** @type {const} */ ([
  ['a private key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ['an AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['a Slack token', /\bxox[abprs]-[A-Za-z0-9-]{20,}/],
  ['an API secret key', /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b|\bsk-[A-Za-z0-9_-]{32,}\b/],
]);

/** A Resend key: `re_` and a random part with capitals and digits (a snake_case name has neither). */
const RESEND_KEY = /\bre_[A-Za-z0-9_]{24,}\b/g;

/** A database URL with a password, to a host that isn't this machine or a CI/compose service. */
const DATABASE_URL = /\b(?:postgres(?:ql)?|mysql|redis|rediss|mongodb(?:\+srv)?):\/\/[^:\s/@'"]+:([^@\s'"]+)@(\[[^\]\s]*\]|[^/:\s'"?]+)/g;
const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|postgres|db|redis|host\.docker\.internal|[a-z-]+\.test)$/;
/** A password a doc writes to show the shape. */
const PLACEHOLDER_PASSWORD = /^(?:password|passwd|pass|pwd|secret|<[^>]*>|\*+|x+)$/i;

/** `NAME=value` / `NAME: value` / `name = 'value'` where the name says secret, and the value looks like a key. */
const ASSIGNMENT = /\b([A-Za-z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY|AUTH_?KEY|Secret|Token|Password|ApiKey|PrivateKey)[A-Za-z0-9_]*)['"]?\s*[:=]\s*['"`]?([A-Za-z0-9+/=_.-]{16,})(?=['"`\s,;)}]|$)/g;
/** Values that are references, placeholders or test stand-ins, not secrets. */
const NOT_A_SECRET = /^\$|\$\{|^process\.|^import\.|^env\.|^secrets\.|^vars\.|^<|\.\.\.|…|test|fake|dummy|example|placeholder|stand-?in|sample|mock|local|dev|e2e|not-?a-?real|x{6}|0{6}|changeme/i;
/** A key-shaped test value says so. */
const FAKE_KEY = /fake|test|dummy|example|sample|placeholder|x{6}/i;

/**
 * Tests, e2e specs and fixtures: their keys and addresses are made up, so only what can't be
 * (a LAN address, a personal mailbox, a key in a known format, a secrets-file value) counts there.
 */
const TEST_PATH = /(?:^|\/)(?:test|tests|e2e|fixtures|__tests__)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/;
const PERSONAL_MAIL = /^(?:gmail\.com|googlemail\.com|outlook\.com|hotmail\.com|live\.com|yahoo\.com|icloud\.com|me\.com|proton\.me|protonmail\.com|aol\.com|gmx\.[a-z]+|yandex\.[a-z]+)$/;

const IPV4 = /(?<![\w.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\w]|\.\d)/g;

const EMAIL = /(?<![\w.%+-])[A-Za-z0-9._%+-]+@((?:[A-Za-z0-9-]+\.)+([A-Za-z]{2,}))(?![\w-])/g;
/** Domains people have addresses at; `x@rows.group`-shaped object paths in code are left alone. */
const MAIL_TLD = /^(?:com|net|org|io|co|me|dev|app|ai|info|biz|edu|gov|eg|sa|ae|kw|qa|bh|om|jo|uk|de|fr|ca|us|es|it|nl|ch|se|no|tv)$/;
const ALLOWED_MAIL = /(?:^|\.)(?:example\.(?:com|net|org)|lablo\.net|users\.noreply\.github\.com)$|\.(?:example|test|invalid|localhost)$/;
const ALLOWED_ADDRESS = /^(?:noreply@github\.com|noreply@anthropic\.com|git@github\.com)$/i;
const COMMIT_ADDRESS = /@users\.noreply\.github\.com$|^noreply@github\.com$/i;

/** Files that never belong in the repo (tools/build's release check has the full list). */
const SECRET_FILE = /(?:^|\/)\.env(?:\.(?!example$)[^/]*)?$|\.(?:p12|pfx|pem|key|jks|keystore)$/i;

/**
 * The docs moved to the private repo Lablo-docs and cut from this history (2026-12-10): a commit
 * that adds one is a copy, or the old history (Lablo-archive) pushed back.
 */
const MOVED_DOC = /^(?:docs\/research\/|docs\/omar-checklist\.md$|docs\/store\/payments-questions\.md$)/;

/** Whether an address is one nobody can reach from outside: loopback, documentation, multicast, unspecified. */
export function isHarmlessIp(/** @type {readonly number[]} */ [a = 0, b = 0, c = 0]) {
  return (
    a === 127 ||
    a === 0 ||
    (a >= 224 && a <= 239) ||
    a === 255 ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

/** A LAN or carrier-NAT address: what a home network or a phone hotspot hands out. */
export function isPrivateIp(/** @type {readonly number[]} */ [a = 0, b = 0]) {
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254);
}

/** Whether the allow file lets `value` through: an exact entry, or a prefix written `…*`. */
export function isAllowed(/** @type {ReadonlySet<string>} */ allowed, /** @type {string} */ value) {
  if (allowed.has(value)) return true;
  for (const entry of allowed) if (entry.endsWith('*') && value.startsWith(entry.slice(0, -1))) return true;
  return false;
}

/** `ab…` for a value that may be private, so a CI log (public while the repo is) doesn't repeat it. */
function masked(/** @type {string} */ value) {
  return `${value.slice(0, 4)}… (${value.length} characters)`;
}

/**
 * The problems in one added line.
 * @param {Added} added
 * @param {Context} ctx
 * @returns {string[]}
 */
export function lineProblems(added, ctx) {
  const { text } = added;
  /** @type {string[]} */
  const out = [];
  const where = `${added.commit.slice(0, 7)} ${added.file === '' ? 'message' : added.file}:${added.line}`;
  /** @type {(what: string, value: string, shown?: string) => void} */
  const report = (what, value, shown = value) => {
    if (!isAllowed(ctx.allowed, value)) out.push(`${where}: ${what} (${shown})`);
  };
  const inTest = TEST_PATH.test(added.file);

  for (const { name, value } of ctx.secrets) if (text.includes(value)) out.push(`${where}: the value of ${name} from the secrets file`);

  for (const [what, pattern] of KEY_FORMATS) {
    const m = pattern.exec(text);
    if (m !== null && (what === 'a private key' || !FAKE_KEY.test(m[0]))) report(what, m[0], masked(m[0]));
  }
  for (const m of text.matchAll(RESEND_KEY)) {
    if (/[A-Z]/.test(m[0]) && /\d/.test(m[0]) && !FAKE_KEY.test(m[0])) report('a Resend key', m[0], masked(m[0]));
  }
  if (!inTest) {
    for (const m of text.matchAll(DATABASE_URL)) {
      const password = m[1] ?? '';
      const host = m[2] ?? '';
      if (LOCAL_HOST.test(host) || PLACEHOLDER_PASSWORD.test(password) || NOT_A_SECRET.test(password) || FAKE_KEY.test(m[0]) || ctx.isPublic(m[0])) continue;
      report('a database URL with a password', m[0], `host ${host}`);
    }
    for (const m of text.matchAll(ASSIGNMENT)) {
      const value = m[2] ?? '';
      if (!/[A-Za-z]/.test(value) || !/\d/.test(value) || NOT_A_SECRET.test(value) || ctx.isPublic(value)) continue;
      report(`a filled ${m[1]}`, value, masked(value));
    }
  }

  for (const m of text.matchAll(IPV4)) {
    const octets = m.slice(1, 5).map(Number);
    if (octets.some((o) => o > 255) || isHarmlessIp(octets) || (inTest && !isPrivateIp(octets)) || ctx.isPublic(m[0])) continue;
    report('an IP address (write a LAN one as 192.168.1.x, an example from 192.0.2.0/24)', m[0]);
  }

  for (const m of text.matchAll(EMAIL)) {
    const domain = (m[1] ?? '').toLowerCase();
    const tld = (m[2] ?? '').toLowerCase();
    if (!MAIL_TLD.test(tld) || ALLOWED_MAIL.test(domain) || ALLOWED_ADDRESS.test(m[0]) || (inTest && !PERSONAL_MAIL.test(domain))) continue;
    if (ctx.isPublic(m[0])) continue;
    report('an email address (use one at example.com)', m[0]);
  }
  return out;
}

/**
 * The commits of `git log -p --unified=0 --format=%x00%H%x01%ae%x01%ce%x01%B%x02`, with the lines
 * each adds and its message.
 * @param {string} log
 * @returns {Commit[]}
 */
export function parseLog(log) {
  /** @type {Commit[]} */
  const commits = [];
  for (const chunk of log.split('\0').slice(1)) {
    const end = chunk.indexOf('\x02');
    const [commit = '', author = '', committer = '', message = ''] = chunk.slice(0, end).split('\x01');
    /** @type {Added[]} */
    const lines = message.split('\n').map((text, i) => ({ commit, file: '', line: i + 1, text }));
    const diff = chunk.slice(end + 1).split('\n');
    let file = '';
    let afterMinus = false;
    for (let i = 0; i < diff.length; i++) {
      const row = diff[i] ?? '';
      if (row.startsWith('--- ')) {
        afterMinus = true;
        continue;
      }
      if (afterMinus && row.startsWith('+++ ')) {
        afterMinus = false;
        const path = row.slice(4).replace(/^"(.*)"$/, '$1');
        file = path === '/dev/null' ? '' : path.replace(/^b\//, '');
        continue;
      }
      afterMinus = false;
      const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(row);
      if (hunk === null) continue;
      // The hunk's rows, by its counts: a content line can itself start with "+++ " or "@@".
      let removed = hunk[1] === undefined ? 1 : Number(hunk[1]);
      let added = hunk[3] === undefined ? 1 : Number(hunk[3]);
      let line = Number(hunk[2]);
      while ((removed > 0 || added > 0) && i + 1 < diff.length) {
        const next = diff[++i] ?? '';
        if (next.startsWith('\\')) continue; // "\ No newline at end of file"
        if (next.startsWith('-')) removed--;
        else if (next.startsWith('+')) {
          lines.push({ commit, file, line: line++, text: next.slice(1) });
          added--;
        } else {
          i--; // not the hunk's: read it again as a header
          break;
        }
      }
    }
    commits.push({ commit, author, committer, lines });
  }
  return commits;
}

/** `NAME=value` lines of an env file: the values that look random (letters and digits, 12+). */
export function readSecrets(/** @type {string} */ text) {
  /** @type {Secret[]} */
  const secrets = [];
  for (const row of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(row);
    if (m === null) continue;
    const value = (m[2] ?? '').trim().replace(/^(['"])(.*)\1$/, '$2');
    if (value.length >= 12 && /[A-Za-z]/.test(value) && /\d/.test(value)) secrets.push({ name: m[1] ?? '', value });
  }
  return secrets;
}

/**
 * @param {readonly string[]} args
 * @param {string} cwd
 */
function git(args, cwd) {
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args], { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

/**
 * Every problem in the commits `revs` selects.
 * @param {readonly string[]} revs
 * @param {{ cwd: string, base?: string | undefined, secretsFile?: string | undefined }} options
 * @returns {string[]}
 */
export function scan(revs, { cwd, base, secretsFile }) {
  const allowFile = join(cwd, '.github', 'secrets-scan-allow.txt');
  const allowed = new Set(
    existsSync(allowFile)
      ? readFileSync(allowFile, 'utf8')
          .split(/\r?\n/)
          .map((row) => row.trim())
          .filter((row) => row !== '' && !row.startsWith('#'))
      : [],
  );
  const secrets = secretsFile !== undefined && existsSync(secretsFile) ? readSecrets(readFileSync(secretsFile, 'utf8')) : [];

  /** @type {Map<string, boolean>} */
  const seen = new Map();
  /** @type {string | undefined} */
  let messages;
  /** @param {string} value */
  const isPublic = (value) => {
    if (base === undefined) return false;
    const known = seen.get(value);
    if (known !== undefined) return known;
    let found = true;
    try {
      git(['grep', '-q', '-F', '-e', value, base, '--'], cwd);
    } catch {
      messages ??= git(['log', '--format=%B', '-n', '5000', base], cwd);
      found = messages.includes(value);
    }
    seen.set(value, found);
    return found;
  };
  const ctx = { secrets, allowed, isPublic };

  /** @type {string[]} */
  const problems = [];
  const log = git(['log', '-p', '--no-merges', '--no-color', '--no-ext-diff', '--unified=0', '--format=%x00%H%x01%ae%x01%ce%x01%B%x02', ...revs], cwd);
  for (const commit of parseLog(log)) {
    /** @type {ReadonlyArray<readonly [string, string]>} */
    const addresses = [['author', commit.author], ['committer', commit.committer]];
    for (const [role, address] of addresses) {
      if (!COMMIT_ADDRESS.test(address)) problems.push(`${commit.commit.slice(0, 7)}: the ${role} address ${masked(address)} isn't GitHub's no-reply one (git config user.email)`);
    }
    for (const added of commit.lines) problems.push(...lineProblems(added, ctx));
  }
  const files = git(['log', '--no-merges', '--diff-filter=AR', '--name-only', '--format=', ...revs], cwd).split('\n');
  for (const quoted of files) {
    const file = quoted.replace(/^"(.*)"$/, '$1');
    if (SECRET_FILE.test(file)) problems.push(`${file}: an env or key file must not be tracked`);
    if (MOVED_DOC.test(file)) problems.push(`${file}: this doc lives in the private repo Lablo-docs, and old history must not come back (docs/runbooks/repo-guards.md)`);
  }
  return problems;
}

// Run as a script (the test imports it instead).
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cwd = process.cwd();
  /** @type {string[]} */
  const revs = [];
  /** @type {string | undefined} */
  let base;
  let secretsFile = process.env['LABLO_SECRETS_FILE'];
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--base') base = args[++i];
    else if (arg === '--secrets-file') secretsFile = args[++i];
    else revs.push(arg);
  }
  if (revs.length === 0) throw new Error('Usage: node .github/scripts/secrets-scan.mjs [--base <rev>] [--secrets-file <path>] <revisions…>');
  if (base === undefined) {
    try {
      git(['rev-parse', '--verify', '-q', 'origin/main^{commit}'], cwd);
      base = 'origin/main';
    } catch {
      base = undefined;
    }
  }
  if (secretsFile === undefined) {
    try {
      secretsFile = git(['config', '--get', 'lablo.secretsFile'], cwd).trim() || undefined;
    } catch {
      secretsFile = undefined;
    }
  }
  const problems = scan(revs, { cwd, base, secretsFile });
  for (const problem of problems) process.stderr.write(`secrets-scan: ${problem}\n`);
  if (problems.length > 0) {
    process.stderr.write(`secrets-scan: ${problems.length} problem(s). Fix the commits (rewrite before pushing), or list a value that is truly public in .github/secrets-scan-allow.txt (docs/runbooks/repo-guards.md).\n`);
    process.exitCode = 1;
  }
}
