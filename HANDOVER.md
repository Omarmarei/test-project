# Lablo IPTV: relay leg 339 opening prompt (written by leg 338, 2026-12-05)

You are the next leg of relay run `iptv-20261101-214120`. **Lablo** is a content-free IPTV player (M3U and Xtream only) for Samsung Tizen and LG webOS TVs, in Arabic (RTL) and English, launching in the GCC and North America.

**Phase 2** ([docs/PLAN-2.md](docs/PLAN-2.md), Omar 2026-11-28) builds **Lablo 1.1**: a paid app (a 6-week trial per TV, then a lock), 14 new features, Samsung 2020 and up, built for Chromium 68. **v1** is git tag `v1` at `daa8d58`: never move or delete it. Omar's decisions are in RELAY.md's "Phase 2: Omar's decisions" (15 so far).

**Handovers are slim (step 78hd).** Everything that waits on Omar lives in one tracked file, [docs/omar-checklist.md](docs/omar-checklist.md). **Link it; don't copy it.**

## Status
- **Legs 1-337** did every step up to 80f3 part 1. Detail: `docs/relay-archive.md` (grep it, never read it whole) and RELAY's progress log.
- **Leg 338 (this one):**
  - **80f3 done:** PR #356 merged as `9fcc38c` (merge commit, branch kept). e2e:web 4/4 (the TV's own sync worker on the real `/v1/sync/*`), mutation 39/39 with 4 controls (ADR-018 §G), full suite 517 files / 15,113 tests, lint, `verify:engines` 13/13 on 68. CI 8 passed, 2 skipped after one `rerun --failed` (a new flake, below). **80f3 and 80f are ticked.**
  - **80g partial** (a mid-step stop), committed as `3e16e2b`, pushed, no PR yet:
    - `SyncSchedule.pull()` in `apps/tv/src/sync/sync-schedule.ts`: a pull now, or right after the run in progress; nothing before `start`, after `stop` or after an `off` answer; while hidden, once visible.
    - `HouseholdSync` (`apps/tv/src/licence/screens/household.ts`) gains `pull`; `licence-page.ts` calls `host.sync?.pull()` in `joined()` (a typed code or the phone link) and after a make or an add that worked.
    - Tests: schedule +1, seats +1, household +1, `packages/data/src/sync-service.test.ts` +1 (describe `a wiped TV restores, then pulls (step 80g`: restore over no profile stamps nothing; the code alone answers `none` with nothing sent; with the key again, the first sync takes the household's removal and addition and sends what only the backup had).
    - `e2e/licence-seats-api.spec.ts` now waits for the make's own first sync (`data-line` `synced`) before counting pulls.
    - Green: those unit files, typecheck, eslint of the changed files, e2e:web `licence-seats-api`/`licence-add-tv-api`/`licence-household-api` 6/6, mock e2e `licence-seats`/`-household`/`-two-tvs`/`-add-tv` 9/9, rights-names. `build:tv`: main.js still **499.6 of 500 KB** (Tizen), licence.js 63.9.
  - `8274c85`: RELAY ticks, 80g's "Built in leg 338" and "Left, in order" notes, log row 338.
- **The Samsung smoke** is due at leg 340.
- **79f is `[needs TV]`** and waits in omar-checklist §6 (option C). Leave it unticked.

## Read first (keep it narrow: memory relay-leg-context-budget)
1. **RELAY.md lines 3984-3988** (80g, its two notes).
2. **ADR-018** `docs/adr/ADR-018-sync-across-tvs.md`: grep `### H. With the backup` (3 bullets) and the "Settled in step 80f3" block's format (about line 218) to copy for §H.
3. **`e2e/licence-household-api.spec.ts`**: lines 207-330 (the test, its steps "a wipe: the start restores the backup, and the code with it (no key yet)" at about 296 and "Add this TV" at about 307).

## Next steps, in order
1. **Check the state:** `git -C "<wt>" status` is clean; `log --oneline -4` shows this handover's commit, `8274c85`, `3e16e2b`, `9fcc38c`; `origin/main` is `9fcc38c`; `gh repo view Omarmarei/Lablo --json visibility` says PRIVATE. Set `NODE_OPTIONS="--require \"D:/Claude Code PlayGround/IPTV-relay-20261101-214120/.cache/rollup-wasm/hook.cjs\""` before any pnpm or node tool.
2. **The order in e2e** (`licence-household-api.spec.ts`): after the wipe's restore, no `POST /v1/sync/pull` is forwarded before the restore's backup request (the restored TV has the code but no key, so it sends nothing); after "Add this TV" (now with its pull at once, 80g), a `/v1/sync/pull` is forwarded, every `/v1/sync/*` POST is 200, and it comes after the backup request in `front.forwarded`. If Your TVs is reachable there, its row `synced` is a plus. Run `pnpm --dir "<wt>" e2e:web e2e/licence-household-api.spec.ts`.
3. **Mutation:** write `artifacts/mut-80g.md` first (each mutant names its killing test), then a script like `artifacts/mutate80f3.py` (copy it: `m(name, pairs, src, test)`, `patterns`, `run` by name prefix, a comment-only control per file). Candidates: `pull`'s `started` guard, `pullAt = now()`, the `hidden` check, each of licence-page.ts's two `pull` calls (and moving the make's call above the failure return), the sync service's `none` without a household key, the first sync's tombstones over restored items. Foreground pages of about 8.
4. **ADR-018 §H:** a "Settled in step 80g" block (what was built, the tests, the mutation count, main.js 499.6).
5. **Standard done:** full suite, repo-wide lint, `build:tv` (main.js ≤ 500 KB), `verify:engines` on 68.
6. **The PR routine** (below). After the merge: `git merge --ff-only origin/main`, tick 80g with a log row.
7. **Then 80h** (RELAY line 3989, two TVs in e2e; `e2e/two-tvs.ts` exists).

## Git state to expect
- **Worktree** `D:/Claude Code PlayGround/IPTV-relay-20261101-214120`, branch `relay/iptv-20261101-214120`, pushed, clean. Newest first: this handover's commit, `8274c85`, `3e16e2b`, `9fcc38c` (PR #356's merge).
- **origin/main** is `9fcc38c`. No PR is open. The repo is PRIVATE.
- **Main checkout** `D:/Claude Code PlayGround/IPTV`: never touched. Its `.wrangler/` is untracked and not ours.
- **Local:** Docker's `lablo-web-postgres-1` up; both local databases have every migration; **nothing is in production.**
- **Gitignored but present:** `dist/` (built at `3e16e2b`'s sources), `apps/web/.next` (built 17:26 today; apps/web unchanged since), `artifacts/mutate80f3.py`, `artifacts/mut-80f3.md`, `artifacts/mutate80f3-out/`.
- **Nothing is running.**

## Verified vs not
- **Verified:** 80f3 end to end and in CI (merged). 80g part 1: the unit files, typecheck, eslint of the changed files, the licence e2e above, `build:tv`.
- **Not verified for 80g:** the app-level order e2e (not written), mutation, the full suite, repo-wide lint, `verify:engines`, CI.
- **Migrations and deploys:** none. The two sync migrations stay local, in omar-checklist §6 for step 34. Definition of Done items 3-4 are N/A until step 34.

## Gotchas and lessons
**This leg (338):**
- **A new CI flake:** `verify (e2e 1/2)` failed once on `e2e/config-blocklist-play.spec.ts:161` (Arabic, the blocked server's card not found), unrelated; `rerun --failed` after the run ended went green (memory `iptv-ci-media-ffmpeg-apt`).
- **A pull at once after making a code makes pull counts racy in e2e:** wait for the row's `synced` (or the schedule idle) before counting `/v1/sync/pull`s. The 10 s first pull can still overlap a make by a few ms; accepted.
- **`pull()` leaves a pull due while hidden:** visible again, it runs at once (by design; tested).
- **`makeTv`'s `seed` option** (sync-service.test.ts) reuses a master that is already seated: a wiped TV keeps its seat.
- **The 80f3 mutation list had 39 mutants, not 40.** Count `m(` lines before quoting a total.

**From leg 337, still true:**
- **`page.route` intercepts a dedicated worker's fetch;** a worker's failed request never reaches `trackErrors`.
- **Before the first answer the sync switch reads On** (ADR-018 §G 80f3).
- **The sync row is only on the kept code's list.** On it, DOWN from the last TV lands on `licence-tvs/sync/0`, then `licence-tvs/actions/0` (`moveTo` in `e2e/two-tvs.ts` knows it).
- **A signal fake that reuses one answer object notifies once** (`Object.is`): copy each answer.
- **Never edit TV sources while an e2e runs** (Vite reloads).

**Still true from earlier legs** (full lists: `git show 2d43d74:HANDOVER.md`):
- **`refreshNow()` reads only the guides;** `refreshNow(true)` is a whole check. **A synced change calls `backup.changed()`, never `sync.changed()`.**
- **The sync worker is 141.5 of 150 KB.** Measure before adding to it.
- **The Samsung smoke check is two commands:** `ipconfig | grep -i ipv4`, then `curl -s -m 5 -o /dev/null -w "%{http_code}" http://10.50.231.x:8001/api/v2/`. A PC on 192.168.1.x means skip it.
- **`verify (unit)`'s extras flake** (`test/tv-data-engine-extras.test.ts:195`): wait for the whole run to end, then `gh run rerun <run> --failed`.
- **For `e2e:web` after a new migration:** `prisma migrate deploy` on the dev database first (local only), then `pnpm build:web`.
- **A new licence.js option must be forwarded by its host:** that is why `sync` rides inside `household`.
- **A new Settings row breaks 4 other test files** (memory `iptv-ui-test-gotchas`, leg 294).
- **Worker code:** no zod, no `.split(`, `Map`, `Set`, `new RegExp` or array spread; own-property reads only.
- **Mutation:** a passing control per file; check each kill's test; never a loop-making mutant; a reaped run leaves its mutant in place (check `git status`).
- **Editing:** Edit and Write only, never a heredoc; commit messages through `git commit -F` with a job-tmp file; absolute paths; foreground `sleep` is refused (use `timeout N tail -f /dev/null`).
- **CI:** a code PR runs all 10 checks (~25-35 min); poll in bounded foreground loops (write `$CLAUDE_JOB_DIR/tmp/poll.sh` again: `gh pr checks <pr> --json name,bucket`, 60 s rounds, stop when nothing is pending); `rerun --failed` only after the whole run ends.
- **`.github/scripts/changes.mjs` is SHARED.** A PR that touches it runs every CI job.
- **A network drop stops a background leg with no report** (memory `relay-network-drop`).

## Working rules
- **Git:** never call EnterWorktree. Use `git -C "<wt>"` and absolute paths. Scoped `git add`, check `git diff --cached --name-only`, run rights-names after `git add`.
- **While a PR's CI runs:** work on the next step uncommitted. The PR's head is the relay branch: commit nothing new until the merge, then `git merge --ff-only origin/main`, then commit (memory `iptv-relay-overlap-ci`).
- **PR routine:**
  1. the secrets scan on `origin/main..HEAD` (memory `iptv-repo-public-lablo`; write `$CLAUDE_JOB_DIR/tmp/scan.sh` again: added lines, then IPv4 outside TEST-NET/10.x/127, emails but the no-reply one, key/token assignments, `sk_live|AKIA|ghp_|-----BEGIN`, 40+ character quoted base64). A hit already on `origin/main` (`git log origin/main -S"<value>"`) is no new exposure;
  2. push the branch while private (no PR, no CI);
  3. flip public with the exact command alone in its Bash call: `gh repo edit Omarmarei/Lablo --visibility public --accept-visibility-change-consequences`;
  4. wait ~25 s, then `gh pr create`;
  5. confirm 10 checks (6 for docs only; `skipping` counts);
  6. merge on green (`gh pr merge <n> --merge`, branch kept);
  7. confirm no run is in progress, then flip private, alone in its Bash call.
- **Publish-safe repo:** no secrets, no personal data; no addresses except TEST-NET, 2001:db8:: and the e2e's 10.x front blocks; no rights-holder names (invented samples: Cedar, Falcon, Lumen, Oasis); never call Paymentwall's or Cloudflare's API, and never deploy.
- **Merges:** IPTV PRs merge on green CI without Omar, never on red.
- **Production:** nothing before step 34. Each production action needs Omar's one-word OK. A new migration stays local and joins omar-checklist §6.
- **TVs:** 79f and 80i wait (option C); the next Samsung smoke is at leg 340, only if the TV answers by itself; never ask Omar to act at a TV.

## Open decisions and gates
All in [docs/omar-checklist.md](docs/omar-checklist.md). This leg added no decision. Still waiting: §2's calls; §3's privacy line and counsel; §5's 50 live rooms per address; §1's no-ID question; §6's step-34 migrations (both sync migrations among them).

## Carry-forward reminders for Omar
- **Everything standing is in [docs/omar-checklist.md](docs/omar-checklist.md).** Most urgent: the Samsung Partner application (was due 1 Dec); the store tickets (was due 3 Dec); the publishing company and counsel (5 Dec); step 34's accounts and keys (10 Dec).
- **No secret to rotate** is pending from this run.
