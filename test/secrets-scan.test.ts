// The push and pull request scan (.github/scripts/secrets-scan.mjs, docs/runbooks/repo-guards.md):
// its rules line by line, its reading of `git log -p`, a scan of a real repository, the pre-push
// hook (.githooks/pre-push) through a real push, and the CI job that runs it.
// Every address, mailbox and key below is built at run time, so this file never trips the scan.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// A plain ES module for the CI runner; its JSDoc gives the types (the root tsconfig checks JS).
import { isAllowed, lineProblems, parseLog, readSecrets, scan } from '../.github/scripts/secrets-scan.mjs';

const root = join(import.meta.dirname, '..');
const SCRIPT = join(root, '.github', 'scripts', 'secrets-scan.mjs');

const ip = (...octets: number[]) => octets.join('.');
const mail = (local: string, domain: string) => `${local}@${domain}`;
const LAN = ip(192, 168, 1, 23);
const GMAIL = mail('someone', ['gmail', 'com'].join('.'));
const AWS = `${'AK'}IA${'Q7'.repeat(8)}`;
const GITHUB = `gh${'p'}_${'aB3'.repeat(12)}`;
const PRIVATE_KEY = `-----BEGIN ${'PRIVATE'} KEY-----`;
const RESEND = `re_${'Ab1'.repeat(10)}`;
const RANDOM = 'k9Q2v7Lx4Rt8Zp1Wm6Yb3Nc5'; // 24 characters, letters and digits
const NO_REPLY = mail('58913863+Omarmarei', 'users.noreply.github.com');

const nothingPublic = { secrets: [], allowed: new Set<string>(), isPublic: () => false };
const problemsIn = (text: string, file = 'docs/notes.md', ctx: Parameters<typeof lineProblems>[1] = nothingPublic) =>
  lineProblems({ commit: 'abcdef1234', file, line: 7, text }, ctx);

describe('lineProblems: addresses', () => {
  it('flags a LAN address with where it is, and passes masked, documentation, loopback and version numbers', () => {
    expect(problemsIn(`the TV at ${LAN}:3000`)).toEqual([`abcdef1 docs/notes.md:7: an IP address (write a LAN one as 192.168.1.x, an example from 192.0.2.0/24) (${LAN})`]);
    expect(problemsIn(`a public one ${ip(8, 8, 4, 4)}`)).toHaveLength(1);
    for (const text of ['192.168.1.x', ip(192, 0, 2, 7), ip(198, 51, 100, 9), ip(203, 0, 113, 77), ip(127, 0, 0, 1), ip(0, 0, 0, 0), ip(239, 0, 0, 1), 'Chrome/68.0.3440.106', ip(1, 2, 3, 4, 5)]) {
      expect(problemsIn(text), text).toEqual([]);
    }
  });

  it('in tests, flags only the addresses a home network hands out', () => {
    expect(problemsIn(LAN, 'apps/web/test/pair.test.ts')).toHaveLength(1);
    expect(problemsIn(ip(10, 50, 231, 4), 'e2e/pair.spec.ts')).toHaveLength(1);
    expect(problemsIn(ip(172, 20, 0, 3), 'packages/data/src/lan.test.ts')).toHaveLength(1);
    expect(problemsIn(ip(8, 8, 4, 4), 'packages/data/src/lan.test.ts')).toEqual([]);
  });

  it('flags a personal email, in tests too, and passes example, test, company and no-reply addresses', () => {
    expect(problemsIn(`write to ${GMAIL}.`)).toEqual([`abcdef1 docs/notes.md:7: an email address (use one at example.com) (${GMAIL})`]);
    expect(problemsIn(GMAIL, 'apps/web/test/mail.test.ts')).toHaveLength(1);
    expect(problemsIn(mail('buyer', 'shop.co'))).toHaveLength(1);
    expect(problemsIn(mail('buyer', 'shop.co'), 'apps/web/test/mail.test.ts')).toEqual([]);
    const fine = [mail('a', 'example.com'), mail('a', 'Example.com'), mail('info', 'lablo.net'), mail('hello', 'mail.lablo.net'), mail('a', 'lablo.test'), NO_REPLY, mail('noreply', 'anthropic.com'), mail('git', 'github.com') + ':Omarmarei/Lablo.git'];
    for (const text of [...fine, 'see x@licence.trialDays and y@rows.0.group']) expect(problemsIn(text), text).toEqual([]);
  });

  it('passes what main already holds, and what the allow file lists, exactly or by prefix', () => {
    const held = { ...nothingPublic, isPublic: (value: string) => value === LAN };
    expect(problemsIn(LAN, 'HANDOVER.md', held)).toEqual([]);
    expect(problemsIn(ip(192, 168, 1, 24), 'HANDOVER.md', held)).toHaveLength(1);
    const allowed = { ...nothingPublic, allowed: new Set([GMAIL, '216.127.71.*']) };
    expect(problemsIn(`${GMAIL} ${ip(216, 127, 71, 250)}`, 'docs/a.md', allowed)).toEqual([]);
    expect(problemsIn(ip(216, 127, 72, 1), 'docs/a.md', allowed)).toHaveLength(1);
    expect(isAllowed(new Set(['216.127.71.*']), ip(216, 127, 71, 9))).toBe(true);
    expect(isAllowed(new Set(['216.127.71.*']), ip(216, 127, 7, 1))).toBe(false);
  });
});

describe('lineProblems: secrets', () => {
  it('flags keys in a known format, in tests too, without printing them whole', () => {
    for (const [key, what] of [
      [AWS, 'an AWS access key'],
      [GITHUB, 'a GitHub token'],
      [PRIVATE_KEY, 'a private key'],
      [RESEND, 'a Resend key'],
    ] as const) {
      const found = problemsIn(`token ${key} here`, 'apps/web/test/x.test.ts');
      expect(found, what).toHaveLength(1);
      expect(found[0]).toContain(what);
      if (key !== PRIVATE_KEY) expect(found[0]).not.toContain(key);
    }
  });

  it('passes a key-shaped value that says it is fake, and a snake_case name', () => {
    expect(problemsIn(`re_FAKE_key_for_the_tests_${'1'.repeat(6)}A`)).toEqual([]);
    expect(problemsIn('re_render_the_licence_screens_again()')).toEqual([]);
  });

  it('flags a filled secret assignment outside tests, masked, and passes references and stand-ins', () => {
    const found = problemsIn(`CRON_SECRET=${RANDOM}`);
    expect(found).toEqual([`abcdef1 docs/notes.md:7: a filled CRON_SECRET (k9Q2… (24 characters))`]);
    expect(problemsIn(`  apiToken: '${RANDOM}',`, 'apps/web/src/x.ts')).toHaveLength(1);
    for (const text of ['CRON_SECRET: ${{ secrets.CRON_SECRET }}', 'const key = process.env.LABLO_MAIL_SECRET_KEY_NAME;', 'LABLO_RATE_SECRET: lablo-ci-rate-secret-not-a-real-one-00', 'MAIL_LINK_TOKEN = /^([A-Za-z0-9_-]{43})$/']) {
      expect(problemsIn(text), text).toEqual([]);
    }
    expect(problemsIn(`CRON_SECRET=${RANDOM}`, 'apps/web/test/cron.test.ts')).toEqual([]);
  });

  it('flags a database URL with a real-looking password and host, and passes local and placeholder ones', () => {
    const url = `postgresql://lablo:${RANDOM}@ep-${'calm-sun'}-42.eu-central-1.aws.neon.tech/lablo`;
    expect(problemsIn(url)).toEqual([`abcdef1 docs/notes.md:7: a database URL with a password (host ep-calm-sun-42.eu-central-1.aws.neon.tech)`]);
    for (const text of [`postgresql://lablo:${RANDOM}@127.0.0.1:54329/lablo`, `postgres://u:${RANDOM}@[::1]:5432/db`, 'postgresql://user:password@ep-x.neon.tech/db']) {
      expect(problemsIn(text), text).toEqual([]);
    }
  });

  it("flags a secrets-file value anywhere by its name, never printing it, and reads only random-looking values", () => {
    const secrets = readSecrets(`# production\nRESEND_API_KEY="${RANDOM}"\nexport CRON_SECRET=${RANDOM}x\nLABLO_SITE_ORIGIN=https://lablo.net\nR2_BUCKET=lablo-diag\n`);
    expect(secrets.map((s) => s.name)).toEqual(['RESEND_API_KEY', 'CRON_SECRET']);
    const found = problemsIn(`pasted ${RANDOM} by mistake`, 'apps/web/test/a.test.ts', { ...nothingPublic, secrets });
    expect(found).toEqual(['abcdef1 apps/web/test/a.test.ts:7: the value of RESEND_API_KEY from the secrets file']);
    expect(found.join('\n')).not.toContain(RANDOM);
  });
});

describe('parseLog', () => {
  it("reads each commit's addresses, its message lines and the lines it adds, numbered in the new file", () => {
    const log = [
      `\0aaaaaaa1\x01${NO_REPLY}\x01${NO_REPLY}\x01subject line\n\nbody line\n\x02`,
      'diff --git a/docs/a.md b/docs/a.md',
      '--- a/docs/a.md',
      '+++ b/docs/a.md',
      '@@ -3,2 +3,3 @@ heading',
      '-old one',
      '-old two',
      '+new three',
      '++++ looks like a header',
      '+@@ -1 +1 @@ looks like a hunk',
      '\\ No newline at end of file',
      'diff --git a/b.txt b/b.txt',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/b.txt',
      '@@ -0,0 +1 @@',
      '+only line',
      `\0bbbbbbb2\x01a${'@'}b.example\x01c${'@'}d.example\x01second\n\x02`,
      'diff --git a/gone.md b/gone.md',
      'deleted file mode 100644',
      '--- a/gone.md',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-was here',
    ].join('\n');
    const [first, second] = parseLog(log);
    expect(first?.commit).toBe('aaaaaaa1');
    expect(first?.author).toBe(NO_REPLY);
    expect(first?.lines.map((l) => [l.file, l.line, l.text])).toEqual([
      ['', 1, 'subject line'],
      ['', 2, ''],
      ['', 3, 'body line'],
      ['', 4, ''],
      ['docs/a.md', 3, 'new three'],
      ['docs/a.md', 4, '+++ looks like a header'],
      ['docs/a.md', 5, '@@ -1 +1 @@ looks like a hunk'],
      ['b.txt', 1, 'only line'],
    ]);
    expect(second?.committer).toBe(`c${'@'}d.example`);
    expect(second?.lines.map((l) => l.text)).toEqual(['second', '']);
  });
});

describe('a repository', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  /** A repository whose `origin/main` holds one commit; returns it and a git runner. */
  function repo(email = NO_REPLY) {
    const dir = mkdtempSync(join(tmpdir(), 'secrets-scan-'));
    dirs.push(dir);
    const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    git('init', '-q', '-b', 'main');
    git('config', 'user.name', 'Test');
    git('config', 'user.email', email);
    git('config', 'commit.gpgsign', 'false');
    git('config', 'core.autocrlf', 'false');
    writeFileSync(join(dir, 'README.md'), `# test\nthe old TV: ${LAN}\n`);
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    return { dir, git };
  }

  it('reports what new commits add, their messages, their authors and their files, and passes what main holds', () => {
    const { dir, git } = repo();
    const fresh = ip(192, 168, 1, 77);
    writeFileSync(join(dir, 'HANDOVER.md'), `# handover\n\nThe TV answered at ${fresh}; the old one at ${LAN}.\n`);
    git('add', '.');
    git('commit', '-q', '-m', `leg notes\n\nphone on ${ip(10, 50, 231, 9)}`);
    writeFileSync(join(dir, '.env.production'), 'X=1\n');
    git('add', '.');
    git('-c', `user.email=${GMAIL}`, 'commit', '-q', '-m', 'env');
    const problems = scan(['origin/main..HEAD'], { cwd: dir, base: 'origin/main' });
    const short = (rev: string) => git('rev-parse', '--short=7', rev).trim();
    expect(problems.sort()).toEqual(
      [
        `${short('HEAD~1')} HANDOVER.md:3: an IP address (write a LAN one as 192.168.1.x, an example from 192.0.2.0/24) (${fresh})`,
        `${short('HEAD~1')} message:3: an IP address (write a LAN one as 192.168.1.x, an example from 192.0.2.0/24) (${ip(10, 50, 231, 9)})`,
        `${short('HEAD')}: the author address some… (17 characters) isn't GitHub's no-reply one (git config user.email)`,
        `${short('HEAD')}: the committer address some… (17 characters) isn't GitHub's no-reply one (git config user.email)`,
        '.env.production: an env or key file must not be tracked',
      ].sort(),
    );
    // Without a base, the old address counts too.
    expect(scan(['origin/main..HEAD'], { cwd: dir }).some((p) => p.includes(LAN))).toBe(true);
  });

  it('refuses the docs moved to Lablo-docs, so the old history (Lablo-archive) cannot come back', () => {
    const { dir, git } = repo();
    const files =['docs/research/01-competitors.md', 'docs/omar-checklist.md', 'docs/store/payments-questions.md', 'docs/store/listing-en.md'];
    for (const file of files) {
      const path = join(dir, ...file.split('/'));
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, '# notes\n');
    }
    git('add', '.');
    git('commit', '-q', '-m', 'old docs');
    expect(scan(['origin/main..HEAD'], { cwd: dir, base: 'origin/main' }).sort()).toEqual(
      files.slice(0, 3).map((file) => `${file}: this doc lives in the private repo Lablo-docs, and old history must not come back (docs/runbooks/repo-guards.md)`).sort(),
    );
  });

  it('exits 1 with the problems on stderr from the command line, and 0 when clean', () => {
    const { dir, git } = repo();
    writeFileSync(join(dir, 'notes.md'), `fine ${ip(192, 0, 2, 1)}\n`);
    git('add', '.');
    git('commit', '-q', '-m', 'clean');
    expect(spawnSync(process.execPath, [SCRIPT, 'origin/main..HEAD'], { cwd: dir, encoding: 'utf8' }).status).toBe(0);
    writeFileSync(join(dir, 'notes.md'), `not fine ${GMAIL}\n`);
    git('commit', '-q', '-am', 'leak');
    const run = spawnSync(process.execPath, [SCRIPT, 'origin/main..HEAD'], { cwd: dir, encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(`notes.md:1: an email address (use one at example.com) (${GMAIL})`);
    expect(run.stderr).toContain('1 problem(s)');
  });

  it('the pre-push hook lets a clean push through and refuses a leak, on a new branch and on one the remote has', () => {
    const { dir, git } = repo();
    const remote = mkdtempSync(join(tmpdir(), 'secrets-scan-remote-'));
    dirs.push(remote);
    execFileSync('git', ['init', '-q', '--bare', remote]);
    git('remote', 'add', 'origin', remote);
    git('push', '-q', 'origin', 'main');
    git('config', 'core.hooksPath', join(root, '.githooks').replace(/\\/g, '/'));
    const push = (...args: string[]) => spawnSync('git', ['push', '-q', ...args], { cwd: dir, encoding: 'utf8' });
    const remoteHas = (ref: string) => spawnSync('git', ['rev-parse', '-q', '--verify', ref], { cwd: remote, encoding: 'utf8' }).stdout.trim();

    git('checkout', '-q', '-b', 'step');
    writeFileSync(join(dir, 'a.md'), 'clean\n');
    git('add', '.');
    git('commit', '-q', '-m', 'clean');
    expect(push('origin', 'step').status).toBe(0);
    expect(remoteHas('refs/heads/step')).toBe(git('rev-parse', 'HEAD').trim());

    writeFileSync(join(dir, 'a.md'), `clean\nthe PC at ${ip(192, 168, 1, 5)}\n`);
    git('commit', '-q', '-am', 'leak');
    const refused = push('origin', 'step');
    expect(refused.status).not.toBe(0);
    expect(refused.stderr).toContain(`a.md:2: an IP address`);
    expect(remoteHas('refs/heads/step')).toBe(git('rev-parse', 'HEAD~1').trim());

    expect(push('origin', 'step:other').status).not.toBe(0);
    expect(remoteHas('refs/heads/other')).toBe('');
  });
});

describe('the CI job', () => {
  it("scans each pull request's own commits with main's history to compare against", () => {
    const workflow = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
    const job = /\n {2}secrets:\n([\s\S]*?)(?=\n {2}[\w-]+:\n|$)/.exec(workflow)?.[1] ?? '';
    expect(job).toContain("if: github.event_name == 'pull_request'");
    expect(job).toMatch(/fetch-depth: 0/);
    expect(job).toContain('BASE: ${{ github.event.pull_request.base.sha }}');
    expect(job).toContain('HEAD_SHA: ${{ github.event.pull_request.head.sha }}');
    expect(job).toContain('run: node .github/scripts/secrets-scan.mjs --base "$BASE" "$BASE..$HEAD_SHA"');
  });
});
