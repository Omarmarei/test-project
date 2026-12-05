# Lablo IPTV: relay leg 341 opening prompt (written by leg 340, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-339** did every step up to 80g. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 340 (this one):**
  - Samsung smoke skipped: the PC was on 192.168.1.x. The next one is due at leg 345.
  - **80h split** into 80h1-80h3 (`10bf9bd`, RELAY.md lines 3996-4004).
  - **80h1 done:** PR #358 merged as `817abba` (merge commit, branch kept), CI 8 passed and 2 skipped on the first run. **80h1 is ticked** (`86e1a40`, log row 340).
    - New `e2e/sync-tvs-api.spec.ts` (`pnpm e2e:web`, project `tv`, in both playwright lists), one test: A in ar-SA, B in en-US, 2.8 min locally.
    - A stars a channel and pushes on its own schedule. B turns "Keep this TV in sync" Off then On, and the star reaches it (B's stored profile and its player).
    - A unstars it. B, which never pulled that, stars the next channel: B's own run carries A's removal and sends B's star. A's On run brings B's star, and the removed channel stays gone on both.
    - Two mutants each failed the spec on the check named for them: the merge's tombstone in `sync-merge.ts`, and the edit's push (`changed`) in `sync-schedule.ts`. Both are reverted.
    - Repo-wide lint and typecheck pass, and so does rights-names.
- **79f and 80i are `[needs TV]`.** They wait in omar-checklist §6 (option C). Leave them unticked.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3996-4004:** 80h's split. Read 80h2's bullet; the "Built in leg 340" note at 3999 lists the spec's helpers.
2. **`e2e/sync-tvs-api.spec.ts`:** the whole file (~330 lines). It is the pattern to extend, and 80h2 and 80h3 go in the same file as new tests.
3. **For 80h2's edits:**
   - "New list": `e2e/favourites.spec.ts` lines 132-150 (the panel's "New list", typing a name).
   - Renaming a channel: grep `e2e/channel-edit-screens.spec.ts` for `rename`.
   - The no-plaintext pattern: `e2e/no-plaintext.ts` (`leaks`) and `e2e/web-rows.ts` (`everyRow`), as `e2e/sync-api.spec.ts` uses them.

## Next steps, in order
1. **Check the state:**
   - `git -C "<wt>" status` is clean.
   - `log --oneline -3` shows this handover's commit, `86e1a40`, `817abba`.
   - `origin/main` is `817abba`.
   - `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE.
   - Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **80h2:** offline edits on both TVs merge, and no plaintext crosses the server. Add a second test to `sync-tvs-api.spec.ts`, reusing `withFronts`, `start`, `license`, the join steps (factor test 1's first step into a helper), `syncNow`, `favourites` and `star`.
   - **Offline:** `page.route('**/v1/sync/**', abort)` on each TV. `context.setOffline` would also cut the mock's streams and the licence.
   - **After a failed run, an edit asks for no push:** `arm()` skips `changedAt` while `failed`, so the change waits for the next 5-minute pull. Once the route is lifted, sync each TV with `syncNow` (Off then On). The order: A syncs, B syncs, then A syncs again, so both end the same.
   - Then the `leaks` check over every row and every request both fronts received (`front.received`).
3. **Then 80h3** if the leg is still light. It is likely a leg of its own.
   - Check first what a removed TV's sync run answers (`gone`? a 401 from `apps/web/src/server/sync.ts`'s seat check). RELAY's 80h3 bullet assumes a 401, and nobody has checked it.

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed. Newest first: this handover's commit, `86e1a40` (the 80h1 tick), `817abba` (PR #358's merge), `1d9833b`, `a58d8d4`, `10bf9bd`.
- **origin/main** is `817abba`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` is up. Both local databases have every migration. **Nothing is in production.**
- **Gitignored but present:** `dist/` (built at `2ae8436`'s sources), `apps/web/.next` (apps/web is unchanged since that build), and `artifacts/playwright-web-results/`.
- **Nothing is running.**

## Verified vs not
- **Verified:** 80h1, end to end and in CI (merged).
- **Not started:** 80h2 and 80h3.
- **Migrations and deploys:** none. The two sync migrations stay local, listed in omar-checklist §6 for step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (340):**
- **A trial TV turns `exempt` as soon as it makes a Lablo code on e2e:web.** The household route answers a token in the server's own state, and the server's bundled config has no licence rule. Its Settings then lose the Licence row, and a walk back to Licence fails at `settings/items/17`. Fix: `license()` in the spec, a lifetime voucher redeemed with A's id, then `unroute(CHECK)` and `checkNow`. B's seat then answers `licensed` (memory `iptv-web-backend-gotchas`, leg 340).
- **`pnpm e2e:web --project=tv e2e/<spec>`:** `--project tv <file>` treats the file as a project name.
- **Each sync preflight (`OPTIONS`) answers 204:** count POSTs only (`refused`).
- **B's favourite keys equal A's** (`x:s1:live:102`): each TV's one source is `s1`. A third TV with two sources would break that.
- **`syncNow`:** wait for `data-line` `off` between the two presses, then for one more pull and `synced`.
- **An e2e-only step's mutants:** apply each mutant with Edit and run the whole spec in the background (about 4 min each); the green run is the control. Revert each mutant and check `git status` before committing.

**Still true from earlier legs** (full lists: `git show 2d43d74:HANDOVER.md`):
- **A pull at once after making a code makes pull counts racy in e2e:** wait for the row's `synced`, or for the first pull, before counting.
- **`page.route` intercepts a dedicated worker's fetch;** a worker's failed request never reaches `trackErrors`.
- **Before the first answer, the sync switch reads On.** The sync row is only on the kept code's list.
- **Never edit TV sources while an e2e runs:** Vite reloads, and e2e:web's TV runs from source.
- **The sync worker is 141.5 of 150 KB, and main.js is 499.6 of 500 KB (Tizen).** `installTestHook` ships in the store build, so a test hook costs main.js bytes.
- **CI flakes:** `verify (unit)`'s extras (`test/tv-data-engine-extras.test.ts:195`) and e2e 1/2's `config-blocklist-play` Arabic card. Wait for the whole run to end, then `gh run rerun <run> --failed`.
- **For `e2e:web` after a new migration:** `prisma migrate deploy` on the dev database first (local only), then `pnpm build:web`.
- **A new Settings row breaks 4 other test files** (memory `iptv-ui-test-gotchas`, leg 294).
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread; own-property reads only.
- **Editing:** Edit and Write only, never a heredoc. Commit messages go through `git commit -F` with a job-tmp file. Use absolute paths. Foreground `sleep` is refused: use `timeout N tail -f /dev/null`.
- **CI:** a code PR runs all 10 checks (~25-30 min).
  - Poll in bounded foreground loops. Write `$CLAUDE_JOB_DIR/tmp/poll.sh` again: `gh pr checks <pr> -R Omarmarei/Lablo --json name,bucket --jq ...`, 60 s rounds, 9 rounds a call, stop when nothing is pending.
  - There is no `jq` on this PC.
- **`.github/scripts/changes.mjs` is SHARED.** A PR that touches it runs every CI job.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Use a scoped `git add`, check `git diff --cached --name-only`, and run rights-names after `git add`.
- **While a PR's CI runs:** work on the next step uncommitted. The PR's head is the relay branch: commit nothing new until the merge, then `git merge --ff-only origin/main`, then commit (memory `iptv-relay-overlap-ci`).
- **PR routine:**
  1. Run the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`). Write `$CLAUDE_JOB_DIR/tmp/scan.sh` again. It checks the added lines for:
     - IPv4 addresses outside TEST-NET, 10.x and 127;
     - emails other than the no-reply one;
     - key or token assignments;
     - `sk_live|AKIA|ghp_|-----BEGIN`;
     - quoted base64 of 40 characters or more.
  2. Push the branch while the repo is private (no PR, no CI).
  3. Flip the repo public with this exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`.
  4. Wait ~25 s, then `gh pr create`.
  5. Confirm 10 checks (6 for a docs-only PR; `skipping` counts).
  6. Merge on green: `gh pr merge <n> --merge`, keeping the branch.
  7. Confirm no CI run is in progress, then flip the repo private, alone in its Bash call.
- **Publish-safe repo:**
  - no secrets and no personal data;
  - no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks (10.238 is this spec's; the next free one is 10.237);
  - no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis);
  - never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f and 80i wait (option C). The next Samsung smoke is at leg 345, only if the TV answers by itself. Never ask Omar to act at a TV.

## Open decisions and gates
All are in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added no decision. Still waiting:
- §2's calls;
- §3's privacy line and counsel;
- §5's 50 live rooms per address;
- §1's no-ID question;
- §6's step-34 migrations (both sync migrations among them).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent:
  - the Samsung Partner application (was due 1 Dec);
  - the store tickets (was due 3 Dec);
  - the publishing company and counsel (5 Dec);
  - step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
