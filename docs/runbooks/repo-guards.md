# Runbook: the repo's guards

The repo is private, and public only while CI runs (Omar, 2026-11-27: CI minutes are free on a public repo). Anything pushed may be read while it is public, so these guards keep secrets and personal data out of it, and keep `main` from being changed by anyone else or outside a green pull request (Omar, 2026-12-10).

| Guard | Where | Catches |
|---|---|---|
| The pre-push hook | `.githooks/pre-push`, on this PC | What a push's new commits add: see "The scan" below, plus the values of the local secrets file |
| CI's `secrets` job | `.github/workflows/ci.yml` | The same scan on a pull request's own commits (no secrets file in CI) |
| CI's `gate` job | `.github/workflows/ci.yml` | Fails when any job failed or was cancelled; the one check `main` requires |
| `pnpm audit:shipped` | CI's lint part | A package with a known hole in what ships: see "Known holes" below |
| Actions by commit | `.github`, `test/audit-shipped.test.ts` | Somebody else's action named by a tag, which its owner can move to other code |
| `main`'s ruleset | GitHub: Settings → Rules | No deletion or force-push; changes only by pull request, merged with a merge commit, after `gate` passes |
| Secret scanning and push protection | GitHub: Settings → Advanced Security | Known token formats at push time (enabled while public; GitHub Free scans public repos only) |
| Pull requests by collaborators only; outside pull requests need approval to run CI; Issues and Wiki off | GitHub: Settings → General and Actions | Strangers' pull requests, issues and CI runs |

On GitHub Free the ruleset and the secret scanning work only while the repo is public. That covers every merge, since merges happen in the CI windows. A merge while private is not checked.

## Setup on a clone

Once per clone (worktrees share it):

```bash
git config core.hooksPath .githooks
git config lablo.secretsFile "D:/My Secrets/Lablo/production.env"
```

The second line is optional: with it the hook also refuses any line that holds a value from that file, and names the variable, never the value. Only values with letters and digits, 12 characters or more, count (not the site's own URLs).

## The scan

`node .github/scripts/secrets-scan.mjs [--base <rev>] <revisions>` reads the lines the commits add, their messages and their author and committer addresses, and refuses:

- a key in a known format (a private key, a GitHub, AWS, Google, Slack or Resend key, `sk-…`), a database URL with a password to a host that isn't local, or a filled `…SECRET=`/`…TOKEN=`/`…KEY=`/`…PASSWORD=` (not in tests, where keys are made up; a value saying `test`, `fake`, `example` or `not-a-real` passes);
- an IPv4 address outside loopback, TEST-NET (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24) and multicast (in tests only LAN-range ones: tests make up public addresses);
- an email address outside example.com/.net/.org, `.example`, `.test`, lablo.net and GitHub's no-reply (in tests only personal mailboxes such as Gmail);
- an author or committer address other than GitHub's no-reply (`git config user.email`);
- a new `.env` or key file;
- a doc moved to Lablo-docs (see "Private docs").

A value `main` already holds, in a file or a commit message, passes: it is no new exposure.

## When it refuses

- **A LAN address** (the TV, the PC, the phone): write it as `192.168.1.x`. An example address comes from 192.0.2.0/24.
- **An email:** use one at example.com.
- **Unpushed commits:** fix the file, then `git commit --amend` (the last commit), or `git reset --soft <base>` and commit again (several). Never `--no-verify`.
- **A value that is public on purpose** (a vendor's published IP range): add it to `.github/secrets-scan-allow.txt` with a comment saying why. An entry ending in `*` is a prefix.
- **Already pushed to a branch** (the hook was off): don't force-push `main`. Mask the value in the next commit, and tell Omar if it was a real secret: it needs rotating.

## Known holes

`pnpm audit:shipped` (`.github/scripts/audit-shipped.mjs`, step 98e2) asks npm for its list of known holes and fails for one in a package the TV app, the website, the panel, the relay or a shared package depends on, whatever its severity. core-js counts too: the TV build puts its polyfills into the bundles. The tools, the tests and the mock provider don't count: they run on our own files. `pnpm audit` lists theirs.

A new hole can turn a pull request red that has nothing to do with it. Then, in this order:

1. Raise the package itself, when it is one of ours by name in a `package.json`.
2. Otherwise raise it below its parent: a line in `overrides` in `pnpm-workspace.yaml`, for that major only (`semver@7: 7.8.6`), at the first version that closes it and at least two weeks old. Then `pnpm install`, lint, the tests and both builds (a new native binary may be blocked by Smart App Control).
3. With no fixed version: read the hole. When our code can't reach it, add its advisory to `ALLOWED` in the script with the reason; when it can, take the package out.

When npm can't be asked, the check warns and passes.

**CI's actions** are named by commit with the version beside it (`actions/checkout@<40 characters> # v7.0.1`). To raise one: `gh api repos/actions/checkout/commits/v7 --jq .sha`, and change every use of it at once.

## The ruleset and the merge

The relay's watcher merges with a merge commit once CI is green, which the ruleset allows (since 2026-12-11: the leg arms the PR with `relay.py pr … --private-after`, and the watcher merges, then makes the repo private; CLAUDE.md, "Definition of done" item 2). If GitHub refuses a merge, read the PR's `gate` check first. Squash and rebase merges are off (the relay's long-lived branch must stay mergeable).

To change the ruleset, Omar can use Settings → Rules → Rulesets → `main`, or `gh api repos/Omarmarei/test-project/rulesets`.

## Private docs

The research reports, Omar's checklist and the store payment tickets moved to the private repo `Omarmarei/Lablo-docs` on 2026-12-10, cloned at `D:/Claude Code PlayGround/Lablo-docs` (`research/`, `omar-checklist.md`, `store/payments-questions.md`). Edit them there and push to its `main` directly; it has no CI. In this repo, write a reference as `Lablo-docs/<path>`, and a Markdown link as `https://github.com/Omarmarei/Lablo-docs/blob/main/<path>` (it opens for Omar only). `.gitignore` refuses the old paths, and the scan refuses a commit that adds one.

## The history rewrite (2026-12-10)

Omar had the history rewritten into a fresh repo: the old one is `Omarmarei/Lablo-archive` (private, read-only, with PRs #1 to #429), and this repo, created as `Omarmarei/Lablo` and renamed `Omarmarei/test-project` the same day, holds the rewritten history. Every commit was kept, but:

- every version of the moved docs is gone;
- in Markdown, the last part of private LAN addresses is masked (`192.168.1.x`); tests and code are unchanged;
- the commits that carried Omar's Gmail have the no-reply address.

So every commit ID changed, and tag `v1` points at the rewritten copy of the same code. **Commit IDs and PR numbers written before 2026-12-10** (RELAY.md, handovers, ADRs, notes) are the archive's: look an old ID up in `Lablo-docs/rewrite/commit-map.txt` (`old new` per line), or read it in the archive. PR numbers in this repo start again at #1.

**Never push the old history back:** a clone made before the rewrite holds it. The scan refuses its commits (they add the moved docs), and a clone from before 2026-12-10 should be cloned again rather than pushed.
