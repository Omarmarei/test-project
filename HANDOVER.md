# Lablo IPTV: relay leg 275 opening prompt (written by leg 274, 2026-12-03)

You are leg 275 of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**From this leg on, handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md): the parallel track and step 34's names, answers waiting, counsel and the privacy-text list, housekeeping, his checks, and "not verified yet". **Link it; don't copy it.** Add an item when a leg leaves Omar something new, and remove one when he confirms it. The 123 CLAUDE.md candidates are settled: see "Status" below.

## Status
- **Legs 1-273** did every step up to 78w3c. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 274 (this one) finished two steps:**
  - **78ci, CI runs only what a change touches** (PR #307, merged as `0e283c3`):
    - **What changed:** `changes.mjs` has a sixth output, `tv`. `verify`'s three e2e parts skip their steps when every changed code file is in `NOT_TV`: the backend, the relay, e2e:web's specs and the helpers only they import, media specs, unit tests, and the web and relay configs. They still report, passing in 3-5 s with a notice.
    - **Checks:** the test walks the TV specs' imports (211 files). Mutation 31/31. Live check on scratch PR #308 (closed unmerged).
  - **78hd, the handover diet** (PR #309, merged as `e9aecc4`): `docs/omar-checklist.md` and `docs/claude-md-candidates.md`. **Omar answered in the tab:** "Add all 18 lines", and K15 "Leave it to CI". CLAUDE.md gained 18 lines:
    - **New rules:**
      - the whole `pnpm test` and typecheck before every commit;
      - e2e on the wiring;
      - mutation discipline;
      - one path in for the blocklist;
      - no live vendor calls;
      - vendor research;
      - no rights-holder names;
      - the before-PR checks: touched e2e specs, every new screenshot, colours pinned;
      - the repo flip.
    - **Rows added:** `verify:web`, `test:relay`/`load:relay`, and the `apps/relay` boundaries row.
    - **Lines fixed:** the CI line, the lazy-file budget, migrations, two stale mentions.
    - **K15:** `verify:engines --self-test` runs locally only after build, polyfill or row-CSS changes; CI's `engines` job covers worker and boot changes.
    - **Read CLAUDE.md once at the start:** it changed.
- **Next: 78w3b** (support's new code for a lost one).

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **CLAUDE.md** (changed in this leg).
2. **RELAY.md:** `grep -n "78w3b" RELAY.md`. Read only 78w3b's block (about line 3197, two lines). For context, grep the 78w2 and 78w3 blocks' "Refined in leg 269/271" lines, not the whole blocks.
3. **Code:** runbook `docs/runbooks/licence.md` (the CLI section); `apps/web/admin/licence-cli.ts` and `licence-admin.ts` (exports first: `grep -n "export"`); `apps/web/src/server/sale.ts` (orders); `apps/web/prisma/schema.prisma` (`Voucher`, `WebOrder`).
4. **Memory:** iptv-web-backend-gotchas, mutation-script-windows, iptv-repo-public-lablo, gh-pr-checks-watch-race (leg 274 lines).

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean apart from gitignored files.
   - `log --oneline -3` shows this handover's commit, then `f6c8e93` (78hd ticked), then `e9aecc4` (the merge, = `origin/main`).
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Before any pnpm or node tool, set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""`.
   - Docker's `lablo-web-postgres-1` should be up.
2. **Leg 275 runs the Samsung smoke check** (every 5th leg; RELAY "Loosened"; memory iptv-tv-autonomous-muted and iptv-samsung-tv):
   - Only if the TV answers by itself at its last address. An IP change means skip it: resetting Dev Mode's IP needs Omar.
   - About 20 minutes at most. Mute Lablo after launch.
   - Never ask Omar, and never end needs-you for it.
   - What it finds becomes RELAY steps.
3. **78w3b:** `pnpm licence reissue --order <id>`:
   - **What it does:** for a paid, unrefunded order whose code no TV used, one transaction closes its `Voucher` row, writes a new code's row of the same kind, points the order's `codeHash` at it, and prints the new code once.
   - **What it refuses (and says why):** an unpaid order, a refunded one, or one whose code a TV used (`lookup` then shows that TV's licence).
   - **After a reissue:** a later refund closes the new code.
   - **Tests first** (Postgres: the transaction, a refund after a reissue, the refusals; the CLI's output), then mutation, docs and gates.
   - **CI:** a web-only PR now skips the TV e2e (78ci), so expect about 15 minutes, gated by the `web` job.
4. **Then:**
   - 78w4: the TV's QR path; the store tickets' Q3 gates it.
   - 78w5, 78x1, 78x2, 78x3, 78x4.
   - 78y1-78y3. **78y3 must merge before step 34's relay deploy.**
5. **PR routine** (memory iptv-repo-public-lablo):
   - Run the secrets scan on `git diff <last merge>..HEAD`.
   - Flip the repo public with **the exact command alone in its own Bash call**: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
   - Wait about 30 s (`timeout 32 tail -f /dev/null`), push, then `gh pr create --body-file`.
   - Confirm the checks after about 25 s. A code PR shows 10. A docs-only PR shows 6, since a whole matrix skipped at job level shows once.
   - Poll in bounded loops of up to 9 minutes each, and merge on green with `gh pr merge N --merge`.
   - Flip private at once (the exact command alone), wait about 20 s, then `git fetch` and `merge --ff-only origin/main`.
   - Tick the step, add the progress row, commit, push.
6. **Never call Paymentwall's API with keys**, its published test keys included. The widget URL is only ever built, never fetched; the e2e stands in for its host with `page.route`.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed: this handover's commit on `f6c8e93` on `e9aecc4` (= origin/main). No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: the relay never touched it. Its `.wrangler/` is untracked and not ours.
- **Local dev database** `lablo` is at `20261203120000_web_orders` (test-only). **Nothing is in production.**
- **Gitignored but present:** `node_modules`, `apps/web/.env`, `apps/web/src/generated/prisma`, `.cache/*`, `dist/`, `apps/web/.next`. In `artifacts/`: `mutate78ci.py` and its `-out`, `78hd-candidates.md` (the agent's draft), `unit78ci.log`.
- **Nothing is running.** The scratch branch `ci-check/78ci` and its temporary worktree are deleted.

## Verified vs not
- **Verified in leg 274:**
  - **78ci:**
    - mutation 31/31, each kill read at its intended check;
    - actionlint 1.7.7: only an older shellcheck note in the media job;
    - lint, typecheck, units 14,016;
    - PR #307's CI green with every job run;
    - scratch PR #308: the three TV e2e parts ran only the notice step (3-5 s); lint and unit ran; engines, relay and media skipped.
  - **78hd:**
    - every name the CLAUDE.md lines cite exists in the code: `WorkerName`, `workers.ts`, `refusalFor`, `DataEngine.refresh`/`refreshEpg`, `PlayerController.play`, `playPicked`/`watchFound`, and the web and relay scripts;
    - eslint's `app-relay` element allows `protocol` and `crypto`;
    - lint, units 14,016, the rights-names test after `git add`;
    - PR #309 green, merged.
- **Not verified:** the standing list is in `docs/omar-checklist.md` §6. New this leg: none.
- **Migrations and deploys:** none in production. Definition of Done items 3-4 are N/A until step 34. `20261202120000_remote_codes` and `20261203120000_web_orders` join the first production `prisma migrate deploy` there, with Omar's word.

## Gotchas and lessons
**This leg (274), saved in memory:**
- **A workflow change can be tested live without merging:** a scratch draft PR whose base is the relay branch, holding one web-only line, runs the new workflow on a web-only diff. Cancel its run once the parts report, close the PR and delete the branch (gh-pr-checks-watch-race).
- **A docs-only PR shows 6 checks:** each matrix skipped at job level shows once. That is correct; don't wait for 10 (gh-pr-checks-watch-race).
- **A matrix part can't be skipped at job level** (the job's `if:` can't read `matrix`). The e2e parts use a job `env` (`PART_RUNS`) and step-level `if:`s. `test/ci-changes.test.ts` checks every step is gated.
- **`test/ci-changes.test.ts` imports `playwright.config.ts` in vitest** to read the chromium and throttled projects' patterns. That works; a new web-only e2e helper must go in `NOT_TV` or the import walk keeps it on the TV side, which is the safe default.
- **A wide read across many git revisions went to one background agent** while CI ran. Check its claims against the files afterwards (relay-leg-context-budget).
- **Omar's new global rule (2026-12-03):** change files with Edit and Write only, never a heredoc, `sed` or an inline script. A longer script goes into a file (Write) and runs from there. Commit messages still use `git commit -F - <<'EOF'`.
- **A `cd` inside a Bash call moves the shell's cwd** for later calls. Use absolute paths and `git -C`.

**Still true from earlier legs** (full lists: `git show 01a862c:HANDOVER.md` and `git show 8a1bed6:HANDOVER.md`, "Gotchas and lessons"):
- **Page mutants:** `build:web` plus one e2e test by `file:line`, 7-10 per foreground call; rebuild clean afterwards. A locale mutant can be equivalent on Node's ICU (use `'ar-SA'`).
- **Web server:**
  - `next start`'s `request.url` says `localhost`: absolute URLs go through `pageOrigin`.
  - Read a navigated-away body with `route.fetch`.
  - A whole local `e2e:web` at 8 workers fails the relay specs; rerun those two with `--workers=2` after a 60 s pause.
  - e2e:web starts four servers (stop `pnpm relay:dev` first).
- **CI:**
  - Known flakes: `auto-next` ar-SA, telemetry 30 s, `epg-declared-300mb`, `search-throttled`, the `tv-data-engine-extras` setBusy race, artifact-upload ECONNRESET, the media job's installs.
  - No CI suite after 2-3 minutes: check githubstatus, then reopen once.
  - A `gh` poll can die with a TLS handshake timeout: don't read an empty count as done.
- **Shell:**
  - Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
  - Docker paths need `MSYS_NO_PATHCONV=1`.
  - Python needs `newline=""` and `-X utf8`.
  - No `jq`, `rev` or `grep -P`.
  - Never a bare `git stash`.
- **Misc:**
  - Use `git grep -- apps e2e`.
  - An empty migration folder breaks `test:web` (P3015).
  - NODE_OPTIONS needs the D:/ path.
  - `Intl.NumberFormat` puts a no-break space after a currency code.

## Working rules
- **Git:**
  - Never call EnterWorktree. Use `git -C "<wt>"` and absolute paths.
  - Stage with a scoped `git add`, check `git diff --cached --name-only`, commit with `git commit -F -` and the session's attribution lines.
- **Publish-safe repo:**
  - No secrets, addresses (test ones only: TEST-NET and 2001:db8::) or personal data.
  - No team, league or broadcaster names; no vendor SDKs or their test keys.
  - Samsung's DPI key never goes in the app or the repo.
- **Merges:** IPTV PRs merge on green CI without Omar (merge commit, branch kept), never on red. A persistent red caused by the CI environment is a needs-you.
- **Production:**
  - Nothing before step 34.
  - Each of these needs Omar's one-word OK: a deploy, a production migration, a store submission, a Cloudflare account action or `wrangler deploy`, a production data write.
  - A local dev migration is test-only.
- **Omar's word:** CLAUDE.md edits need it directly.
- **TVs:** only the Samsung smoke check every 5th leg (275, 280, ...), when the TV answers by itself. Never ask Omar to act at a TV; mute Lablo after launch. The LG and the `[needs TV]` items wait for the end of the build-out.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md): §2 lists the answers waiting (Paymentwall's seven questions, the website's prices, 78x1's question, the relay's reversible calls), §1 the parallel track, §3 counsel. **Settled in this leg:** the 123 CLAUDE.md candidates (memory omar-rule-review-2026-12-03).

## Checks for Omar
[docs/omar-checklist.md](docs/omar-checklist.md) §5 (checks 1-21). Nothing new in this leg: 78ci and 78hd have no UI. One optional look: PR #308's "verify (e2e 1/2)" job on GitHub shows the "skipped" notice.

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** The handovers no longer repeat it. Most urgent:
  - the Samsung Partner application (due 1 Dec);
  - the store tickets (due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
